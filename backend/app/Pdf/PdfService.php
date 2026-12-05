<?php

namespace App\Pdf;

use App\Models\Empresa;
use Illuminate\Support\Facades\View;
use Barryvdh\DomPDF\Facade\Pdf;

/**
 * Renderiza un DocumentoPdf a A4 o ticket. Centraliza el papel, los márgenes
 * y los datos de la empresa (cabecera común) para que cada documento solo se
 * preocupe de su contenido.
 */
class PdfService
{
    private const MM_A_PT = 2.83465;

    /** Resuelve el {tipo} de la ruta a su clase de documento. */
    public function documento(string $tipo): ?DocumentoPdf
    {
        $clase = config("pdf.documentos.$tipo");

        return $clase ? app($clase) : null;
    }

    /**
     * Genera el PDF. Devuelve la instancia de dompdf lista para ->stream()
     * (inline) o ->download().
     */
    public function generar(DocumentoPdf $documento, int $id, string $formato)
    {
        return $this->generarCon($documento, $documento->datos($id), $formato);
    }

    /** Lo mismo, con los datos ya armados (p. ej. un documento que aún no se guarda). */
    public function generarCon(DocumentoPdf $documento, array $datos, string $formato)
    {
        if (!in_array($formato, $documento->formatos(), true)) {
            $formato = $documento->formatos()[0];
        }

        // El diseño (color, logo, letra…) lo leen el layout y los componentes.
        $diseno = $datos['diseno'] ?? app(DisenoDocumentos::class)->actual();
        View::share('diseno', $diseno);

        $datos = $datos + [
            'diseno' => $diseno,
            'empresa' => Empresa::query()->where('activa', true)->first() ?? Empresa::first(),
            'formato' => $formato,
            'pieLegal' => config('pdf.pie_legal'),
            'generadoEn' => now(),
        ];

        // Un solo blade por documento; internamente extiende el layout según
        // $formato (a4 o ticket).
        $pdf = Pdf::loadView($documento->vista(), $datos);

        $formato === 'ticket'
            ? $pdf->setPaper($this->papelTicket($diseno['ticket_ancho']))->setOption('dpi', 96)
            : $pdf->setPaper('a4');

        // El logo y las tildes necesitan que dompdf resuelva rutas locales y
        // trate el HTML como UTF-8.
        $pdf->setOption('isRemoteEnabled', true);
        $pdf->setOption('defaultFont', 'DejaVu Sans');

        if ($formato !== 'ticket') {
            $this->numerarPaginas($pdf);
        }

        return $pdf;
    }

    /**
     * "Página 1 de 3" al pie, a la derecha. CSS no sabe el total de páginas en
     * dompdf; el lienzo sí, una vez dibujado el documento.
     */
    private function numerarPaginas($pdf): void
    {
        $pdf->render();
        $dompdf = $pdf->getDomPDF();
        $lienzo = $dompdf->getCanvas();
        $fuente = $dompdf->getFontMetrics()->getFont('DejaVu Sans');
        $texto = 'Página {PAGE_NUM} de {PAGE_COUNT}';
        $ancho = $dompdf->getFontMetrics()->getTextWidth('Página 00 de 00', $fuente, 6);

        $lienzo->page_text($lienzo->get_width() - 17 - $ancho, $lienzo->get_height() - 25, $texto, $fuente, 6, [0.54, 0.54, 0.54]);
    }

    /** Papel del ticket: el ancho del diseño (58 u 80 mm), alto grande que dompdf recorta. */
    private function papelTicket(int $anchoMm): array
    {
        $ancho = $anchoMm * self::MM_A_PT;

        // Alto amplio: con contenido corto sobra papel en blanco solo en la
        // vista PDF; la impresora térmica corta al final del contenido.
        return [0, 0, $ancho, 3200];
    }
}
