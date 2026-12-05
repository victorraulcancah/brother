<?php

namespace App\Pdf\Documentos;

use App\Models\GuiaRemision;
use App\Pdf\DocumentoPdf;
use App\Services\Facturacion\Catalogos;
use App\Support\Ubigeos;
use BaconQrCode\Renderer\GDLibRenderer;
use BaconQrCode\Writer;

/** Representación impresa de la guía de remisión electrónica del remitente. */
class GuiaRemisionPdf implements DocumentoPdf
{
    public function vista(): string
    {
        return 'pdf.documentos.guia-remision';
    }

    public function formatos(): array
    {
        return ['a4', 'ticket'];
    }

    public function datos(int $id): array
    {
        return $this->datosDe(GuiaRemision::with('detalles')->findOrFail($id));
    }

    /** @param  bool  $previa  una guía que se está escribiendo y aún no se guarda */
    public function datosDe(GuiaRemision $guia, bool $previa = false): array
    {
        $numero = fn ($valor) => rtrim(rtrim(number_format((float) $valor, 3), '0'), '.');
        $unidades = Catalogos::UNIDADES_SUNAT;
        $publico = $guia->modalidad === '01';

        $filas = $guia->detalles->values()->map(fn ($d, $i) => [
            'n' => $i + 1,
            'codigo' => $d->codigo ?? '—',
            'producto' => $d->descripcion,
            'unidad' => $d->unidad,
            'cantidad' => $numero($d->cantidad),
            'nombre' => $d->descripcion,
            'detalle' => $numero($d->cantidad).' '.($unidades[$d->unidad] ?? $d->unidad),
            'importe' => '',
        ])->all();

        $transporte = array_filter($publico ? [
            'Modalidad' => Catalogos::MODALIDADES['01'],
            'Transportista' => trim("{$guia->transportista_nombre} · RUC {$guia->transportista_num_doc}"),
            'Registro MTC' => $guia->transportista_mtc,
        ] : [
            'Modalidad' => Catalogos::MODALIDADES['02'],
            'Vehículo (placa)' => $guia->vehiculo_placa,
            'Conductor' => trim("{$guia->conductor_nombres} {$guia->conductor_apellidos}"),
            'Documento' => $guia->conductor_num_doc,
            'Licencia' => $guia->conductor_licencia,
        ]);

        return [
            'guia' => $guia,
            'previa' => $previa,
            'titulo' => 'GUÍA DE REMISIÓN ELECTRÓNICA REMITENTE',
            'datos' => [
                'Destinatario' => $guia->destinatario_nombre,
                'Documento' => $guia->destinatario_num_doc,
                'F. emisión' => $guia->fecha_emision?->format('d/m/Y'),
                'Inicio traslado' => $guia->fecha_traslado?->format('d/m/Y'),
                'Motivo' => $guia->motivo_nombre,
                'Peso bruto' => $numero($guia->peso_bruto).' KGM',
                'Bultos' => $guia->numero_bultos,
                'Referencia' => $guia->observaciones,
            ],
            'partida' => $guia->partida_direccion.' — '.(Ubigeos::nombre($guia->partida_ubigeo) ?? $guia->partida_ubigeo),
            'llegada' => $guia->llegada_direccion.' — '.(Ubigeos::nombre($guia->llegada_ubigeo) ?? $guia->llegada_ubigeo),
            'transporte' => $transporte,
            'filas' => $filas,
            'qr' => $guia->qr_url ? $this->qr($guia->qr_url) : null,
            'pieLegal' => 'Representación impresa de la guía de remisión electrónica.'
                .($guia->entorno === 'beta' ? ' DOCUMENTO DE PRUEBA, SIN VALOR LEGAL.' : ''),
        ];
    }

    public function archivo(int $id): string
    {
        return GuiaRemision::findOrFail($id)->nombre_archivo ?? "guia-remision-{$id}";
    }

    /** El QR es el enlace de consulta que SUNAT pone en la constancia de recepción. */
    private function qr(string $url): string
    {
        return 'data:image/png;base64,'.base64_encode((new Writer(new GDLibRenderer(220, 1)))->writeString($url));
    }
}
