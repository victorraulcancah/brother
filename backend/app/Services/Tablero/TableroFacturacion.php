<?php

namespace App\Services\Tablero;

use App\Models\Comprobante;
use App\Models\Empresa;
use App\Models\NotaVenta;
use App\Services\Facturacion\Catalogos;
use App\Services\Facturacion\ConfiguracionService;
use Illuminate\Support\Collection;

/**
 * La facturación electrónica en el Escritorio. Solo cuenta el entorno en uso:
 * las pruebas y los comprobantes reales no se mezclan.
 */
class TableroFacturacion
{
    private const POR_ENVIAR = ['pendiente', 'enviando', 'error'];

    public function __construct(private ConfiguracionService $configuracion) {}

    /** @param array{0: string, 1: string} $rango desde y hasta */
    public function resumen(array $rango): array
    {
        $entorno = Empresa::activa() ? $this->configuracion->actual()->entorno : 'beta';

        $delPeriodo = Comprobante::where('entorno', $entorno)
            ->whereBetween('fecha_emision', $rango)
            ->get(['id', 'tipo', 'estado', 'serie', 'numero', 'fecha_emision', 'total', 'igv', 'op_gravadas', 'op_exoneradas', 'op_inafectas']);

        // Lo rechazado o dado de baja no vale; una nota de crédito resta.
        $vigentes = $delPeriodo->whereNotIn('estado', Comprobante::SIN_VALOR);
        $neto = fn (string $campo) => round($vigentes->sum(
            fn (Comprobante $c) => ($c->tipo === Catalogos::NOTA_CREDITO ? -1 : 1) * (float) $c->{$campo}
        ), 2);

        // Lo que espera a SUNAT no depende del periodo elegido: hay plazo para enviarlo.
        $sinResolver = Comprobante::where('entorno', $entorno)->whereIn('estado', [...self::POR_ENVIAR, 'rechazado']);

        return [
            'entorno' => $entorno,
            'facturado' => $neto('total'),
            'igv' => $neto('igv'),
            'gravadas' => $neto('op_gravadas'),
            'exoneradas' => $neto('op_exoneradas'),
            'inafectas' => $neto('op_inafectas'),
            'emitidos' => $delPeriodo->count(),
            'estados' => [
                'aceptados' => $delPeriodo->filter->estaAceptado()->count(),
                'por_enviar' => $delPeriodo->whereIn('estado', self::POR_ENVIAR)->count(),
                'rechazados' => $delPeriodo->where('estado', 'rechazado')->count(),
            ],
            'tipos' => $this->porTipo($vigentes),
            'por_dia' => $this->porDia($vigentes),
            'sin_resolver' => [
                'por_enviar' => (clone $sinResolver)->whereIn('estado', self::POR_ENVIAR)->count(),
                'rechazados' => (clone $sinResolver)->where('estado', 'rechazado')->count(),
                'lista' => (clone $sinResolver)->latest('id')->limit(6)->get()->map(fn (Comprobante $c) => [
                    'id' => $c->id,
                    'documento' => $c->documento,
                    'tipo' => $c->tipo_nombre,
                    'cliente' => $c->cliente_nombre,
                    'total' => (float) $c->total,
                    'estado' => $c->estado,
                ])->values(),
            ],
            'ventas' => $this->ventasConComprobante($rango, $entorno),
        ];
    }

    private function porTipo(Collection $vigentes): array
    {
        return collect(Catalogos::TIPOS)->map(function (string $nombre, string|int $codigo) use ($vigentes) {
            $deEste = $vigentes->where('tipo', (string) $codigo);

            return [
                'tipo' => (string) $codigo,
                'nombre' => $nombre,
                'cantidad' => $deEste->count(),
                'total' => round($deEste->sum(fn (Comprobante $c) => (float) $c->total), 2),
            ];
        })->values()->all();
    }

    private function porDia(Collection $vigentes): array
    {
        return $vigentes
            ->groupBy(fn (Comprobante $c) => $c->fecha_emision->toDateString())
            ->sortKeys()
            ->map(fn (Collection $dia, string $fecha) => [
                'fecha' => $fecha,
                'facturas' => round($dia->where('tipo', Catalogos::FACTURA)->sum(fn ($c) => (float) $c->total), 2),
                'boletas' => round($dia->where('tipo', Catalogos::BOLETA)->sum(fn ($c) => (float) $c->total), 2),
            ])
            ->values()->all();
    }

    /** Cuántas ventas del periodo ya tienen su boleta o factura. */
    private function ventasConComprobante(array $rango, string $entorno): array
    {
        $ventas = NotaVenta::where('estado', 'emitida')->whereBetween('fecha_emision', $rango);

        return [
            'total' => (clone $ventas)->count(),
            // Igual que al facturar: un comprobante real vale siempre; uno de prueba, solo en pruebas.
            'con_comprobante' => (clone $ventas)->whereHas('comprobantes', fn ($q) => $q
                ->whereIn('tipo', [Catalogos::FACTURA, Catalogos::BOLETA])
                ->whereNotIn('estado', Comprobante::SIN_VALOR)
                ->whereIn('entorno', [$entorno, 'produccion']))->count(),
        ];
    }
}
