<?php

namespace App\Services\Tablero\Modulos;

use App\Models\Categoria;
use App\Models\Marca;
use App\Models\Producto;
use App\Models\ProductoPresentacion;
use App\Services\Tablero\VentasPorProducto;
use Illuminate\Support\Collection;

class Catalogo extends Modulo
{
    public function indicadores(): array
    {
        return [
            $this->indicador('Productos activos', Producto::where('activo', true)->count(), 'producto', vista: '/productos'),
            $this->indicador('Categorías', Categoria::count(), 'etiqueta', vista: '/categorias'),
            $this->indicador('Marcas', Marca::count(), 'marca', vista: '/marcas'),
            $this->indicador('Presentaciones', ProductoPresentacion::where('activo', true)->count(), 'unidad', vista: '/productos'),
        ];
    }

    public function graficos(): array
    {
        $productos = Producto::with('categoria:id,nombre', 'marca:id,nombre', 'presentaciones')->where('activo', true)->get();
        $afectacion = $productos->countBy(fn (Producto $p) => $p->afectacion_igv ?: 'gravado');

        $margenes = $productos->flatMap(fn (Producto $p) => $p->presentaciones
            ->filter(fn ($pr) => (float) $pr->precio_compra > 0 && (float) $pr->precio_venta > 0)
            ->map(fn ($pr) => [
                'nombre' => "{$p->nombre} · {$pr->nombre}",
                'valor' => round((float) $pr->precio_venta - (float) $pr->precio_compra, 2),
            ]))
            ->sortByDesc('valor')->take(6);

        $vendidos = VentasPorProducto::en($this->periodo->rango)
            ->sortByDesc('unidades')->take(6)
            ->map(fn (array $p) => ['nombre' => $p['producto'], 'valor' => $p['unidades']]);

        return [
            $this->ranking('Más vendidos (unidades)', $vendidos),
            $this->anillo('Productos por categoría', $productos
                ->countBy(fn (Producto $p) => $p->categoria?->nombre ?? 'Sin categoría')->sortDesc(), centro: 'Productos'),
            $this->anillo('Afectación al IGV', [
                'Gravado' => $afectacion['gravado'] ?? 0,
                'Exonerado' => $afectacion['exonerado'] ?? 0,
                'Inafecto' => $afectacion['inafecto'] ?? 0,
            ], centro: 'Productos'),
            $this->ranking('Marcas con más productos', $this->mayores($productos, fn (Producto $p) => $p->marca?->nombre ?? 'Sin marca', fn () => 1)),
            $this->ranking('Mayor margen por unidad', $margenes, 'dinero'),
            $this->lista('Productos por completar', $this->porCompletar($productos), '/productos', 'Todos los productos están completos'),
        ];
    }

    private function porCompletar(Collection $productos): Collection
    {
        return $productos->map(function (Producto $p) {
            $falta = array_filter([
                $p->presentaciones->contains(fn ($pr) => (float) $pr->precio_venta > 0) ? null : 'precio de venta',
                $p->categoria ? null : 'categoría',
                $p->marca ? null : 'marca',
            ]);

            return $falta === [] ? null : ['nombre' => $p->nombre, 'detalle' => 'Falta '.implode(', ', $falta), 'tono' => 'ambar'];
        })->filter()->take(6);
    }
}
