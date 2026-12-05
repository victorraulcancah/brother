<?php

namespace App\Services\Asistente;

use App\Http\Controllers\AlertaController;
use App\Models\AperturaCaja;
use App\Models\Baja;
use App\Models\Cliente;
use App\Models\Comprobante;
use App\Models\CuentaPorCobrar;
use App\Models\GuiaRemision;
use App\Models\MovimientoCaja;
use App\Models\NotaVenta;
use App\Models\Producto;
use App\Models\ProductoAlmacenStock;
use App\Services\Tablero\VentasPorProducto;
use Illuminate\Support\Carbon;
use InvalidArgumentException;

/**
 * Lo que el asistente puede consultar. Todo es de solo lectura: el asistente
 * nunca crea, cambia ni borra nada.
 */
class Herramientas
{
    private const LARGO_MAXIMO = 8000;

    /** Las definiciones que recibe el modelo. */
    public function definiciones(): array
    {
        $objeto = fn (array $propiedades = [], array $requeridas = []) => [
            'type' => 'object',
            'properties' => (object) $propiedades,
            'required' => $requeridas,
            'additionalProperties' => false,
        ];

        return [
            [
                'name' => 'buscar_clientes',
                'description' => 'Busca clientes por nombre o número de documento (DNI/RUC). Devuelve sus datos, cuánto deben y su última compra.',
                'inputSchema' => $objeto(['texto' => ['type' => 'string', 'description' => 'Nombre, parte del nombre o número de documento']], ['texto']),
            ],
            [
                'name' => 'buscar_productos',
                'description' => 'Busca productos por nombre o código. Devuelve sus presentaciones con precio de venta y el stock en cada almacén (en la unidad base).',
                'inputSchema' => $objeto(['texto' => ['type' => 'string', 'description' => 'Nombre o código del producto']], ['texto']),
            ],
            [
                'name' => 'resumen_ventas',
                'description' => 'Resumen de las ventas emitidas entre dos fechas: total, cantidad, contado y crédito, productos y clientes principales. Sin fechas, es el día de hoy.',
                'inputSchema' => $objeto([
                    'desde' => ['type' => 'string', 'description' => 'Fecha inicial YYYY-MM-DD'],
                    'hasta' => ['type' => 'string', 'description' => 'Fecha final YYYY-MM-DD'],
                ]),
            ],
            [
                'name' => 'cuentas_por_cobrar',
                'description' => 'Deudas de clientes pendientes de cobro, de la más antigua a la más reciente. Puede filtrar solo las vencidas o las de un cliente.',
                'inputSchema' => $objeto([
                    'solo_vencidas' => ['type' => 'boolean'],
                    'cliente' => ['type' => 'string', 'description' => 'Nombre o documento del cliente'],
                ]),
            ],
            [
                'name' => 'pendientes_sunat',
                'description' => 'Boletas, facturas, notas y guías de remisión que todavía no tienen respuesta de SUNAT, o que SUNAT rechazó, y las bajas en curso.',
                'inputSchema' => $objeto(),
            ],
            [
                'name' => 'estado_caja',
                'description' => 'Cajas abiertas en este momento, y lo que entró y salió de caja hoy.',
                'inputSchema' => $objeto(),
            ],
            [
                'name' => 'alertas',
                'description' => 'Las alertas del negocio: productos sin stock o bajo el mínimo, cobranzas y pagos vencidos, cajas que quedaron abiertas.',
                'inputSchema' => $objeto(),
            ],
        ];
    }

