<?php

namespace App\Services\Facturacion;

use App\Models\Baja;
use App\Models\Comprobante;
use App\Models\GuiaRemision;
use App\Models\ConfiguracionFacturacion;
use App\Pdf\MontoEnLetras;
use DateTime;
use Greenter\Model\Client\Client;
use Greenter\Model\Company\Address;
use Greenter\Model\Company\Company;
use Greenter\Model\DocumentInterface;
use Greenter\Model\Despatch\Despatch;
use Greenter\Model\Despatch\DespatchDetail;
use Greenter\Model\Despatch\Direction;
use Greenter\Model\Despatch\Driver;
use Greenter\Model\Despatch\Shipment;
use Greenter\Model\Despatch\Transportist;
use Greenter\Model\Despatch\Vehicle;
use Greenter\Model\Sale\Cuota;
use Greenter\Model\Sale\Document;
use Greenter\Model\Sale\FormaPagos\FormaPagoContado;
use Greenter\Model\Sale\FormaPagos\FormaPagoCredito;
use Greenter\Model\Sale\Invoice;
use Greenter\Model\Sale\Legend;
use Greenter\Model\Sale\Note;
use Greenter\Model\Sale\SaleDetail;
use Greenter\Model\Summary\Summary;
use Greenter\Model\Summary\SummaryDetail;
use Greenter\Model\Voided\Voided;
use Greenter\Model\Voided\VoidedDetail;

/** Pasa un comprobante guardado a los objetos con los que Greenter arma el XML. */
class DocumentoGreenter
{
    public function armar(Comprobante $comprobante, ConfiguracionFacturacion $config): DocumentInterface
    {
        $comprobante->loadMissing('detalles', 'afectado');

        return in_array($comprobante->tipo, [Catalogos::FACTURA, Catalogos::BOLETA], true)
            ? $this->venta($comprobante, $config)
            : $this->nota($comprobante, $config);
    }

    /** Guía de remisión del remitente, versión 2022 (la que recibe la API de SUNAT). */
    public function guia(GuiaRemision $g, ConfiguracionFacturacion $config): Despatch
    {
        $envio = (new Shipment)
            ->setCodTraslado($g->motivo_codigo)
            ->setDesTraslado($g->motivo_nombre)
            ->setModTraslado($g->modalidad)
            ->setFecTraslado(new DateTime($g->fecha_traslado->format('Y-m-d')))
            ->setPesoTotal((float) $g->peso_bruto)
            ->setUndPesoTotal('KGM')
            ->setPartida(new Direction($g->partida_ubigeo, $g->partida_direccion))
            ->setLlegada(new Direction($g->llegada_ubigeo, $g->llegada_direccion));

        if ($g->numero_bultos) {
            $envio->setNumBultos($g->numero_bultos);
        }

        if ($g->modalidad === '01') {
            $envio->setTransportista((new Transportist)
                ->setTipoDoc('6')
                ->setNumDoc($g->transportista_num_doc)
                ->setRznSocial($g->transportista_nombre)
                ->setNroMtc((string) $g->transportista_mtc));
        } else {
            $envio->setVehiculo((new Vehicle)->setPlaca($g->vehiculo_placa));
            $envio->setChoferes([(new Driver)
                ->setTipo('Principal')
                ->setTipoDoc($g->conductor_tipo_doc ?: '1')
                ->setNroDoc($g->conductor_num_doc)
                ->setNombres($g->conductor_nombres)
                ->setApellidos($g->conductor_apellidos)
                ->setLicencia($g->conductor_licencia)]);
        }

        $guia = (new Despatch)
            ->setVersion('2022')
            ->setTipoDoc(Catalogos::GUIA_REMITENTE)
            ->setSerie($g->serie)
            ->setCorrelativo((string) $g->numero)
            ->setFechaEmision(new DateTime($g->fecha_emision->format('Y-m-d').' '.($g->created_at ?? now())->format('H:i:s')))
            ->setCompany($this->empresa($config))
            ->setDestinatario((new Client)
                ->setTipoDoc($g->destinatario_tipo_doc)
                ->setNumDoc($g->destinatario_num_doc)
                ->setRznSocial($g->destinatario_nombre))
            ->setEnvio($envio)
            ->setDetails($g->detalles->map(fn ($d) => (new DespatchDetail)
                ->setCantidad((float) $d->cantidad)
                ->setUnidad($d->unidad)
                ->setDescripcion($d->descripcion)
                ->setCodigo($d->codigo ?: '-'))->all());

        if ($g->observaciones) {
            $guia->setObservacion($g->observaciones);
        }

        return $guia;
    }

