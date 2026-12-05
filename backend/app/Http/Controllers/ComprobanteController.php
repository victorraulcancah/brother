<?php

namespace App\Http\Controllers;

use App\Models\Baja;
use App\Models\Comprobante;
use App\Models\NotaVenta;
use App\Services\Facturacion\BajaService;
use App\Services\Facturacion\Catalogos;
use App\Services\Facturacion\ComprobanteService;
use App\Services\Facturacion\EdicionComprobante;
use App\Pdf\Documentos\ComprobantePdf;
use App\Pdf\PdfService;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use InvalidArgumentException;
use RuntimeException;

class ComprobanteController extends Controller
{
    public function __construct(
        protected ComprobanteService $comprobantes
    ) {}

    public function index()
    {
        return response()->json(
            Comprobante::with('afectado:id,serie,numero,tipo', 'notaVenta:id,serie,numero', 'ultimaBaja')
                ->latest('id')
                ->limit(1000)
                ->get()
        );
    }

    public function show(Comprobante $comprobante)
    {
        return response()->json($comprobante->load('detalles', 'afectado', 'notas', 'notaVenta:id,serie,numero', 'ultimaBaja'));
    }

    public function catalogos()
    {
        $lista = fn (array $motivos) => collect($motivos)
            ->map(fn (string $nombre, string|int $codigo) => [
                'codigo' => str_pad((string) $codigo, 2, '0', STR_PAD_LEFT),
                'nombre' => $nombre,
            ])->values();

        return response()->json([
            'motivos_credito' => $lista(Catalogos::MOTIVOS_CREDITO),
            'motivos_credito_totales' => Catalogos::MOTIVOS_CREDITO_TOTALES,
            'motivos_debito' => $lista(Catalogos::MOTIVOS_DEBITO),
            'unidades' => collect(Catalogos::UNIDADES_SUNAT)
                ->map(fn (string $nombre, string $codigo) => compact('codigo', 'nombre'))->values(),
        ]);
    }

    /** Boleta o factura de una venta que se hizo con nota de venta. */
    public function store(Request $request)
    {
        $datos = $request->validate([
            'nota_venta_id' => 'required|exists:notas_venta,id',
            'tipo' => 'required|in:01,03',
            'fecha_vencimiento' => 'nullable|date',
        ]);

        return $this->conMensajes(fn () => response()->json($this->comprobantes->emitirDesdeVenta(
            NotaVenta::findOrFail($datos['nota_venta_id']),
            $datos['tipo'],
            fechaVencimiento: $datos['fecha_vencimiento'] ?? null,
        ), 201));
    }

    public function nota(Request $request, Comprobante $comprobante)
    {
        $datos = $request->validate(['tipo' => 'required|in:07,08'] + $this->reglasDeNota());

        return $this->conMensajes(fn () => response()->json($this->comprobantes->emitirNota(
            $comprobante,
            $datos['tipo'],
            $datos['motivo'],
            $datos['descripcion'] ?? null,
            $datos['items'] ?? [],
        ), 201));
    }

    /** Corrige un comprobante que todavía no salió a SUNAT. */
    public function actualizar(Request $request, Comprobante $comprobante, EdicionComprobante $edicion)
    {
        if (in_array($comprobante->tipo, [Catalogos::FACTURA, Catalogos::BOLETA], true)) {
            $datos = $request->validate($this->reglasDeDocumento());

            return $this->conMensajes(fn () => response()->json($edicion->guardar($comprobante, $datos)));
        }

        $datos = $request->validate($this->reglasDeNota());

        return $this->conMensajes(fn () => response()->json($this->comprobantes->editarNota(
            $comprobante,
            $datos['motivo'],
            $datos['descripcion'] ?? null,
            $datos['items'] ?? [],
        )));
    }

