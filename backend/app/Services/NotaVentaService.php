<?php
namespace App\Services;

use App\Support\Correlativo;
use App\Models\AperturaCaja;
use App\Models\Comprobante;
use App\Models\CuentaPorCobrar;
use App\Models\MotivoMovimiento;
use App\Models\MovimientoCaja;
use App\Models\NotaVenta;
use App\Models\SerieDocumento;
use App\Models\User;
use App\Services\Facturacion\Catalogos;
use App\Services\Facturacion\ComprobanteService;
use Illuminate\Support\Facades\DB;

/**
 * Emitir, editar y anular notas de venta.
 *
 * Una venta toca tres cosas fuera de sí misma: descuenta stock, registra el
 * ingreso en caja y, si es al crédito, crea la cuenta por cobrar. Editar una
 * venta es deshacer las tres y volver a aplicarlas con los datos nuevos, todo
 * dentro de una transacción: si algo falla, no queda a medias.
 */
class NotaVentaService
{
    public function __construct(
        protected StockService $stockService,
        protected ComprobanteService $comprobantes,
    ) {}

    public function crear(array $data): NotaVenta
    {
        return DB::transaction(function () use ($data) {
            $serie = $data['serie'] ?? 'NV01';
            $serieDoc = SerieDocumento::where('tipo_documento', 'nota_venta')
                ->where('serie', $serie)
                ->lockForUpdate()
                ->firstOrCreate(
                    ['tipo_documento' => 'nota_venta', 'serie' => $serie],
                    ['numero_actual' => 0, 'activo' => true]
                );
            $serieDoc->increment('numero_actual');
            $numero = Correlativo::pad($serieDoc->numero_actual);

            $nota = NotaVenta::create($this->cabecera($data) + [
                'serie' => $serie,
                'numero' => $numero,
                'estado' => 'emitida',
            ]);

            $this->aplicar($nota, $data);

            // Si se vende con boleta o factura, nace junto con la venta: si no se
            // puede emitir (falta el RUC, la configuración…), no queda ni la venta.
            $tipo = ['boleta' => Catalogos::BOLETA, 'factura' => Catalogos::FACTURA][$data['comprobante'] ?? ''] ?? null;
            if ($tipo) {
                $this->comprobantes->emitirDesdeVenta(
                    $nota,
                    $tipo,
                    $data['fecha_emision'],
                    $data['fecha_vencimiento'] ?? null,
                );
            }

            return $this->conRelaciones($nota);
        });
    }

    /**
     * Edita una venta emitida: revierte lo que había y vuelve a aplicar.
     * Conserva serie y número — es el mismo documento corregido. Su boleta o
     * factura, si aún no se envió, se vuelve a armar con los datos nuevos.
     */
    public function actualizar(NotaVenta $notaVenta, array $data, bool $rearmarComprobante = true): NotaVenta
    {
        if ($notaVenta->estado !== 'emitida') {
            throw new \InvalidArgumentException('Solo se pueden editar notas de venta emitidas.');
        }

        // Quien edita el comprobante a mano lo arma él mismo: aquí solo se corrige la venta.
        $porRearmar = $rearmarComprobante ? $this->comprobantes->queAmparan($notaVenta->comprobantes()->get()) : collect();

        if ($enviado = $porRearmar->first(fn ($c) => ! $c->seEdita())) {
            $this->negarPor($enviado);
        }

        // Con cobros ya aplicados contra la cuenta por cobrar, revertir dejaría
        // esos pagos apuntando a una deuda que deja de existir.
        $cobrado = CuentaPorCobrar::where('nota_venta_id', $notaVenta->id)->sum('monto_pagado');
        if ((float) $cobrado > 0) {
            throw new \InvalidArgumentException(
                'Esta venta ya tiene cobros registrados en Cuentas por Cobrar. Anúlala y emite una nueva.'
            );
        }

        $fechaAntes = substr((string) $notaVenta->getRawOriginal('fecha_emision'), 0, 10);

        return DB::transaction(function () use ($notaVenta, $data, $porRearmar, $fechaAntes) {
            $this->revertir($notaVenta);

            $notaVenta->detalles()->delete();
            $notaVenta->pagos()->delete();
            $notaVenta->update($this->cabecera($data));

            $this->aplicar($notaVenta->fresh(), $data);

            // Al final: si el comprobante no se puede armar, la edición entera se deshace.
            $fecha = substr($data['fecha_emision'], 0, 10);
            foreach ($porRearmar as $comprobante) {
                $this->comprobantes->rearmar(
                    $comprobante,
                    $notaVenta->fresh(),
                    $fecha === $fechaAntes ? null : $fecha,
                    $data['fecha_vencimiento'] ?? null,
                );
            }

            return $this->conRelaciones($notaVenta->fresh());
        });
    }

    public function anular(NotaVenta $notaVenta, string $motivo, bool $porNotaCredito = false): NotaVenta
    {
        if ($notaVenta->estado !== 'emitida') {
            throw new \InvalidArgumentException('Solo se pueden anular notas de venta emitidas');
        }

        if (! $porNotaCredito) {
            $this->exigirSinComprobante($notaVenta);
        }

        return DB::transaction(function () use ($notaVenta, $motivo) {
            $this->revertir($notaVenta, 'anulacion_nota_venta');

            $notaVenta->update([
                'estado' => 'anulada',
                'motivo_anulacion' => $motivo,
                'usuario_anula_id' => auth()->id(),
                'fecha_anulacion' => now(),
            ]);

            return $this->conRelaciones($notaVenta);
        });
    }