    /** La comunicación de baja de una factura, o el resumen diario que anula una boleta. */
    public function baja(Baja $baja, Comprobante $c, ConfiguracionFacturacion $config): DocumentInterface
    {
        $emitido = new DateTime($c->fecha_emision->format('Y-m-d'));
        $comunicado = new DateTime($baja->fecha_comunicacion->format('Y-m-d'));

        if ($baja->tipo === 'RA') {
            return (new Voided)
                ->setCorrelativo((string) $baja->correlativo)
                ->setFecGeneracion($emitido)
                ->setFecComunicacion($comunicado)
                ->setCompany($this->empresa($config))
                ->setDetails([
                    (new VoidedDetail)
                        ->setTipoDoc($c->tipo)
                        ->setSerie($c->serie)
                        ->setCorrelativo((string) $c->numero)
                        ->setDesMotivoBaja($baja->motivo),
                ]);
        }

        $detalle = (new SummaryDetail)
            ->setTipoDoc($c->tipo)
            ->setSerieNro($c->documento)
            ->setEstado('3') // anular
            ->setClienteTipo($c->cliente_tipo_doc)
            ->setClienteNro($c->cliente_num_doc)
            ->setTotal((float) $c->total)
            ->setMtoOperGravadas((float) $c->op_gravadas)
            ->setMtoOperExoneradas((float) $c->op_exoneradas)
            ->setMtoOperInafectas((float) $c->op_inafectas)
            ->setMtoIGV((float) $c->igv);

        if ($c->afectado) {
            $detalle->setDocReferencia((new Document)->setTipoDoc($c->afectado->tipo)->setNroDoc($c->afectado->documento));
        }

        return (new Summary)
            ->setCorrelativo((string) $baja->correlativo)
            ->setFecGeneracion($emitido)
            ->setFecResumen($comunicado)
            ->setMoneda($c->moneda)
            ->setCompany($this->empresa($config))
            ->setDetails([$detalle]);
    }

    private function venta(Comprobante $c, ConfiguracionFacturacion $config): Invoice
    {
        $total = (float) $c->total;
        $valorVenta = round($total - (float) $c->igv, 2);

        $invoice = (new Invoice)
            ->setUblVersion('2.1')
            ->setTipoOperacion('0101') // venta interna
            ->setTipoDoc($c->tipo)
            ->setSerie($c->serie)
            ->setCorrelativo((string) $c->numero)
            ->setFechaEmision($this->fechaEmision($c))
            ->setTipoMoneda($c->moneda)
            ->setCompany($this->empresa($config))
            ->setClient($this->cliente($c))
            ->setMtoIGV((float) $c->igv)
            ->setTotalImpuestos((float) $c->igv)
            ->setValorVenta($valorVenta)
            ->setSubTotal($total)
            ->setMtoImpVenta($total)
            ->setDetails($this->detalles($c))
            ->setLegends([$this->leyenda($c)]);

        $this->operaciones($invoice, $c);

        if ($c->forma_pago === 'credito') {
            $invoice->setFormaPago(new FormaPagoCredito($total));
            $invoice->setCuotas([
                (new Cuota)->setMonto($total)->setFechaPago(new DateTime($c->fecha_vencimiento->format('Y-m-d'))),
            ]);
        } else {
            $invoice->setFormaPago(new FormaPagoContado);
        }

        return $invoice;
    }

