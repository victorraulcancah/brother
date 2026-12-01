<?php

namespace App\Services\Tablero;

use App\Models\CuentaPorCobrar;
use App\Models\CuentaPorPagar;
use App\Models\MovimientoCaja;
use App\Models\NotaVenta;
use Illuminate\Support\Collection;

/** Cuándo se vende, cómo entra el dinero y qué se debe: lo usan los tableros de módulo. */
class TableroNegocio
{
    /** Día de la semana (1 lunes … 7 domingo) y hora en que se registró cada venta. */
    public function porDiaYHora(Collection $ventas): array
    {
        return $ventas
            ->groupBy(fn (NotaVenta $v) => $v->fecha_emision->isoWeekday().'-'.($v->created_at?->hour ?? 0))
            ->map(fn (Collection $grupo, string $clave) => [
                'dia' => (int) explode('-', $clave)[0],
                'hora' => (int) explode('-', $clave)[1],
                'ventas' => $grupo->count(),
                'total' => round($grupo->sum(fn ($v) => (float) $v->total), 2),
            ])
            ->values()->all();
    }

    public function ingresosPorMetodo(array $rango): array
    {
        $ingresos = MovimientoCaja::where('tipo', 'ingreso')
            ->whereBetween('fecha', $rango)
            ->get(['monto', 'cuenta_bancaria_id', 'billetera_id']);

        $por = $ingresos->groupBy(fn (MovimientoCaja $m) => $m->billetera_id
            ? 'billetera'
            : ($m->cuenta_bancaria_id ? 'transferencia' : 'efectivo'));

        return collect(['efectivo', 'transferencia', 'billetera'])
            ->map(fn (string $metodo) => [
                'metodo' => $metodo,
                'total' => round(($por[$metodo] ?? collect())->sum(fn ($m) => (float) $m->monto), 2),
            ])
            ->all();
    }

    /** Lo que se debe y lo que nos deben, según cuántos días lleva vencido. */
    public function antiguedad(): array
    {
        $tramos = [
            'Por vencer' => fn (int $dias) => $dias <= 0,
            '1 a 30 días' => fn (int $dias) => $dias >= 1 && $dias <= 30,
            '31 a 60 días' => fn (int $dias) => $dias >= 31 && $dias <= 60,
            'Más de 60' => fn (int $dias) => $dias > 60,
        ];

        $saldos = fn (string $modelo) => $modelo::whereIn('estado', ['pendiente', 'parcial'])
            ->get(['saldo', 'fecha_vencimiento'])
            ->map(fn ($c) => [
                'saldo' => (float) $c->saldo,
                // Sin fecha de vencimiento no está vencida.
                'dias' => $c->fecha_vencimiento
                    ? (int) round(today()->diffInDays($c->fecha_vencimiento->startOfDay(), false) * -1)
                    : 0,
            ]);

        $cobrar = $saldos(CuentaPorCobrar::class);
        $pagar = $saldos(CuentaPorPagar::class);

        return collect($tramos)->map(fn (callable $en, string $tramo) => [
            'tramo' => $tramo,
            'por_cobrar' => round($cobrar->filter(fn ($c) => $en($c['dias']))->sum('saldo'), 2),
            'por_pagar' => round($pagar->filter(fn ($c) => $en($c['dias']))->sum('saldo'), 2),
        ])->values()->all();
    }
}