    /**
     * El PDF de una boleta o factura con los cambios que se están haciendo, sin
     * guardarlos. Si algo no se podría guardar, el motivo va en X-Aviso.
     */
    public function vistaPrevia(Request $request, Comprobante $comprobante, EdicionComprobante $edicion, PdfService $pdf, ComprobantePdf $documento)
    {
        $datos = $request->validate($this->reglasDeDocumento());

        return $this->conMensajes(function () use ($request, $comprobante, $datos, $edicion, $pdf, $documento) {
            [$copia, $aviso] = $edicion->vistaPrevia($comprobante, $datos);

            $respuesta = response($pdf->generarCon($documento, $documento->datosDe($copia, previa: true), $request->query('formato', 'a4'))->output(), 200, [
                'Content-Type' => 'application/pdf',
                'Cache-Control' => 'no-store',
            ]);

            return $aviso ? $respuesta->header('X-Aviso', rawurlencode($aviso)) : $respuesta;
        });
    }

    public function enviar(Comprobante $comprobante)
    {
        return $this->conMensajes(fn () => response()->json($this->comprobantes->enviar($comprobante)));
    }

    /** Comunica a SUNAT la baja de un comprobante aceptado. */
    public function baja(Request $request, Comprobante $comprobante, BajaService $bajas)
    {
        $datos = $request->validate([
            'motivo' => 'required|string|min:3|max:100',
            'anular_venta' => 'boolean',
        ]);

        return $this->conMensajes(fn () => response()->json(
            $bajas->comunicar($comprobante, trim($datos['motivo']), (bool) ($datos['anular_venta'] ?? false)),
            201,
        ));
    }

    /** Vuelve a enviar una baja que no salió, o pregunta por su ticket. */
    public function seguirBaja(Baja $baja, BajaService $bajas)
    {
        return $this->conMensajes(fn () => response()->json($bajas->seguir($baja)));
    }

    public function xml(Comprobante $comprobante)
    {
        abort_unless($comprobante->xml_path && Storage::disk('local')->exists($comprobante->xml_path), 404);

        return Storage::disk('local')->download($comprobante->xml_path, "{$comprobante->nombre_archivo}.xml");
    }

    public function cdr(Comprobante $comprobante)
    {
        abort_unless($comprobante->cdr_path && Storage::disk('local')->exists($comprobante->cdr_path), 404);

        return Storage::disk('local')->download($comprobante->cdr_path, "R-{$comprobante->nombre_archivo}.zip");
    }

    private function reglasDeDocumento(): array
    {
        return [
            'cliente_id' => 'nullable|exists:clientes,id',
            'cliente_tipo_doc' => 'required|in:'.EdicionComprobante::SIN_DOCUMENTO.',1,4,6,7',
            'cliente_num_doc' => 'nullable|string|max:15',
            'cliente_nombre' => 'required|string|max:255',
            'cliente_direccion' => 'nullable|string|max:255',
            'fecha_emision' => 'required|date',
            'fecha_vencimiento' => 'nullable|date',
            'observaciones' => 'nullable|string|max:500',
            'items' => 'required|array|min:1',
            'items.*.producto_presentacion_id' => 'required|integer|exists:producto_presentaciones,id',
            'items.*.descripcion' => 'required|string|max:500',
            'items.*.unidad' => 'required|in:'.implode(',', array_keys(Catalogos::UNIDADES_SUNAT)),
            'items.*.cantidad' => 'required|numeric|gt:0',
            'items.*.precio_unitario' => 'required|numeric|gt:0',
            'items.*.afectacion' => 'required|in:gravado,exonerado,inafecto',
        ];
    }

    private function reglasDeNota(): array
    {
        return [
            'motivo' => 'required|string|size:2',
            'descripcion' => 'nullable|string|max:250',
            'items' => 'array',
            'items.*.detalle_id' => 'integer',
            'items.*.cantidad' => 'numeric|min:0',
            'items.*.precio_unitario' => 'numeric|min:0',
            'items.*.descripcion' => 'string|max:250',
            'items.*.monto' => 'numeric|min:0',
            'items.*.afectacion' => 'in:gravado,exonerado,inafecto',
        ];
    }

    /** Los errores de negocio llegan como 422 con su mensaje. */
    private function conMensajes(Closure $accion)
    {
        try {
            return $accion();
        } catch (InvalidArgumentException|RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
    }
}
