<?php

namespace App\Services\Facturacion;

/**
 * Cuentas de un comprobante. Los precios de venta ya incluyen el impuesto, así
 * que de cada importe se saca el valor sin IGV y el impuesto es la diferencia:
 * el total del comprobante es exactamente lo que se cobró.
 */
class Calculo
{
    /** @return array línea lista para guardar, a partir de lo que se cobró por ella. */
    public static function linea(float $cantidad, float $total, string $afectacion): array
    {
        $total = round($total, 2);
        $valorVenta = $afectacion === 'gravado' ? round($total / (1 + Catalogos::TASA_IGV), 2) : $total;

        return [
            'cantidad' => $cantidad,
            'afectacion' => $afectacion,
            'precio_unitario' => round($total / $cantidad, 10),
            'valor_unitario' => round($valorVenta / $cantidad, 10),
            'valor_venta' => $valorVenta,
            'igv' => round($total - $valorVenta, 2),
            'total' => $total,
        ];
    }

    /** @return array{op_gravadas: float, op_exoneradas: float, op_inafectas: float, igv: float, total: float} */
    public static function totales(array $lineas): array
    {
        $suma = fn (string $campo, ?string $afectacion = null) => round(array_sum(array_map(
            fn (array $l) => $afectacion === null || $l['afectacion'] === $afectacion ? $l[$campo] : 0,
            $lineas,
        )), 2);

        return [
            'op_gravadas' => $suma('valor_venta', 'gravado'),
            'op_exoneradas' => $suma('valor_venta', 'exonerado'),
            'op_inafectas' => $suma('valor_venta', 'inafecto'),
            'igv' => $suma('igv'),
            'total' => $suma('total'),
        ];
    }
}
