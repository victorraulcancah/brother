<?php

namespace App\Support;

use App\Events\NegocioActualizado;
use App\Models;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Avisa a las pantallas abiertas que algo cambió. Los cambios de una misma
 * petición se juntan en un solo aviso y salen al terminarla, ya guardados.
 * Si el servidor de tiempo real no está, el sistema sigue igual: solo se
 * pierde la actualización automática.
 */
final class TiempoReal
{
    /** Qué modelos tocan cada área de la web. */
    private const AREAS = [
        'ventas' => [Models\NotaVenta::class, Models\NotaVentaDetalle::class, Models\NotaVentaPago::class],
        'pedidos' => [Models\Pedido::class, Models\PedidoDetalle::class],
        'comprobantes' => [Models\Comprobante::class, Models\Baja::class, Models\GuiaRemision::class],
        'compras' => [Models\Compra::class, Models\CompraDetalle::class, Models\CompraPago::class, Models\OrdenCompra::class, Models\RecepcionCompra::class],
        'caja' => [Models\MovimientoCaja::class, Models\AperturaCaja::class, Models\CierreCaja::class],
        'cuentas' => [Models\CuentaPorCobrar::class, Models\CuentaPorCobrarPago::class, Models\CuentaPorPagar::class, Models\CuentaPorPagarPago::class],
        'stock' => [Models\ProductoAlmacenStock::class, Models\MovimientoInventario::class, Models\Transferencia::class, Models\Prestamo::class, Models\AjusteInventario::class],
        'catalogo' => [Models\Producto::class, Models\ProductoPresentacion::class, Models\Categoria::class, Models\Marca::class],
        'clientes' => [Models\Cliente::class, Models\Proveedor::class],
        'usuarios' => [Models\User::class],
    ];

    /** @var array<string, true> */
    private static array $pendientes = [];

    private static bool $programado = false;

    /** Empieza a vigilar los modelos: cada cambio marca su área. */
    public static function vigilar(): void
    {
        foreach (self::AREAS as $area => $modelos) {
            foreach ($modelos as $modelo) {
                $modelo::saved(fn () => self::avisar($area));
                $modelo::deleted(fn () => self::avisar($area));
            }
        }
    }

    public static function avisar(string $area): void
    {
        self::$pendientes[$area] = true;

        if (! self::$programado) {
            self::$programado = true;
            app()->terminating(fn () => self::enviar());
        }
    }

    /** Manda el aviso con lo acumulado. Fuera de una petición web no hace nada, salvo que se fuerce. */
    public static function enviar(bool $forzar = false): void
    {
        $areas = array_keys(self::$pendientes);
        self::$pendientes = [];
        self::$programado = false;

        if ($areas === [] || (app()->runningInConsole() && ! $forzar)) {
            return;
        }

        try {
            broadcast(new NegocioActualizado($areas));
        } catch (Throwable $e) {
            Log::warning('No se pudo avisar en tiempo real', ['error' => $e->getMessage()]);
        }
    }
}
