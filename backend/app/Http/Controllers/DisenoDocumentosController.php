<?php

namespace App\Http\Controllers;

use App\Models\Comprobante;
use App\Models\NotaVenta;
use App\Pdf\DisenoDocumentos;
use App\Pdf\PdfService;
use Illuminate\Http\Request;

/** Configuración › Diseño de documentos. */
class DisenoDocumentosController extends Controller
{
    /** De qué documento real se arma la vista previa. */
    private const MUESTRAS = [
        'comprobante' => Comprobante::class,
        'nota-venta' => NotaVenta::class,
    ];

    public function __construct(private DisenoDocumentos $diseno, private PdfService $pdf) {}

    public function show()
    {
        return response()->json([
            'diseno' => $this->diseno->actual(),
            'muestras' => collect(self::MUESTRAS)->map(fn (string $modelo) => $modelo::exists()),
        ]);
    }

    public function update(Request $request)
    {
        try {
            return response()->json($this->diseno->guardar($request->validate(DisenoDocumentos::reglas())));
        } catch (\InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
    }

    /** El último documento del tipo elegido, con el diseño que se está probando. */
    public function vistaPrevia(Request $request)
    {
        $diseno = $request->validate(DisenoDocumentos::reglas());
        $tipo = $request->query('documento', 'comprobante');
        $modelo = self::MUESTRAS[$tipo] ?? abort(404);
        $id = $modelo::latest('id')->value('id');

        if (! $id) {
            return response()->json(['message' => 'Todavía no hay un documento de este tipo para mostrar.'], 422);
        }

        $documento = $this->pdf->documento($tipo);
        $datos = $documento->datos($id) + ['diseno' => $this->diseno->completar($diseno)];

        return response($this->pdf->generarCon($documento, $datos, $request->query('formato', 'a4'))->output(), 200, [
            'Content-Type' => 'application/pdf',
            'Cache-Control' => 'no-store',
        ]);
    }
}
