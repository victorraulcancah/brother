<?php

namespace App\Services\Tablero\Modulos;

use App\Models\Almacen;
use App\Models\MovimientoInventario;
use App\Models\Prestamo;
use App\Models\ProductoAlmacenStock;
use App\Models\Transferencia;
use App\Services\Tablero\VentasPorProducto;
use Illuminate\Support\Str;

class Inventario extends Modulo
{
    /** En o bajo su mínimo, o sin nada. */
    private function porReponer(object $producto): bool
    {
        return (float) $producto->stock <= 0
            || ((float) $producto->minimo > 0 && (float) $producto->stock <= (float) $producto->minimo);
    }

    public function indicadores(): array
    {
        $stock = $this->stockPorProducto();
        $sin = $stock->filter(fn ($p) => (float) $p->stock <= 0)->count();
        $bajo = $stock->filter(fn ($p) => (float) $p->stock > 0 && $this->porReponer($p))->count();

        return [
            $this->indicador('Capital en stock', $this->capitalEnStock(), 'ahorro', 'dinero', vista: '/existencias'),
            $this->indicador('Productos con stock', $stock->count() - $sin, 'producto', vista: '/existencias'),
            $this->indicador('Bajo el mínimo', $bajo, 'alerta', vista: '/existencias'),
            $this->indicador('Sin stock', $sin, 'vacio', vista: '/existencias'),
        ];
    }

    public function graficos(): array
    {
        $movimientos = MovimientoInventario::with('producto:id,nombre')
            ->whereBetween('fecha', $this->periodo->rango)
            ->get(['id', 'producto_id', 'tipo_movimiento', 'origen', 'fecha']);
        $de = fn (string $tipo) => $movimientos->where('tipo_movimiento', $tipo);

        $nombres = Almacen::pluck('nombre', 'id');
        $vendidos = VentasPorProducto::en($this->periodo->rango)->pluck('id')->flip();
        $porAlmacen = ProductoAlmacenStock::get(['almacen_id', 'stock_actual', 'costo_promedio'])
            ->groupBy(fn ($s) => $nombres[$s->almacen_id] ?? 'Sin almacén')
            ->map(fn ($g) => $g->sum(fn ($s) => (float) $s->stock_actual * (float) $s->costo_promedio));

        return [
            $this->tendencia('Movimientos de stock por día', ['entradas' => 'Entradas', 'salidas' => 'Salidas'], [
                'entradas' => $this->porDia($de('entrada'), 'fecha', fn () => 1),
                'salidas' => $this->porDia($de('salida'), 'fecha', fn () => 1),
            ], formato: 'numero'),
            $this->anillo('Valor del stock por almacén', $porAlmacen, 'dinero'),
            $this->ranking('Productos con más salidas', $this->mayores($de('salida'), fn ($m) => $m->producto?->nombre ?? 'Producto eliminado', fn () => 1)),
            $this->anillo('Movimientos por origen', $movimientos
                ->countBy(fn ($m) => Str::ucfirst(str_replace('_', ' ', $m->origen ?: 'sin origen')))->sortDesc(), centro: 'Movimientos'),
            $this->lista(
                'Por reponer',
                $this->stockPorProducto()->filter(fn ($p) => $this->porReponer($p))->sortBy('stock')->take(6)
                    ->map(fn ($p) => [
                        'nombre' => $p->nombre,
                        'detalle' => 'Mínimo '.number_format((float) $p->minimo, 2),
                        'nota' => number_format((float) $p->stock, 2),
                        'tono' => (float) $p->stock <= 0 ? 'rojo' : 'ambar',
                    ]),
                '/existencias',
                'Ningún producto bajo el mínimo',
            ),
            $this->lista(
                'Sin ventas en el periodo',
                $this->stockPorProducto()
                    ->filter(fn ($p) => (float) $p->stock > 0 && ! $vendidos->has((int) $p->id))
                    ->sortByDesc('stock')->take(6)
                    ->map(fn ($p) => ['nombre' => $p->nombre, 'nota' => number_format((float) $p->stock, 2).' en stock', 'tono' => 'gris']),
                '/existencias',
                'Todo lo que hay en stock se ha vendido',
            ),
            $this->lista(
                'Traslados en curso',
                Transferencia::whereIn('estado', ['pendiente', 'en_transito'])->latest('id')->limit(6)->get()
                    ->map(fn (Transferencia $t) => [
                        'nombre' => ($nombres[$t->almacen_origen_id] ?? '—').' → '.($nombres[$t->almacen_destino_id] ?? '—'),
                        'detalle' => $t->documento,
                        'nota' => $t->estado === 'en_transito' ? 'En camino' : 'Por enviar',
                        'tono' => $t->estado === 'en_transito' ? 'ambar' : 'gris',
                    ]),
                '/transferencias',
                'No hay traslados en curso',
            ),
            $this->lista(
                'Préstamos abiertos',
                Prestamo::whereIn('estado', ['pendiente', 'prestado', 'parcial'])->orderBy('fecha_devolucion_esperada')->limit(6)->get()
                    ->map(fn (Prestamo $p) => [
                        'nombre' => $p->tercero ?: 'Sin nombre',
                        'detalle' => trim($p->documento.' · '.($p->tipo === 'recibido' ? 'nos prestaron' : 'prestamos'), ' ·'),
                        'nota' => $p->fecha_devolucion_esperada?->format('d/m/Y') ?? 'Sin fecha',
                        'tono' => $p->fecha_devolucion_esperada?->lt(today()) ? 'rojo' : 'gris',
                    ]),
                '/prestamos',
                'No hay préstamos abiertos',
            ),
        ];
    }
}