    private function nota(Comprobante $c, ConfiguracionFacturacion $config): Note
    {
        $note = (new Note)
            ->setUblVersion('2.1')
            ->setTipoDoc($c->tipo)
            ->setSerie($c->serie)
            ->setCorrelativo((string) $c->numero)
            ->setFechaEmision($this->fechaEmision($c))
            ->setTipoMoneda($c->moneda)
            ->setCompany($this->empresa($config))
            ->setClient($this->cliente($c))
            ->setTipDocAfectado($c->afectado->tipo)
            ->setNumDocfectado($c->afectado->documento)
            ->setCodMotivo($c->motivo_codigo)
            ->setDesMotivo($c->motivo_descripcion)
            ->setMtoIGV((float) $c->igv)
            ->setTotalImpuestos((float) $c->igv)
            ->setMtoImpVenta((float) $c->total)
            ->setDetails($this->detalles($c))
            ->setLegends([$this->leyenda($c)]);

        $this->operaciones($note, $c);

        return $note;
    }

    /** Solo se informan las operaciones que el documento realmente tiene. */
    private function operaciones(Invoice|Note $documento, Comprobante $c): void
    {
        if ((float) $c->op_gravadas > 0) {
            $documento->setMtoOperGravadas((float) $c->op_gravadas);
        }
        if ((float) $c->op_exoneradas > 0) {
            $documento->setMtoOperExoneradas((float) $c->op_exoneradas);
        }
        if ((float) $c->op_inafectas > 0) {
            $documento->setMtoOperInafectas((float) $c->op_inafectas);
        }
    }

    /** @return SaleDetail[] */
    private function detalles(Comprobante $c): array
    {
        return $c->detalles->map(fn ($d) => (new SaleDetail)
            ->setCodProducto($d->codigo)
            ->setUnidad($d->unidad)
            ->setCantidad((float) $d->cantidad)
            ->setDescripcion($d->descripcion)
            ->setTipAfeIgv(Catalogos::AFECTACIONES[$d->afectacion])
            ->setMtoBaseIgv((float) $d->valor_venta)
            ->setPorcentajeIgv($d->afectacion === 'gravado' ? Catalogos::TASA_IGV * 100 : 0)
            ->setIgv((float) $d->igv)
            ->setTotalImpuestos((float) $d->igv)
            ->setMtoValorVenta((float) $d->valor_venta)
            ->setMtoValorUnitario($d->valor_unitario)
            ->setMtoPrecioUnitario($d->precio_unitario))
            ->all();
    }

    private function empresa(ConfiguracionFacturacion $config): Company
    {
        $empresa = $config->empresa;

        return (new Company)
            ->setRuc($empresa->ruc)
            ->setRazonSocial($empresa->razon_social)
            ->setNombreComercial($empresa->nombre_comercial)
            ->setAddress((new Address)
                ->setUbigueo($config->ubigeo)
                ->setDireccion($empresa->direccion ?: '-')
                ->setDistrito($empresa->distrito ?: '-')
                ->setProvincia($empresa->provincia ?: '-')
                ->setDepartamento($empresa->departamento ?: '-'));
    }

    private function cliente(Comprobante $c): Client
    {
        $cliente = (new Client)
            ->setTipoDoc($c->cliente_tipo_doc)
            ->setNumDoc($c->cliente_num_doc)
            ->setRznSocial($c->cliente_nombre);

        if ($c->cliente_direccion) {
            $cliente->setAddress((new Address)->setDireccion($c->cliente_direccion));
        }

        return $cliente;
    }

    private function leyenda(Comprobante $c): Legend
    {
        $moneda = $c->moneda === 'USD' ? 'DÓLARES' : 'SOLES';

        return (new Legend)->setCode('1000')->setValue(MontoEnLetras::convertir((float) $c->total, $moneda));
    }

    private function fechaEmision(Comprobante $c): DateTime
    {
        return new DateTime($c->fecha_emision->format('Y-m-d').' '.($c->created_at ?? now())->format('H:i:s'));
    }
}
