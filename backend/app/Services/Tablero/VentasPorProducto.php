<?php

namespace App\Services\Tablero;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Qué se vendió y cuánto dejó. El costo de una presentación es el costo promedio
 * de la unidad base por su factor de conversión.
 */
class VentasPorProducto
{
    private const GANANCIA = 'SUM((d.precio_unitario - (pp.factor_conversion * COALESCE(c.costo,0))) * d.cantidad)';

    /** Unidades, importe y ganancia de cada producto vendido en el rango. */
    public static function en(array $rango): Collection
    {
        return self::consulta($rango)
            ->groupBy('p.id', 'p.nombre')
            ->selectRaw('p.id, p.nombre,
                SUM(d.cantidad) as unidades,
                SUM(d.subtotal) as total,
                '.self::GANANCIA.' as ganancia')
            ->get()
            ->map(fn ($r) => [
                'id' => (int) $r->id,
                'producto' => $r->nombre,
                'unidades' => round((float) $r->unidades, 2),
                'total' => round((float) $r->total, 2),
                'ganancia' => round((float) $r->ganancia, 2),
            ]);
    }

    /** Importe y ganancia de cada día del rango. */
    public static function porDia(array $rango): Collection
    {
        return self::consulta($rango)
            ->groupByRaw('DATE(nv.fecha_emision)')
            ->selectRaw('DATE(nv.fecha_emision) as fecha, SUM(d.subtotal) as total, '.self::GANANCIA.' as ganancia')
            ->orderBy('fecha')
            ->get()
            ->map(fn ($r) => [
                'fecha' => $r->fecha,
                'total' => round((float) $r->total, 2),
                'ganancia' => round((float) $r->ganancia, 2),
            ]);
    }

    private static function consulta(array $rango): Builder
    {
        return DB::table('nota_venta_detalles as d')
            ->join('notas_venta as nv', 'nv.id', '=', 'd.nota_venta_id')
            ->join('producto_presentaciones as pp', 'pp.id', '=', 'd.producto_presentacion_id')
            ->join('productos as p', 'p.id', '=', 'pp.producto_id')
            ->leftJoin(DB::raw('(SELECT producto_id, AVG(NULLIF(costo_promedio,0)) AS costo FROM producto_almacen_stock GROUP BY producto_id) as c'), 'c.producto_id', '=', 'p.id')
            ->where('nv.estado', 'emitida')
            ->whereBetween('nv.fecha_emision', $rango);
    }
}
