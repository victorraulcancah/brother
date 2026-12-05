<?php

namespace App\Pdf\Documentos;

use App\Models\Comprobante;
use App\Pdf\DocumentoPdf;
use App\Pdf\MontoEnLetras;
use App\Services\Facturacion\Catalogos;
use BaconQrCode\Renderer\GDLibRenderer;
use BaconQrCode\Writer;

/** Representación impresa de una boleta, factura o nota electrónica. */
class ComprobantePdf implements DocumentoPdf
{
    public function vista(): string
    {
        return 'pdf.documentos.comprobante';
    }

    public function formatos(): array
    {
        return ['a4', 'ticket'];
    }

    public function datos(int $id): array
    {
        return $this->datosDe(Comprobante::with('detalles', 'afectado', 'notaVenta.vendedor:id,name')->findOrFail($id));
    }

    /** @param  bool  $previa  un comprobante que se está editando y aún no se guarda */
    public function datosDe(Comprobante $comprobante, bool $previa = false): array
    {
        $numero = fn ($valor, int $decimales = 2) => number_format((float) $valor, $decimales);

        $filas = $comprobante->detalles->map(fn ($d, $i) => [
            'n' => $i + 1,
            'codigo' => $d->codigo ?? '—',
            'cantidad' => $numero($d->cantidad),
            'unidad' => $d->unidad,
            'producto' => $d->descripcion,
            'precio' => $numero($d->precio_unitario),
            'subtotal' => $numero($d->total),
            'nombre' => $d->descripcion,
            'detalle' => $numero($d->cantidad).' '.$d->unidad.' x '.$numero($d->precio_unitario),
            'importe' => $numero($d->total),
        ])->all();

        $lineas = array_filter([
            'Op. gravadas' => (float) $comprobante->op_gravadas > 0 ? $numero($comprobante->op_gravadas) : null,
            'Op. exoneradas' => (float) $comprobante->op_exoneradas > 0 ? $numero($comprobante->op_exoneradas) : null,
            'Op. inafectas' => (float) $comprobante->op_inafectas > 0 ? $numero($comprobante->op_inafectas) : null,
            'IGV 18%' => $numero($comprobante->igv),
        ], fn ($valor) => $valor !== null);

        return [
            'comprobante' => $comprobante,
            'previa' => $previa,
            'titulo' => strtoupper(match ($comprobante->tipo) {
                Catalogos::FACTURA => 'Factura electrónica',
                Catalogos::BOLETA => 'Boleta electrónica',
                Catalogos::NOTA_CREDITO => 'Nota de crédito',
                default => 'Nota de débito',
            }),
            'filas' => $filas,
            'lineas' => $lineas,
            'total' => $numero($comprobante->total),
            'moneda' => $comprobante->moneda === 'USD' ? '$' : 'S/',
            'enLetras' => MontoEnLetras::convertir((float) $comprobante->total, $comprobante->moneda === 'USD' ? 'DÓLARES' : 'SOLES'),
            'qr' => $this->qr($comprobante),
            'pieLegal' => 'Representación impresa del comprobante electrónico.'
                .($comprobante->entorno === 'beta' ? ' DOCUMENTO DE PRUEBA, SIN VALOR LEGAL.' : ''),
        ];
    }

    public function archivo(int $id): string
    {
        return Comprobante::findOrFail($id)->nombre_archivo ?? "comprobante-{$id}";
    }

    /** El QR que exige SUNAT: RUC|tipo|serie|número|IGV|total|fecha|doc. cliente|número|resumen. */
    private function qr(Comprobante $c): string
    {
        $texto = implode('|', [
            explode('-', (string) $c->nombre_archivo)[0],
            $c->tipo,
            $c->serie,
            $c->numero,
            number_format((float) $c->igv, 2, '.', ''),
            number_format((float) $c->total, 2, '.', ''),
            $c->fecha_emision->format('Y-m-d'),
            $c->cliente_tipo_doc,
            $c->cliente_num_doc,
            $c->hash,
        ]);

        $png = (new Writer(new GDLibRenderer(220, 1)))->writeString($texto);

        return 'data:image/png;base64,'.base64_encode($png);
    }
}
