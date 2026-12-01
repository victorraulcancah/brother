<?php

namespace App\Services\Tablero\Modulos;

use App\Models\Producto;
use App\Services\Tablero\VentasPorProducto;
use Illuminate\Support\Collection;

class Reportes extends Modulo
{
    public function indicadores(): array
    {
        $ahora = $this->cifras(VentasPorProducto::en($this->periodo->rango));
        $antes = $this->cifras(VentasPorProducto::en($this->periodo->anterior));
        $vista = '/reportes/ganancias';

        return [
            $this->indicador('Ventas', $ahora['ventas'], 'dinero', 'dinero', $antes['ventas'], $vista),
            $this->indicador('Costo de lo vendido', $ahora['costo'], 'carrito', 'dinero', $antes['costo'], $vista),
            $this->indicador('Ganancia estimada', $ahora['ganancia'], 'sube', 'dinero', $antes['ganancia'], '/reportes/utilidades'),
            $this->indicador('Margen', $ahora['margen'], 'porcentaje', 'porcentaje', $antes['margen'], '/reportes/utilidades'),
        ];
    }

    public function graficos(): array
    {
        $productos = VentasPorProducto::en($this->periodo->rango);
        $dias = VentasPorProducto::porDia($this->periodo->rango);
        $catalogo = Producto::with('categoria:id,nombre')->whereIn('id', $productos->pluck('id'))->get()->keyBy('id');
        $primeros = fn (string $campo) => $productos->sortByDesc($campo)->take(6)
            ->map(fn (array $p) => ['nombre' => $p['producto'], 'valor' => $p[$campo]]);

        return [
            $this->tendencia('Ventas y ganancia por día', ['ventas' => 'Ventas', 'ganancia' => 'Ganancia'], [
                'ventas' => $dias->pluck('total', 'fecha'),
                'ganancia' => $dias->pluck('ganancia', 'fecha'),
            ], 'area'),
            $this->anillo('Ganancia por categoría', $productos
                ->groupBy(fn (array $p) => $catalogo->get($p['id'])?->categoria?->nombre ?? 'Sin categoría')
                ->map(fn (Collection $g) => max(0, $g->sum('ganancia')))->sortDesc(), 'dinero', 'Ganancia'),
            $this->ranking('Los que más ganancia dejan', $primeros('ganancia'), 'dinero'),
            $this->ranking('Los que más venden', $primeros('total'), 'dinero'),
            $this->ranking('Los de menor margen', $productos
                ->filter(fn (array $p) => $p['total'] > 0)
                ->map(fn (array $p) => ['nombre' => $p['producto'], 'valor' => round($p['ganancia'] / $p['total'] * 100, 1)])
                ->sortBy('valor')->take(6), 'porcentaje'),
        ];
    }

    private function cifras(Collection $productos): array
    {
        $ventas = round($productos->sum('total'), 2);
        $ganancia = round($productos->sum('ganancia'), 2);

        return [
            'ventas' => $ventas,
            'ganancia' => $ganancia,
            'costo' => round($ventas - $ganancia, 2),
            'margen' => $ventas > 0 ? round($ganancia / $ventas * 100, 1) : 0,
        ];
    }
}
