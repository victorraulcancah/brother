<?php

namespace App\Services\Tablero\Modulos;

use App\Models\ProductoAlmacenStock;
use App\Services\Tablero\Periodo;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * El tablero de un módulo: cuatro cifras y una serie de gráficos. La web dibuja
 * cada gráfico según su `tipo`, así que un módulo solo dice qué mostrar.
 */
abstract class Modulo
{
    public function __construct(protected Periodo $periodo) {}

    /** @return array<int, array> */
    abstract public function indicadores(): array;

    /** @return array<int, array> */
    abstract public function graficos(): array;

    protected function indicador(
        string $label,
        float|int $valor,
        string $icono,
        string $formato = 'numero',
        float|int|null $anterior = null,
        ?string $vista = null,
    ): array {
        return compact('label', 'valor', 'icono', 'formato', 'anterior', 'vista');
    }

    /**
     * Cifras a lo largo del periodo.
     *
     * @param  array<string, string>  $series  campo => nombre
     * @param  array<string, Collection>  $porFecha  campo => [fecha => valor]
     */
    protected function tendencia(string $titulo, array $series, array $porFecha, string $forma = 'barras', string $formato = 'dinero', int $ancho = 2): array
    {
        $fechas = collect($porFecha)->flatMap(fn (Collection $dias) => $dias->keys())->unique()->sort()->values();

        return [
            'tipo' => 'tendencia',
            'titulo' => $titulo,
            'forma' => $forma,
            'formato' => $formato,
            'ancho' => $ancho,
            'series' => collect($series)->map(fn (string $nombre, string $campo) => compact('campo', 'nombre'))->values(),
            'filas' => $fechas->map(fn (string $fecha) => ['fecha' => $fecha]
                + collect($porFecha)->map(fn (Collection $dias) => round((float) ($dias[$fecha] ?? 0), 2))->all()),
        ];
    }

    /**
     * Un total repartido.
     *
     * @param  iterable<string, float|int>  $partes  nombre => valor
     * @param  array<string, string>  $estados  nombre => bien|atencion|mal, si son estados
     */
    protected function anillo(string $titulo, iterable $partes, string $formato = 'numero', string $centro = 'Total', array $estados = [], int $ancho = 1): array
    {
        return [
            'tipo' => 'anillo',
            'titulo' => $titulo,
            'formato' => $formato,
            'centro' => $centro,
            'ancho' => $ancho,
            'partes' => collect($partes)->map(fn ($valor, $nombre) => [
                'nombre' => (string) $nombre,
                'valor' => round((float) $valor, 2),
                'estado' => $estados[$nombre] ?? null,
            ])->values(),
        ];
    }

    /** @param Collection<int, array{nombre: string, valor: float|int, detalle?: ?string}> $filas */
    protected function ranking(string $titulo, Collection $filas, string $formato = 'numero', int $ancho = 1): array
    {
        return ['tipo' => 'ranking', 'titulo' => $titulo, 'formato' => $formato, 'ancho' => $ancho, 'filas' => $filas->values()];
    }

    /** @param Collection<int, array{nombre: string, detalle?: ?string, nota?: ?string, tono?: string}> $filas */
    protected function lista(string $titulo, Collection $filas, string $vista, string $vacio, int $ancho = 1): array
    {
        return ['tipo' => 'lista', 'titulo' => $titulo, 'vista' => $vista, 'vacio' => $vacio, 'ancho' => $ancho, 'filas' => $filas->values()];
    }

    /** Filas sumadas por el día de su fecha. */
    protected function porDia(Collection $filas, string $fecha, callable $valor): Collection
    {
        return $filas
            ->groupBy(function ($fila) use ($fecha) {
                $dia = data_get($fila, $fecha);

                return $dia instanceof \DateTimeInterface ? $dia->format('Y-m-d') : substr((string) $dia, 0, 10);
            })
            ->map(fn (Collection $dia) => $dia->sum($valor));
    }

    /** Agrupa por nombre y deja los primeros, de mayor a menor. */
    protected function mayores(Collection $filas, callable $nombre, callable $valor, ?callable $detalle = null, int $cuantos = 6): Collection
    {
        return $filas
            ->groupBy($nombre)
            ->map(fn (Collection $grupo, string $quien) => [
                'nombre' => $quien,
                'valor' => round((float) $grupo->sum($valor), 2),
                'detalle' => $detalle ? $detalle($grupo) : null,
            ])
            ->sortByDesc('valor')
            ->take($cuantos)
            ->values();
    }

    /** Stock sumado entre almacenes, con su mínimo. */
    protected function stockPorProducto(): Collection
    {
        return DB::table('producto_almacen_stock as s')
            ->join('productos as p', 'p.id', '=', 's.producto_id')
            ->groupBy('p.id', 'p.nombre')
            ->selectRaw('p.id, p.nombre, SUM(s.stock_actual) as stock, MAX(s.stock_minimo) as minimo')
            ->get();
    }

    protected function capitalEnStock(): float
    {
        return round((float) ProductoAlmacenStock::selectRaw('SUM(stock_actual * costo_promedio) as v')->value('v'), 2);
    }

    protected function soles(float|string $monto): string
    {
        return 'S/ '.number_format((float) $monto, 2);
    }

    protected function plural(int $cuantos, string $uno, string $varios): string
    {
        return "{$cuantos} ".($cuantos === 1 ? $uno : $varios);
    }
}