    /** Con boleta o factura emitida, la venta no se anula por su cuenta. */
    private function exigirSinComprobante(NotaVenta $nota): void
    {
        if ($comprobante = $this->comprobantes->vigenteDe($nota)) {
            $this->negarPor($comprobante);
        }
    }

    private function negarPor(Comprobante $comprobante): never
    {
        throw new \InvalidArgumentException(
            "La venta tiene la {$comprobante->tipo_nombre} {$comprobante->documento}: corrígela con una nota de crédito."
        );
    }

    /* ------------------------------------------------------------------ */

    /** Columnas propias de la venta (sin serie, número ni estado). */
    private function cabecera(array $data): array
    {
        return [
            'cliente_id' => $data['cliente_id'] ?? null,
            'almacen_id' => $data['almacen_id'],
            'vendedor_id' => $data['vendedor_id'],
            'fecha_emision' => $data['fecha_emision'],
            'moneda' => $data['moneda'] ?? 'PEN',
            'tipo_pago' => $data['tipo_pago'] ?? 'contado',
            'subtotal' => $data['subtotal'],
            'descuento_total' => $data['descuento_total'] ?? 0,
            'total' => $data['total'],
            'observaciones' => $data['observaciones'] ?? null,
        ];
    }

    /** Crea líneas y pagos, descuenta stock, cobra en caja y genera la deuda. */
    private function aplicar(NotaVenta $nota, array $data): void
    {
        $nota->detalles()->createMany($data['detalles']);
        $nota->pagos()->createMany($data['pagos']);

        $nota->load(['detalles.presentacion', 'almacen']);

        foreach ($nota->detalles as $detalle) {
            $this->stockService->salida(
                $detalle->presentacion,
                $nota->almacen,
                (float) $detalle->cantidad,
                0,
                'nota_venta',
                'nota_venta',
                $nota->id,
                auth()->id(),
                $data['fecha_emision'],
                respetarReservas: true
            );
        }

        // El ingreso de caja va a la caja del vendedor (una caja pertenece a un usuario).
        $cajaId = User::find($data['vendedor_id'])?->caja_id;
        $apertura = $cajaId
            ? AperturaCaja::where('estado', 'abierta')
                ->where('caja_id', $cajaId)
                ->latest('fecha_apertura')
                ->first()
            : null;

        if ($apertura && $data['tipo_pago'] === 'contado') {
            // Sin motivo, el movimiento aparece con "—" en Mi Caja.
            $motivoVentaId = MotivoMovimiento::where('tipo', 'entrada')
                ->where('nombre', 'Ingreso por venta')
                ->value('id');

            foreach ($data['pagos'] as $pago) {
                MovimientoCaja::create([
                    'apertura_caja_id' => $apertura->id,
                    'tipo' => 'ingreso',
                    'motivo_movimiento_id' => $motivoVentaId,
                    'descripcion' => "Venta {$nota->serie}-{$nota->numero}",
                    'cuenta_bancaria_id' => ($pago['forma_pago'] ?? null) === 'transferencia' ? ($pago['cuenta_bancaria_id'] ?? null) : null,
                    'billetera_id' => ($pago['forma_pago'] ?? null) === 'billetera' ? ($pago['billetera_id'] ?? null) : null,
                    'monto' => $pago['monto'],
                    'fecha' => $pago['fecha'],
                    'numero_operacion' => $pago['referencia'] ?? null,
                    'documento_referencia_tipo' => 'nota_venta',
                    'documento_referencia_id' => $nota->id,
                ]);
            }
        }

        if ($data['tipo_pago'] === 'credito' && ($data['cliente_id'] ?? null)) {
            CuentaPorCobrar::create([
                'nota_venta_id' => $nota->id,
                'cliente_id' => $data['cliente_id'],
                'monto_total' => $data['total'],
                'monto_pagado' => 0,
                'saldo' => $data['total'],
                'fecha_vencimiento' => $data['fecha_vencimiento'] ?? $data['fecha_emision'],
                'estado' => 'pendiente',
            ]);
        }
    }

    /** Deshace el efecto de la venta: devuelve stock, borra caja y deuda. */
    private function revertir(NotaVenta $nota, string $origen = 'edicion_nota_venta'): void
    {
        $nota->load(['detalles.presentacion', 'almacen']);

        foreach ($nota->detalles as $detalle) {
            $this->stockService->entrada(
                $detalle->presentacion,
                $nota->almacen,
                (float) $detalle->cantidad,
                0,
                $origen,
                'nota_venta',
                $nota->id,
                auth()->id(),
                now()->toDateTimeString()
            );
        }

        MovimientoCaja::where('documento_referencia_tipo', 'nota_venta')
            ->where('documento_referencia_id', $nota->id)
            ->delete();

        CuentaPorCobrar::where('nota_venta_id', $nota->id)->delete();
    }

    private function conRelaciones(NotaVenta $nota): NotaVenta
    {
        return $nota->load([
            'cliente', 'almacen', 'vendedor',
            'detalles.presentacion.producto.marca', 'pagos.metodoPago', 'comprobantes',
        ]);
    }
}
