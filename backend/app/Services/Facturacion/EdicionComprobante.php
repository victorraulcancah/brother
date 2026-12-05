<?php

namespace App\Services\Facturacion;

use App\Models\Comprobante;
use App\Models\ComprobanteDetalle;
use App\Models\CuentaPorCobrar;
use App\Models\NotaVenta;
use App\Models\ProductoPresentacion;
use App\Services\NotaVentaService;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Editar a mano una boleta o factura que todavía no salió a SUNAT: cliente,
 * fechas, líneas (descripción, unidad, cantidad, precio, impuesto) y
 * observaciones. Si cambian los productos, las cantidades, los importes o la
 * fecha, la venta se corrige igual (stock, caja y deuda) para que ambas digan
 * lo mismo. Al guardar el XML se genera de nuevo con el mismo número.
 */
class EdicionComprobante
{
    /** Tipo de documento que se elige en pantalla cuando el cliente no se identifica. */
    public const SIN_DOCUMENTO = 'sin';

    public function __construct(protected ComprobanteService $comprobantes) {}

    public function guardar(Comprobante $comprobante, array $datos): Comprobante
    {
        $this->exigirBoletaOFactura($comprobante);

        return DB::transaction(function () use ($comprobante, $datos) {
            $comprobante = Comprobante::lockForUpdate()->findOrFail($comprobante->id);

            if (! $comprobante->seEdita()) {
                throw new InvalidArgumentException(
                    "La {$comprobante->tipo_nombre} {$comprobante->documento} ya salió a SUNAT: no se puede editar."
                );
            }

            [$cabecera, $lineas] = $this->armar($comprobante, $datos);
            $this->corregirVenta($comprobante, $datos, $cabecera, $lineas);

            return $this->comprobantes->editarDocumento($comprobante, $cabecera, $lineas);
        });
    }

    /**
     * El comprobante como quedaría, sin guardar nada, para la vista previa. Si
     * algo no se podría guardar, se devuelve el motivo junto con la vista.
     *
     * @return array{0: Comprobante, 1: ?string}
     */
    public function vistaPrevia(Comprobante $comprobante, array $datos): array
    {
        $this->exigirBoletaOFactura($comprobante);

        $aviso = null;
        try {
            [$cabecera, $lineas] = $this->armar($comprobante, $datos);
        } catch (InvalidArgumentException $e) {
            $aviso = $e->getMessage();
            [$cabecera, $lineas] = $this->armar($comprobante, $datos, estricto: false);
        }

        $copia = $comprobante->replicate();
        $copia->id = $comprobante->id;
        $copia->forceFill($cabecera);
        $copia->setRelation('detalles', collect($lineas)->map(fn (array $l) => new ComprobanteDetalle($l)));
        $copia->setRelation('afectado', $comprobante->afectado);

        return [$copia, $aviso];
    }

    /**
     * Cabecera y líneas del comprobante a partir de lo que llegó de la pantalla.
     *
     * @return array{0: array, 1: array}
     */
    private function armar(Comprobante $comprobante, array $datos, bool $estricto = true): array
    {
        $presentaciones = ProductoPresentacion::with('producto:id,codigo')
            ->whereIn('id', collect($datos['items'])->pluck('producto_presentacion_id'))
            ->get()->keyBy('id');

        $lineas = collect($datos['items'])->values()->map(function (array $item) use ($presentaciones) {
            $cantidad = (float) $item['cantidad'];
            $total = round($cantidad * (float) $item['precio_unitario'], 2);

            return [
                'producto_presentacion_id' => (int) $item['producto_presentacion_id'],
                'codigo' => $presentaciones->get($item['producto_presentacion_id'])?->producto?->codigo,
                'descripcion' => trim($item['descripcion']),
                'unidad' => strtoupper($item['unidad']),
            ] + Calculo::linea($cantidad, $total, $item['afectacion']);
        })->all();

        $totales = Calculo::totales($lineas);
        $emision = substr($datos['fecha_emision'], 0, 10);
        $credito = $comprobante->tipo === Catalogos::FACTURA && $comprobante->notaVenta?->tipo_pago === 'credito';
        $vence = $credito ? ($datos['fecha_vencimiento'] ?? null) : null;

        [$tipoDoc, $numero] = $datos['cliente_tipo_doc'] === self::SIN_DOCUMENTO
            ? ['1', '00000000']
            : [$datos['cliente_tipo_doc'], trim((string) ($datos['cliente_num_doc'] ?? ''))];

        if ($estricto) {
            $this->validar($comprobante->tipo, $tipoDoc, $numero, $totales['total'], $emision, $vence, $credito);
        }

        return [[
            'cliente_tipo_doc' => $tipoDoc,
            'cliente_num_doc' => $numero !== '' ? $numero : '00000000',
            'cliente_nombre' => trim($datos['cliente_nombre']),
            'cliente_direccion' => trim((string) ($datos['cliente_direccion'] ?? '')) ?: null,
            'fecha_emision' => $emision,
            'fecha_vencimiento' => $vence,
            'forma_pago' => $credito ? 'credito' : 'contado',
            'observaciones' => trim((string) ($datos['observaciones'] ?? '')) ?: null,
        ] + $totales, $lineas];
    }

