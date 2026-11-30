<?php

namespace App\Http\Controllers;

use App\Http\Requests\NotaVenta\AnularNotaVentaRequest;
use App\Http\Requests\NotaVenta\StoreNotaVentaRequest;
use App\Http\Resources\NotaVentaResource;
use App\Models\NotaVenta;
use App\Services\NotaVentaService;
use Illuminate\Http\Request;

class NotaVentaController extends Controller
{
    public function __construct(
        protected NotaVentaService $notaVentaService
    ) {}

    public function index(Request $request)
    {
        $notas = NotaVenta::with(['cliente', 'almacen', 'vendedor', 'detalles.presentacion.producto.marca', 'pagos.metodoPago', 'comprobantes'])
            ->orderBy('created_at', 'desc')
            ->paginate(min(max($request->integer('per_page', 15), 1), 200));

        return NotaVentaResource::collection($notas)->additional(['resumen' => $this->resumen()]);
    }

    /** Las cifras del listado, sobre todas las ventas y no solo la página pedida. Las anuladas no suman. */
    private function resumen(): array
    {
        $vigentes = fn () => NotaVenta::where('estado', '!=', 'anulada');
        $delMes = fn () => $vigentes()->whereDate('fecha_emision', '>=', today()->startOfMonth()->toDateString());

        return [
            'vendido_hoy' => (float) $vigentes()->whereDate('fecha_emision', today()->toDateString())->sum('total'),
            'vendido_mes' => (float) $delMes()->sum('total'),
            'credito_mes' => (float) $delMes()->where('tipo_pago', 'credito')->sum('total'),
            'anuladas' => NotaVenta::where('estado', 'anulada')->count(),
        ];
    }

    public function store(StoreNotaVentaRequest $request)
    {
        try {
            $nota = $this->notaVentaService->crear($request->validated());
        } catch (\InvalidArgumentException|\RuntimeException $e) {
            // Stock insuficiente (incluye lo reservado por pedidos) o comprobante que no se puede emitir.
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return new NotaVentaResource($nota);
    }

    /**
     * Edita una venta emitida. El servicio revierte el efecto anterior (stock,
     * caja y cuenta por cobrar) y vuelve a aplicarlo con los datos nuevos.
     */
    public function update(StoreNotaVentaRequest $request, NotaVenta $notaVenta)
    {
        try {
            $nota = $this->notaVentaService->actualizar($notaVenta, $request->validated());
        } catch (\InvalidArgumentException|\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return new NotaVentaResource($nota);
    }

    public function show(NotaVenta $notaVenta)
    {
        return new NotaVentaResource(
            $notaVenta->load(['cliente', 'almacen', 'vendedor', 'detalles.presentacion.producto.marca', 'pagos.metodoPago', 'comprobantes'])
        );
    }

    public function anular(AnularNotaVentaRequest $request, NotaVenta $notaVenta)
    {
        try {
            $nota = $this->notaVentaService->anular($notaVenta, $request->validated()['motivo_anulacion']);
            return new NotaVentaResource($nota);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
    }

    public function destroy(NotaVenta $notaVenta)
    {
        if ($notaVenta->comprobantes()->exists()) {
            return response()->json(['message' => 'La venta tiene comprobantes electrónicos: no se puede eliminar.'], 422);
        }

        $notaVenta->delete();
        return response()->json(['message' => 'Nota de venta eliminada correctamente']);
    }
}
