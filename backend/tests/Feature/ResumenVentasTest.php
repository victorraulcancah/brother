<?php

namespace Tests\Feature;

use App\Models\Almacen;
use App\Models\NotaVenta;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Las tarjetas de Notas de venta cuentan todas las ventas, no solo las que trae la tabla. */
class ResumenVentasTest extends TestCase
{
    use RefreshDatabase;

    private User $vendedor;

    private Almacen $almacen;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-11-20 10:00:00');
        $this->vendedor = User::factory()->create();
        $this->actingAs($this->vendedor, 'api');
        $this->almacen = Almacen::create(['nombre' => 'Principal', 'codigo' => 'ALM1', 'activo' => true]);
    }

    private function venta(string $fecha, float $total, string $tipoPago = 'contado', string $estado = 'emitida'): void
    {
        static $numero = 0;
        $numero++;

        NotaVenta::create([
            'serie' => 'NV01', 'numero' => (string) $numero, 'almacen_id' => $this->almacen->id,
            'vendedor_id' => $this->vendedor->id, 'fecha_emision' => $fecha, 'moneda' => 'PEN',
            'tipo_pago' => $tipoPago, 'subtotal' => $total, 'total' => $total, 'estado' => $estado,
        ]);
    }

    public function test_el_resumen_suma_todas_las_ventas_y_deja_fuera_las_anuladas(): void
    {
        foreach (range(1, 20) as $i) {
            $this->venta('2026-11-20', 10);
        }
        $this->venta('2026-11-02', 100, 'credito');
        $this->venta('2026-11-20', 500, 'contado', 'anulada');
        $this->venta('2026-10-31', 900, 'credito');

        $respuesta = $this->getJson('/api/notas-venta')->assertOk();

        $respuesta->assertJsonCount(15, 'data');
        $this->assertEquals(200, $respuesta->json('resumen.vendido_hoy'));
        $this->assertEquals(300, $respuesta->json('resumen.vendido_mes'));
        $this->assertEquals(100, $respuesta->json('resumen.credito_mes'));
        $this->assertEquals(1, $respuesta->json('resumen.anuladas'));
    }

    public function test_el_listado_puede_pedir_mas_filas_hasta_un_tope(): void
    {
        foreach (range(1, 20) as $i) {
            $this->venta('2026-11-20', 10);
        }

        $this->getJson('/api/notas-venta?per_page=200')->assertOk()->assertJsonCount(20, 'data');
        $this->getJson('/api/notas-venta?per_page=100000')->assertOk()->assertJsonPath('meta.per_page', 200);
    }
}
