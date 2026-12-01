<?php

namespace App\Services\Tablero\Modulos;

use App\Models\Compra;
use App\Models\CompraDetalle;
use App\Models\CuentaPorPagar;
use App\Models\NotaVenta;
use App\Models\OrdenCompra;
use App\Models\Proveedor;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

class Compras extends Modulo
{
    private function entre(array $rango): Collection
    {
        return Compra::with('proveedor:id,nombre')
            ->where('estado', '!=', 'anulada')
            ->whereBetween('fecha', $rango)
            ->get();
    }

    public function indicadores(): array
    {
        $ahora = $this->entre($this->periodo->rango);
        $antes = $this->entre($this->periodo->anterior);
        $total = fn (Collection $c) => round($c->sum(fn ($x) => (float) $x->total), 2);
        $porPagar = (float) CuentaPorPagar::whereIn('estado', ['pendiente', 'parcial'])->sum('saldo');

        return [
            $this->indicador('Compras', $total($ahora), 'carrito', 'dinero', $total($antes), '/compras'),
            $this->indicador('N° de compras', $ahora->count(), 'recibo', anterior: $antes->count(), vista: '/compras'),
            $this->indicador('Por pagar', round($porPagar, 2), 'dinero', 'dinero', vista: '/cuentas-por-pagar'),
            $this->indicador('Proveedores activos', Proveedor::where('activo', true)->count(), 'camion', vista: '/proveedores'),
        ];
    }

    public function graficos(): array
    {
        $compras = $this->entre($this->periodo->rango);
        $monto = fn ($c) => (float) $c->total;

        $detalles = CompraDetalle::with('presentacion.producto:id,nombre')
            ->whereIn('compra_id', $compras->pluck('id'))
            ->get();

        return [
            $this->tendencia('Compras frente a ventas', ['compras' => 'Compras', 'ventas' => 'Ventas'], [
                'compras' => $this->porDia($compras, 'fecha', $monto),
                'ventas' => $this->porDia(
                    NotaVenta::where('estado', 'emitida')->whereBetween('fecha_emision', $this->periodo->rango)->get(['fecha_emision', 'total']),
                    'fecha_emision',
                    $monto,
                ),
            ]),
            $this->anillo('Forma de pago', [
                'Contado' => $compras->where('forma_pago', '!=', 'credito')->sum($monto),
                'Crédito' => $compras->where('forma_pago', 'credito')->sum($monto),
            ], 'dinero'),
            $this->ranking('Proveedores principales', $this->mayores(
                $compras,
                fn ($c) => $c->proveedor?->nombre ?? 'Sin proveedor',
                $monto,
                fn (Collection $g) => $this->plural($g->count(), 'compra', 'compras'),
            ), 'dinero'),
            $this->ranking('Productos más comprados', $this->mayores(
                $detalles,
                fn ($d) => $d->presentacion?->producto?->nombre ?? 'Producto eliminado',
                fn ($d) => (float) $d->subtotal,
            ), 'dinero'),
            $this->anillo('Órdenes de compra', OrdenCompra::get(['estado'])
                ->countBy(fn ($o) => Str::ucfirst(str_replace('_', ' ', $o->estado))), centro: 'Órdenes'),
            $this->lista(
                'Pagos más urgentes',
                CuentaPorPagar::with('proveedor:id,nombre')->whereIn('estado', ['pendiente', 'parcial'])
                    ->orderBy('fecha_vencimiento')->limit(6)->get()
                    ->map(fn (CuentaPorPagar $c) => [
                        'nombre' => $c->proveedor?->nombre ?? 'Sin proveedor',
                        'detalle' => $c->fecha_vencimiento ? 'Vence '.$c->fecha_vencimiento->format('d/m/Y') : 'Sin vencimiento',
                        'nota' => $this->soles($c->saldo),
                        'tono' => $c->fecha_vencimiento?->lt(today()) ? 'rojo' : 'gris',
                    ]),
                '/cuentas-por-pagar',
                'No hay pagos pendientes',
            ),
            $this->lista(
                'Compras por recibir',
                Compra::with('proveedor:id,nombre')->whereIn('estado', ['registrada', 'parcial'])->where('finalizado', false)
                    ->orderBy('fecha')->limit(6)->get()
                    ->map(fn (Compra $c) => [
                        'nombre' => $c->proveedor?->nombre ?? 'Sin proveedor',
                        'detalle' => trim(($c->numero_compra ?? '').' · '.$c->fecha?->format('d/m/Y'), ' ·'),
                        'nota' => $this->soles($c->total),
                        'tono' => 'ambar',
                    ]),
                '/recepciones-compra',
                'No hay mercadería por recibir',
                2,
            ),
        ];
    }
}
