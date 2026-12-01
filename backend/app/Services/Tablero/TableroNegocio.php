<?php

namespace App\Services\Tablero;

use App\Models\Cliente;
use App\Models\Compra;
use App\Models\CuentaPorCobrar;
use App\Models\CuentaPorPagar;
use App\Models\MovimientoCaja;
use App\Models\NotaVenta;
use Illuminate\Support\Collection;

/** Cuándo y a quién se vende, qué se compra, cómo entra el dinero y qué se debe. */
class TableroNegocio
{
    /** @param array{0: string, 1: string} $rango desde y hasta */
    public function resumen(array $rango): array
    {
        $ventas = NotaVenta::where('estado', 'emitida')
            ->whereBetween('fecha_emision', $rango)
            ->get(['id', 'cliente_id', 'fecha_emision', 'total', 'created_at']);

        return [
            'horas' => $this->porDiaYHora($ventas),
            'top_clientes' => $this->topClientes($ventas),
            'compras_por_dia' => $this->comprasPorDia($rango),
            'ingresos_por_metodo' => $this->ingresosPorMetodo($rango),
            'antiguedad' => $this->antiguedad(),
        ];
    }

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

    private function topClientes(Collection $ventas): array
    {
        $porCliente = $ventas->groupBy(fn (NotaVenta $v) => (int) $v->cliente_id)
            ->map(fn (Collection $grupo) => [
                'total' => round($grupo->sum(fn ($v) => (float) $v->total), 2),
                'ventas' => $grupo->count(),
            ])
            ->sortByDesc('total')->take(6);

        $nombres = Cliente::whereIn('id', $porCliente->keys())->pluck('nombre', 'id');

        return $porCliente
            ->map(fn (array $datos, int $id) => ['id' => $id, 'cliente' => $nombres[$id] ?? 'Clientes varios'] + $datos)
            ->values()->all();
    }

    private function comprasPorDia(array $rango): array
    {
        return Compra::where('estado', '!=', 'anulada')
            ->whereBetween('fecha', $rango)
            ->get(['fecha', 'total'])
            ->groupBy(fn (Compra $c) => $c->fecha->toDateString())
            ->sortKeys()
            ->map(fn (Collection $dia, string $fecha) => [
                'fecha' => $fecha,
                'total' => round($dia->sum(fn ($c) => (float) $c->total), 2),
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