    private function validar(string $tipo, string $tipoDoc, string $numero, float $total, string $emision, ?string $vence, bool $credito): void
    {
        $valido = match ($tipoDoc) {
            '6' => (bool) preg_match('/^\d{11}$/', $numero),
            '1' => (bool) preg_match('/^\d{8}$/', $numero) && $numero !== '00000000',
            default => $numero !== '',
        };

        if ($tipo === Catalogos::FACTURA && ($tipoDoc !== '6' || ! $valido)) {
            throw new InvalidArgumentException('La factura necesita un cliente con RUC de 11 dígitos.');
        }
        if ($tipo === Catalogos::BOLETA && ! $valido) {
            if ($numero !== '00000000') {
                throw new InvalidArgumentException('El número de documento del cliente no es válido.');
            }
            if ($total > Catalogos::BOLETA_MAXIMO_SIN_IDENTIFICAR) {
                throw new InvalidArgumentException('Una boleta de más de S/ 700 necesita un cliente con su documento.');
            }
        }
        if ($total <= 0) {
            throw new InvalidArgumentException('El comprobante no puede salir en cero.');
        }
        if ($emision > today()->toDateString()) {
            throw new InvalidArgumentException('La fecha de emisión no puede ser futura.');
        }
        if ($credito && (! $vence || $vence <= $emision)) {
            throw new InvalidArgumentException('Una factura al crédito necesita una fecha de vencimiento posterior a la emisión.');
        }
    }

    /** Si cambió lo que mueve stock, caja o deuda, la venta se corrige con lo mismo. */
    private function corregirVenta(Comprobante $comprobante, array $datos, array $cabecera, array $lineas): void
    {
        $venta = $comprobante->notaVenta()->with('detalles', 'pagos')->first();
        if (! $venta) {
            return;
        }

        $clave = fn ($filas) => collect($filas)
            ->map(fn ($f) => [(int) $f['producto_presentacion_id'], round((float) $f['cantidad'], 2), round((float) ($f['total'] ?? $f['subtotal']), 2)])
            ->values()->all();
        $clienteNuevo = $datos['cliente_id'] ?? null;

        $igual = $clave($lineas) === $clave($venta->detalles->map->only('producto_presentacion_id', 'cantidad', 'subtotal'))
            && $cabecera['fecha_emision'] === $venta->fecha_emision->toDateString()
            && (! $clienteNuevo || (int) $clienteNuevo === (int) $venta->cliente_id);

        if ($igual) {
            return;
        }

        $total = $cabecera['total'];

        app(NotaVentaService::class)->actualizar($venta, [
            'cliente_id' => $clienteNuevo ?: $venta->cliente_id,
            'almacen_id' => $venta->almacen_id,
            'vendedor_id' => $venta->vendedor_id,
            'fecha_emision' => $cabecera['fecha_emision'],
            'moneda' => $venta->moneda,
            'tipo_pago' => $venta->tipo_pago,
            'subtotal' => $total,
            'descuento_total' => 0,
            'total' => $total,
            'observaciones' => $venta->observaciones,
            'fecha_vencimiento' => $cabecera['fecha_vencimiento'] ?? $this->vencimientoDeLaDeuda($venta),
            'detalles' => collect($lineas)->map(fn (array $l) => [
                'producto_presentacion_id' => $l['producto_presentacion_id'],
                'cantidad' => $l['cantidad'],
                'precio_unitario' => round($l['precio_unitario'], 2),
                'descuento' => 0,
                'subtotal' => $l['total'],
            ])->all(),
            'pagos' => $this->pagos($venta, $total, $cabecera['fecha_emision']),
        ], rearmarComprobante: false);
    }

    /** Los cobros de la venta con el total nuevo. */
    private function pagos(NotaVenta $venta, float $total, string $fecha): array
    {
        if ($venta->tipo_pago === 'credito') {
            return [['metodo_pago_id' => null, 'forma_pago' => 'credito', 'monto' => $total, 'fecha' => $fecha, 'referencia' => null]];
        }

        $cobros = $venta->pagos->where('forma_pago', '!=', 'credito')->values();
        $cobrado = round($cobros->sum(fn ($p) => (float) $p->monto), 2);

        if ($cobros->count() > 1 && abs($cobrado - $total) > 0.01) {
            throw new InvalidArgumentException('La venta se cobró con varios medios de pago: cambia los importes desde la venta.');
        }

        return $cobros->map(fn ($p) => [
            'metodo_pago_id' => $p->metodo_pago_id,
            'forma_pago' => $p->forma_pago,
            'cuenta_bancaria_id' => $p->cuenta_bancaria_id,
            'billetera_id' => $p->billetera_id,
            'monto' => $cobros->count() === 1 ? $total : (float) $p->monto,
            'fecha' => $fecha,
            'referencia' => $p->referencia,
        ])->all();
    }

    private function vencimientoDeLaDeuda(NotaVenta $venta): ?string
    {
        return CuentaPorCobrar::where('nota_venta_id', $venta->id)->value('fecha_vencimiento');
    }

    private function exigirBoletaOFactura(Comprobante $comprobante): void
    {
        if (! in_array($comprobante->tipo, [Catalogos::FACTURA, Catalogos::BOLETA], true)) {
            throw new InvalidArgumentException('Las notas se corrigen desde su propio formulario.');
        }
    }
}