    /** Ejecuta una herramienta y devuelve su resultado como JSON. */
    public function usar(string $nombre, array $entrada): string
    {
        $datos = match ($nombre) {
            'buscar_clientes' => $this->clientes((string) ($entrada['texto'] ?? '')),
            'buscar_productos' => $this->productos((string) ($entrada['texto'] ?? '')),
            'resumen_ventas' => $this->ventas($entrada['desde'] ?? null, $entrada['hasta'] ?? null),
            'cuentas_por_cobrar' => $this->deudas((bool) ($entrada['solo_vencidas'] ?? false), $entrada['cliente'] ?? null),
            'pendientes_sunat' => $this->pendientesSunat(),
            'estado_caja' => $this->caja(),
            'alertas' => $this->alertas(),
            default => throw new InvalidArgumentException("No existe la herramienta {$nombre}."),
        };

        $json = json_encode($datos, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        return mb_strlen($json) > self::LARGO_MAXIMO ? mb_substr($json, 0, self::LARGO_MAXIMO).'… (recortado)' : $json;
    }

    private function clientes(string $texto): array
    {
        $texto = trim($texto);
        if (mb_strlen($texto) < 2) {
            throw new InvalidArgumentException('Escribe al menos 2 letras o números para buscar.');
        }

        return Cliente::where(fn ($q) => $q->where('nombre', 'like', "%{$texto}%")->orWhere('numero_documento', 'like', "%{$texto}%"))
            ->limit(8)->get()
            ->map(fn (Cliente $c) => [
                'nombre' => $c->nombre,
                'documento' => trim("{$c->tipo_documento} {$c->numero_documento}"),
                'telefono' => $c->telefono,
                'direccion' => $c->direccion,
                'activo' => (bool) $c->activo,
                'debe' => round((float) CuentaPorCobrar::where('cliente_id', $c->id)->whereIn('estado', ['pendiente', 'parcial'])->sum('saldo'), 2),
                'ultima_compra' => NotaVenta::where('cliente_id', $c->id)->where('estado', 'emitida')->max('fecha_emision'),
            ])->all();
    }

    private function productos(string $texto): array
    {
        $texto = trim($texto);
        if (mb_strlen($texto) < 2) {
            throw new InvalidArgumentException('Escribe al menos 2 letras o números para buscar.');
        }

        return Producto::with('presentaciones', 'unidadBase', 'categoria:id,nombre')
            ->where(fn ($q) => $q->where('nombre', 'like', "%{$texto}%")->orWhere('codigo', 'like', "%{$texto}%"))
            ->limit(8)->get()
            ->map(fn (Producto $p) => [
                'codigo' => $p->codigo,
                'nombre' => $p->nombre,
                'categoria' => $p->categoria?->nombre,
                'activo' => (bool) $p->activo,
                'unidad_base' => $p->unidadBase?->abreviatura,
                'presentaciones' => $p->presentaciones->map(fn ($pr) => [
                    'nombre' => $pr->nombre,
                    'equivale_a_unidad_base' => (float) $pr->factor_conversion,
                    'precio_venta' => (float) $pr->precio_venta,
                ])->all(),
                'stock_por_almacen' => ProductoAlmacenStock::with('almacen:id,nombre')->where('producto_id', $p->id)->get()
                    ->map(fn ($s) => [
                        'almacen' => $s->almacen?->nombre,
                        'stock' => (float) $s->stock_actual,
                        'reservado_por_pedidos' => (float) $s->stock_reservado,
                        'minimo' => (float) $s->stock_minimo,
                    ])->all(),
            ])->all();
    }

    private function ventas(?string $desde, ?string $hasta): array
    {
        $desde = $this->fecha($desde) ?? today();
        $hasta = $this->fecha($hasta) ?? $desde->copy();
        $rango = [$desde->toDateString(), $hasta->copy()->endOfDay()->toDateTimeString()];
        $ventas = NotaVenta::with('cliente:id,nombre')->where('estado', 'emitida')->whereBetween('fecha_emision', $rango)->get();
        $suma = fn ($lista) => round($lista->sum(fn ($v) => (float) $v->total), 2);

        return [
            'desde' => $rango[0],
            'hasta' => $hasta->toDateString(),
            'total' => $suma($ventas),
            'cantidad' => $ventas->count(),
            'contado' => $suma($ventas->where('tipo_pago', 'contado')),
            'credito' => $suma($ventas->where('tipo_pago', 'credito')),
            'anuladas' => NotaVenta::where('estado', 'anulada')->whereBetween('fecha_emision', $rango)->count(),
            'productos_principales' => VentasPorProducto::en($rango)->sortByDesc('total')->take(5)->values()->all(),
            'clientes_principales' => $ventas->groupBy(fn ($v) => $v->cliente?->nombre ?? 'Clientes varios')
                ->map(fn ($g, $nombre) => ['cliente' => $nombre, 'total' => $suma($g), 'ventas' => $g->count()])
                ->sortByDesc('total')->take(5)->values()->all(),
        ];
    }

    private function deudas(bool $soloVencidas, ?string $cliente): array
    {
        $cuentas = CuentaPorCobrar::with('cliente:id,nombre,numero_documento', 'notaVenta:id,serie,numero')
            ->whereIn('estado', ['pendiente', 'parcial'])
            ->when($soloVencidas, fn ($q) => $q->whereDate('fecha_vencimiento', '<', today()))
            ->when($cliente, fn ($q) => $q->whereHas('cliente', fn ($c) => $c->where('nombre', 'like', "%{$cliente}%")->orWhere('numero_documento', 'like', "%{$cliente}%")))
            ->orderBy('fecha_vencimiento');

        return [
            'total' => round((float) (clone $cuentas)->sum('saldo'), 2),
            'cantidad' => (clone $cuentas)->count(),
            'primeras' => $cuentas->limit(15)->get()->map(fn (CuentaPorCobrar $c) => [
                'cliente' => $c->cliente?->nombre,
                'venta' => $c->notaVenta ? "{$c->notaVenta->serie}-{$c->notaVenta->numero}" : null,
                'saldo' => (float) $c->saldo,
                'vence' => $c->fecha_vencimiento?->toDateString(),
                'dias_vencida' => $c->fecha_vencimiento?->lt(today()) ? (int) $c->fecha_vencimiento->diffInDays(today()) : 0,
            ])->all(),
        ];
    }

    private function pendientesSunat(): array
    {
        $comprobantes = Comprobante::whereIn('estado', ['pendiente', 'error', 'enviando', 'rechazado'])->latest('id')->limit(15)->get();

        return [
            'comprobantes' => $comprobantes->map(fn (Comprobante $c) => [
                'documento' => $c->documento, 'tipo' => $c->tipo_nombre, 'cliente' => $c->cliente_nombre,
                'total' => (float) $c->total, 'estado' => $c->estado, 'fecha' => $c->fecha_emision?->toDateString(),
                'mensaje_sunat' => $c->sunat_mensaje, 'entorno' => $c->entorno,
            ])->all(),
            'bajas_en_curso' => Baja::with('comprobante:id,serie,numero')->whereIn('estado', Baja::EN_CURSO)->get()
                ->map(fn (Baja $b) => ['documento' => $b->comprobante?->documento, 'identificador' => $b->identificador, 'estado' => $b->estado])->all(),
            'guias' => GuiaRemision::whereIn('estado', ['pendiente', 'error', 'enviando', 'en_proceso', 'rechazado'])->latest('id')->limit(10)->get()
                ->map(fn (GuiaRemision $g) => ['documento' => $g->documento, 'destinatario' => $g->destinatario_nombre, 'estado' => $g->estado, 'entorno' => $g->entorno])->all(),
        ];
    }

    private function caja(): array
    {
        $hoy = MovimientoCaja::whereDate('fecha', today())->get(['tipo', 'monto']);

        return [
            'cajas_abiertas' => AperturaCaja::with('caja:id,nombre', 'usuario:id,name')->where('estado', 'abierta')->get()
                ->map(fn (AperturaCaja $a) => [
                    'caja' => $a->caja?->nombre, 'usuario' => $a->usuario?->name,
                    'abierta_desde' => $a->fecha_apertura?->toDateTimeString(), 'monto_inicial' => (float) $a->monto_inicial,
                ])->all(),
            'ingresos_hoy' => round($hoy->where('tipo', 'ingreso')->sum(fn ($m) => (float) $m->monto), 2),
            'egresos_hoy' => round($hoy->where('tipo', 'egreso')->sum(fn ($m) => (float) $m->monto), 2),
        ];
    }

    private function alertas(): array
    {
        $datos = app(AlertaController::class)->index()->getData(true);

        return ['total' => $datos['total'] ?? 0, 'alertas' => array_slice($datos['alertas'] ?? [], 0, 20)];
    }

    private function fecha(?string $valor): ?Carbon
    {
        if (! $valor) {
            return null;
        }

        try {
            return Carbon::createFromFormat('Y-m-d', substr($valor, 0, 10))->startOfDay();
        } catch (\Throwable) {
            throw new InvalidArgumentException("La fecha {$valor} no es válida: usa AAAA-MM-DD.");
        }
    }
}
