<?php

namespace App\Http\Controllers;

use App\Models\Baja;
use App\Models\Comprobante;
use App\Models\NotaVenta;
use App\Services\Facturacion\BajaService;
use App\Services\Facturacion\Catalogos;
use App\Services\Facturacion\ComprobanteService;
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

    /** Corrige una nota aún no enviada. Las boletas y facturas se corrigen desde su venta. */
    public function actualizar(Request $request, Comprobante $comprobante)
    {
        $datos = $request->validate($this->reglasDeNota());

        return $this->conMensajes(fn () => response()->json($this->comprobantes->editarNota(
            $comprobante,
            $datos['motivo'],
            $datos['descripcion'] ?? null,
            $datos['items'] ?? [],
        )));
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
