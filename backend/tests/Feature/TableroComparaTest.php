<?php

namespace Tests\Feature;

use App\Models\Almacen;
use App\Models\NotaVenta;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** El Escritorio compara el periodo elegido con el anterior de la misma duración. */
class TableroComparaTest extends TestCase
{
    use RefreshDatabase;

    private User $usuario;

    private Almacen $almacen;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-11-20 10:00:00');
        $this->usuario = User::factory()->create();
        $this->actingAs($this->usuario, 'api');
        $this->almacen = Almacen::create(['nombre' => 'Principal', 'codigo' => 'ALM1', 'activo' => true]);
    }

    private function venta(string $fecha, float $total, string $estado = 'emitida'): void
    {
        static $numero = 0;
        $numero++;

        NotaVenta::create([
            'serie' => 'NV01', 'numero' => (string) $numero, 'almacen_id' => $this->almacen->id,
            'vendedor_id' => $this->usuario->id, 'fecha_emision' => $fecha, 'moneda' => 'PEN',
            'tipo_pago' => 'contado', 'subtotal' => $total, 'total' => $total, 'estado' => $estado,
        ]);
    }

    public function test_separa_el_periodo_elegido_del_anterior(): void
    {
        // Siete días: del 14 al 20. El anterior: del 7 al 13.
        $this->venta('2026-11-20', 100);
        $this->venta('2026-11-14', 50);
        $this->venta('2026-11-13', 30);
        $this->venta('2026-11-07', 10);
        $this->venta('2026-11-06', 999);
        $this->venta('2026-11-10', 500, 'anulada');

        $respuesta = $this->getJson('/api/dashboard?dias=7')->assertOk();

        $this->assertEquals(150, $respuesta->json('kpis.ventas_total'));
        $respuesta->assertJsonPath('anterior.desde', '2026-11-07')->assertJsonPath('anterior.hasta', '2026-11-13');
        $this->assertEquals(40, $respuesta->json('anterior.ventas_total'));
        $this->assertEquals(2, $respuesta->json('anterior.num_ventas'));
        $this->assertEquals(20, $respuesta->json('anterior.ticket_promedio'));
        $respuesta->assertJsonCount(2, 'anterior.ventas_por_dia');
    }
}
