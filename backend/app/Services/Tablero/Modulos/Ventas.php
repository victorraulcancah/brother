<?php

namespace App\Services\Tablero\Modulos;

use App\Models\NotaVenta;
use App\Models\Pedido;
use App\Services\Tablero\TableroFacturacion;
use App\Services\Tablero\TableroNegocio;
use Illuminate\Support\Collection;

class Ventas extends Modulo
{
    private ?Collection $delPeriodo = null;

    private function entre(array $rango): Collection
    {
        return NotaVenta::with('cliente:id,nombre', 'vendedor:id,name')
            ->where('estado', 'emitida')
            ->whereBetween('fecha_emision', $rango)
            ->get();
    }

    private function delPeriodo(): Collection
    {
        return $this->delPeriodo ??= $this->entre($this->periodo->rango);
    }

    public function indicadores(): array
    {
        $ahora = $this->delPeriodo();
        $antes = $this->entre($this->periodo->anterior);
        $total = fn (Collection $v) => round($v->sum(fn ($n) => (float) $n->total), 2);
        $clientes = fn (Collection $v) => $v->pluck('cliente_id')->filter()->unique()->count();

        return [
            $this->indicador('Ventas', $total($ahora), 'dinero', 'dinero', $total($antes), '/notas-venta'),
            $this->indicador('N° de ventas', $ahora->count(), 'recibo', anterior: $antes->count(), vista: '/notas-venta'),
            $this->indicador('Clientes atendidos', $clientes($ahora), 'personas', anterior: $clientes($antes), vista: '/clientes'),
            $this->indicador('Pedidos pendientes', Pedido::where('estado', 'pendiente')->count(), 'pedido', vista: '/pedidos'),
        ];
    }

    public function graficos(): array
    {
        $ventas = $this->delPeriodo();
        $sunat = app(TableroFacturacion::class)->resumen($this->periodo->rango)['estados'];
        $monto = fn ($v) => (float) $v->total;
        $cuantas = fn (Collection $g) => $this->plural($g->count(), 'venta', 'ventas');

        return [
            $this->tendencia('Ventas por día', ['total' => 'Ventas'], ['total' => $this->porDia($ventas, 'fecha_emision', $monto)], 'area'),
            $this->anillo('Contado y crédito', [
                'Contado' => $ventas->where('tipo_pago', 'contado')->sum($monto),
                'Crédito' => $ventas->where('tipo_pago', 'credito')->sum($monto),
            ], 'dinero'),
            ['tipo' => 'horas', 'ancho' => 2, 'celdas' => app(TableroNegocio::class)->porDiaYHora($ventas)],
            $this->anillo(
                'Estado ante SUNAT',
                ['Aceptados' => $sunat['aceptados'], 'Por enviar' => $sunat['por_enviar'], 'Rechazados' => $sunat['rechazados']],
                centro: 'Emitidos',
                estados: ['Aceptados' => 'bien', 'Por enviar' => 'atencion', 'Rechazados' => 'mal'],
            ),
            $this->ranking('Mejores clientes', $this->mayores($ventas, fn ($v) => $v->cliente?->nombre ?? 'Clientes varios', $monto, $cuantas), 'dinero'),
            $this->ranking('Ventas por vendedor', $this->mayores($ventas, fn ($v) => $v->vendedor?->name ?? 'Sin vendedor', $monto, $cuantas), 'dinero'),
            $this->lista(
                'Pedidos por atender',
                Pedido::with('cliente:id,nombre')->where('estado', 'pendiente')->orderBy('fecha_entrega')->limit(6)->get()
                    ->map(fn (Pedido $p) => [
                        'nombre' => $p->cliente?->nombre ?? 'Clientes varios',
                        'detalle' => "{$p->serie}-{$p->numero}".($p->fecha_entrega ? ' · entrega '.$p->fecha_entrega->format('d/m') : ''),
                        'nota' => $this->soles($p->total),
                        'tono' => $p->fecha_entrega?->lt(today()) ? 'rojo' : 'gris',
                    ]),
                '/pedidos',
                'No hay pedidos pendientes',
            ),
        ];
    }
}
