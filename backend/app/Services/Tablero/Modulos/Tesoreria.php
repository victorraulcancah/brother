<?php

namespace App\Services\Tablero\Modulos;

use App\Models\AperturaCaja;
use App\Models\CuentaPorCobrar;
use App\Models\CuentaPorPagar;
use App\Models\MovimientoCaja;
use App\Services\Tablero\TableroNegocio;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

class Tesoreria extends Modulo
{
    private const METODOS = ['efectivo' => 'Efectivo', 'transferencia' => 'Transferencia', 'billetera' => 'Billetera digital'];

    private function entre(array $rango): Collection
    {
        return MovimientoCaja::with('motivo:id,nombre')->whereBetween('fecha', $rango)->get();
    }

    public function indicadores(): array
    {
        $de = fn (Collection $m, string $tipo) => round($m->where('tipo', $tipo)->sum(fn ($x) => (float) $x->monto), 2);
        $ahora = $this->entre($this->periodo->rango);
        $antes = $this->entre($this->periodo->anterior);
        $saldo = fn (Collection $m) => round($de($m, 'ingreso') - $de($m, 'egreso'), 2);
        $porCobrar = (float) CuentaPorCobrar::whereIn('estado', ['pendiente', 'parcial'])->sum('saldo');

        return [
            $this->indicador('Ingresos', $de($ahora, 'ingreso'), 'entra', 'dinero', $de($antes, 'ingreso'), '/movimientos-caja'),
            $this->indicador('Egresos', $de($ahora, 'egreso'), 'sale', 'dinero', $de($antes, 'egreso'), '/movimientos-caja'),
            $this->indicador('Saldo del periodo', $saldo($ahora), 'caja', 'dinero', $saldo($antes), '/movimientos-caja'),
            $this->indicador('Por cobrar', round($porCobrar, 2), 'cobrar', 'dinero', vista: '/cuentas-por-cobrar'),
        ];
    }

    public function graficos(): array
    {
        $movimientos = $this->entre($this->periodo->rango);
        $negocio = app(TableroNegocio::class);
        $monto = fn ($m) => (float) $m->monto;

        return [
            $this->tendencia('Ingresos y egresos', ['ingresos' => 'Ingresos', 'egresos' => 'Egresos'], [
                'ingresos' => $this->porDia($movimientos->where('tipo', 'ingreso'), 'fecha', $monto),
                'egresos' => $this->porDia($movimientos->where('tipo', 'egreso'), 'fecha', $monto),
            ]),
            $this->anillo('Cómo entra el dinero', collect($negocio->ingresosPorMetodo($this->periodo->rango))
                ->mapWithKeys(fn (array $m) => [self::METODOS[$m['metodo']] => $m['total']]), 'dinero', 'Ingresos'),
            ['tipo' => 'antiguedad', 'ancho' => 2, 'tramos' => $negocio->antiguedad()],
            $this->anillo('En qué sale el dinero', $movimientos->where('tipo', 'egreso')
                ->groupBy(fn ($m) => $m->motivo?->nombre ?? 'Sin motivo')
                ->map(fn (Collection $g) => $g->sum($monto))->sortDesc(), 'dinero', 'Egresos'),
            $this->lista(
                'Cajas abiertas',
                AperturaCaja::with('caja:id,nombre', 'usuario:id,name')->where('estado', 'abierta')->latest('fecha_apertura')->limit(6)->get()
                    ->map(fn (AperturaCaja $a) => [
                        'nombre' => $a->caja?->nombre ?? 'Caja',
                        'detalle' => trim(($a->usuario?->name ?? '').' · desde '.$a->fecha_apertura?->format('d/m H:i'), ' ·'),
                        'nota' => $this->soles($a->monto_inicial),
                        'tono' => 'verde',
                    ]),
                '/cajas',
                'No hay cajas abiertas',
            ),
            $this->lista('Cobros por hacer', $this->deudas(CuentaPorCobrar::with('cliente:id,nombre'), 'cliente'), '/cuentas-por-cobrar', 'Nadie nos debe'),
            $this->lista('Pagos por hacer', $this->deudas(CuentaPorPagar::with('proveedor:id,nombre'), 'proveedor'), '/cuentas-por-pagar', 'No debemos nada'),
        ];
    }

    private function deudas(Builder $consulta, string $quien): Collection
    {
        return $consulta->whereIn('estado', ['pendiente', 'parcial'])->orderBy('fecha_vencimiento')->limit(6)->get()
            ->toBase()
            ->map(fn ($c) => [
                'nombre' => $c->{$quien}?->nombre ?? 'Sin nombre',
                'detalle' => $c->fecha_vencimiento ? 'Vence '.$c->fecha_vencimiento->format('d/m/Y') : 'Sin vencimiento',
                'nota' => $this->soles($c->saldo),
                'tono' => $c->fecha_vencimiento?->lt(today()) ? 'rojo' : 'gris',
            ]);
    }
}
