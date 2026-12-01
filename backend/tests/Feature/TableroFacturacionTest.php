<?php

namespace Tests\Feature;

use App\Models\Almacen;
use App\Models\Cliente;
use App\Models\Comprobante;
use App\Models\CuentaPorCobrar;
use App\Models\Empresa;
use App\Models\NotaVenta;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Las cifras de facturación electrónica y de deudas de los tableros. */
class TableroFacturacionTest extends TestCase
{
    use RefreshDatabase;

    private NotaVenta $venta;

    private int $numero = 0;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-11-20 10:00:00');
        $usuario = User::factory()->create();
        $this->actingAs($usuario, 'api');
        Empresa::create(['ruc' => '20123456789', 'razon_social' => 'Prueba SAC', 'nombre_comercial' => 'Prueba', 'activa' => true]);

        $almacen = Almacen::create(['nombre' => 'Principal', 'codigo' => 'ALM1', 'activo' => true]);
        $cliente = Cliente::create(['nombre' => 'Bodega Sol', 'tipo_documento' => 'DNI', 'numero_documento' => '12345678', 'activo' => true]);

        foreach (['A', 'B'] as $i => $serie) {
            $venta = NotaVenta::create([
                'serie' => 'NV01', 'numero' => (string) ($i + 1), 'almacen_id' => $almacen->id, 'cliente_id' => $cliente->id,
                'vendedor_id' => $usuario->id, 'fecha_emision' => '2026-11-18', 'moneda' => 'PEN',
                'tipo_pago' => 'contado', 'subtotal' => 118, 'total' => 118, 'estado' => 'emitida',
            ]);
            $this->venta ??= $venta;
        }
    }

    private function comprobante(string $tipo, float $total, string $estado = 'aceptado', array $mas = []): Comprobante
    {
        $this->numero++;

        return Comprobante::create($mas + [
            'tipo' => $tipo, 'serie' => $tipo === '01' ? 'F001' : 'B001', 'numero' => $this->numero,
            'entorno' => 'beta', 'fecha_emision' => '2026-11-18', 'cliente_tipo_doc' => '1',
            'cliente_num_doc' => '12345678', 'cliente_nombre' => 'Bodega Sol',
            'op_gravadas' => round($total / 1.18, 2), 'igv' => round($total - $total / 1.18, 2),
            'total' => $total, 'estado' => $estado,
        ]);
    }

    public function test_suma_lo_vigente_resta_las_notas_de_credito_y_separa_entornos(): void
    {
        $this->comprobante('01', 236);
        $this->comprobante('03', 118, 'pendiente', ['nota_venta_id' => $this->venta->id]);
        $this->comprobante('07', 59);
        $this->comprobante('03', 500, 'rechazado');
        $this->comprobante('03', 900, 'aceptado', ['entorno' => 'produccion']);

        $f = $this->getJson('/api/tableros/ventas?dias=7')->assertOk()->json('facturacion');

        $this->assertSame('beta', $f['entorno']);
        $this->assertEquals(295, $f['facturado']);
        $this->assertEquals(45, $f['igv']);
        $this->assertSame(['aceptados' => 2, 'por_enviar' => 1, 'rechazados' => 1], $f['estados']);
        $this->assertSame(['01', '03', '07', '08'], array_column($f['tipos'], 'tipo'));
        $this->assertSame([1, 1, 1, 0], array_column($f['tipos'], 'cantidad'));
        $this->assertEquals(236, $f['por_dia'][0]['facturas']);
        $this->assertEquals(118, $f['por_dia'][0]['boletas']);
        $this->assertSame(1, $f['sin_resolver']['por_enviar']);
        $this->assertCount(2, $f['sin_resolver']['lista']);
        $this->assertSame(['total' => 2, 'con_comprobante' => 1], $f['ventas']);
    }

    public function test_reparte_las_deudas_por_antiguedad_y_nombra_a_los_mejores_clientes(): void
    {
        foreach ([['2026-12-01', 10], ['2026-11-01', 20], ['2026-10-01', 30], ['2026-08-01', 40]] as [$vence, $saldo]) {
            CuentaPorCobrar::create([
                'nota_venta_id' => $this->venta->id, 'cliente_id' => $this->venta->cliente_id,
                'monto_total' => $saldo, 'monto_pagado' => 0, 'saldo' => $saldo,
                'fecha_vencimiento' => $vence, 'estado' => 'pendiente',
            ]);
        }

        $tesoreria = $this->getJson('/api/tableros/tesoreria?dias=7')->assertOk()->json('graficos');
        $ventas = $this->getJson('/api/tableros/ventas?dias=7')->assertOk()->json('graficos');

        $this->assertEquals([10, 20, 30, 40], array_column($tesoreria[2]['tramos'], 'por_cobrar'));
        $this->assertSame('Bodega Sol', $ventas[3]['filas'][0]['nombre']);
        $this->assertEquals(236, $ventas[3]['filas'][0]['valor']);
        $this->assertSame(3, $ventas[2]['celdas'][0]['dia']);
        $this->assertSame(10, $ventas[2]['celdas'][0]['hora']);
    }
}
