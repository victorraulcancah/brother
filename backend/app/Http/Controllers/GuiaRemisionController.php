<?php

namespace App\Http\Controllers;

use App\Models\GuiaRemision;
use App\Models\NotaVenta;
use App\Models\Transferencia;
use App\Pdf\Documentos\GuiaRemisionPdf;
use App\Pdf\PdfService;
use App\Services\Facturacion\Catalogos;
use App\Services\Facturacion\GuiaRemisionService;
use App\Support\Ubigeos;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use InvalidArgumentException;
use RuntimeException;

class GuiaRemisionController extends Controller
{
    public function __construct(protected GuiaRemisionService $guias) {}

    public function index()
    {
        return response()->json(GuiaRemision::latest('id')->limit(1000)->get());
    }

    public function show(GuiaRemision $guia)
    {
        return response()->json($guia->load('detalles', 'notaVenta:id,serie,numero', 'comprobante:id,serie,numero,tipo', 'transferencia:id,serie,numero'));
    }

    public function ubigeos()
    {
        return response()->json(Ubigeos::todos())->header('Cache-Control', 'private, max-age=86400');
    }

    /** Los datos para empezar una guía: en blanco, desde una venta o desde un traslado. */
    public function borrador(Request $request)
    {
        $borrador = match (true) {
            $request->filled('venta') => $this->guias->borradorDesdeVenta(NotaVenta::findOrFail($request->integer('venta'))),
            $request->filled('traslado') => $this->guias->borradorDesdeTraslado(Transferencia::findOrFail($request->integer('traslado'))),
            default => ['motivo_codigo' => '01', 'modalidad' => '02', 'destinatario_tipo_doc' => '6', 'items' => []],
        };

        return response()->json([
            'borrador' => $borrador,
            'motivos' => collect(Catalogos::MOTIVOS_TRASLADO)->map(fn ($nombre, $codigo) => ['codigo' => (string) $codigo, 'nombre' => $nombre])->values(),
            'unidades' => collect(Catalogos::UNIDADES_SUNAT)->map(fn ($nombre, $codigo) => compact('codigo', 'nombre'))->values(),
        ]);
    }

    public function store(Request $request)
    {
        $datos = $request->validate(GuiaRemisionService::reglas(), GuiaRemisionService::mensajes(), GuiaRemisionService::atributos());

        return $this->conMensajes(fn () => response()->json($this->guias->guardar($datos), 201));
    }

    public function update(Request $request, GuiaRemision $guia)
    {
        $datos = $request->validate(GuiaRemisionService::reglas(), GuiaRemisionService::mensajes(), GuiaRemisionService::atributos());

        return $this->conMensajes(fn () => response()->json($this->guias->guardar($datos, $guia)));
    }

    /** El PDF de la guía con lo que se está escribiendo, sin guardarlo. Lo que falte va en X-Aviso. */
    public function vistaPrevia(Request $request, PdfService $pdf, GuiaRemisionPdf $documento)
    {
        $request->validate(['guia_id' => 'nullable|exists:guias_remision,id', 'items' => 'nullable|array']);
        $datos = $request->except('guia_id');
        // La vista previa se dibuja aunque falten datos: lo que falte se avisa.
        $validador = Validator::make($datos, GuiaRemisionService::reglas(), GuiaRemisionService::mensajes(), GuiaRemisionService::atributos());
        $falta = $validador->fails() ? $validador->errors()->first() : null;

        return $this->conMensajes(function () use ($request, $datos, $falta, $pdf, $documento) {
            $guia = $request->filled('guia_id') ? GuiaRemision::find($request->integer('guia_id')) : null;
            [$copia, $aviso] = $this->guias->vistaPrevia($datos, $guia, $falta);

            $respuesta = response($pdf->generarCon($documento, $documento->datosDe($copia, previa: true), $request->query('formato', 'a4'))->output(), 200, [
                'Content-Type' => 'application/pdf',
                'Cache-Control' => 'no-store',
            ]);

            return $aviso ? $respuesta->header('X-Aviso', rawurlencode($aviso)) : $respuesta;
        });
    }

    public function enviar(GuiaRemision $guia)
    {
        return $this->conMensajes(fn () => response()->json($this->guias->enviar($guia)));
    }

    public function consultar(GuiaRemision $guia)
    {
        return $this->conMensajes(fn () => response()->json($this->guias->consultar($guia)));
    }

    public function xml(GuiaRemision $guia)
    {
        abort_unless($guia->xml_path && Storage::disk('local')->exists($guia->xml_path), 404);

        return Storage::disk('local')->download($guia->xml_path, "{$guia->nombre_archivo}.xml");
    }

    public function cdr(GuiaRemision $guia)
    {
        abort_unless($guia->cdr_path && Storage::disk('local')->exists($guia->cdr_path), 404);

        return Storage::disk('local')->download($guia->cdr_path, "R-{$guia->nombre_archivo}.zip");
    }

    private function conMensajes(Closure $accion)
    {
        try {
            return $accion();
        } catch (InvalidArgumentException|RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
    }
}
