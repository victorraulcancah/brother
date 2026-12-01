<?php

namespace Tests\Feature;

use App\Models\Almacen;
use App\Models\Empresa;
use App\Models\NotaVenta;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

/** Cada módulo tiene su tablero. */
class TableroModulosTest extends TestCase
{
    use RefreshDatabase;

    private const ABIERTOS = ['ventas', 'catalogo', 'compras', 'inventario', 'tesoreria', 'reportes'];

    private User $usuario;

    protected function setUp(): void
    {
        parent::setUp();
        $this->usuario = User::factory()->create();
        $this->actingAs($this->usuario, 'api');
    }

    public function test_todos_responden_aun_sin_datos(): void
    {
        foreach (self::ABIERTOS as $modulo) {
            $datos = $this->getJson("/api/tableros/{$modulo}")->assertOk()->json();

            $this->assertCount(4, $datos['indicadores'], $modulo);
            $this->assertNotEmpty($datos['graficos'], $modulo);
            $this->assertSame(30, $datos['rango']['dias']);
        }
    }

    public function test_el_de_ventas_suma_el_periodo_y_compara(): void
    {
        $this->travelTo('2026-11-20 10:00:00');
        $almacen = Almacen::create(['nombre' => 'Principal', 'codigo' => 'ALM1', 'activo' => true]);

        foreach ([['2026-11-19', 100], ['2026-11-20', 50], ['2026-11-10', 40]] as $i => [$fecha, $total]) {
            NotaVenta::create([
                'serie' => 'NV01', 'numero' => (string) ($i + 1), 'almacen_id' => $almacen->id, 'vendedor_id' => $this->usuario->id,
                'fecha_emision' => $fecha, 'moneda' => 'PEN', 'tipo_pago' => 'contado', 'subtotal' => $total, 'total' => $total, 'estado' => 'emitida',
            ]);
        }

        $datos = $this->getJson('/api/tableros/ventas?dias=7')->assertOk()->json();

        $this->assertEquals(150, $datos['indicadores'][0]['valor']);
        $this->assertEquals(40, $datos['indicadores'][0]['anterior']);
        $this->assertSame(['2026-11-19', '2026-11-20'], array_column($datos['graficos'][0]['filas'], 'fecha'));
    }

    public function test_el_de_gestion_es_solo_para_administradores(): void
    {
        $this->getJson('/api/tableros/gestion')->assertForbidden();

        Role::findOrCreate('admin', 'web');
        $this->usuario->assignRole('admin');
        Empresa::create(['ruc' => '20123456789', 'razon_social' => 'Prueba SAC', 'nombre_comercial' => 'Prueba', 'activa' => true]);

        $datos = $this->getJson('/api/tableros/gestion')->assertOk()->json();

        $this->assertSame('Facturación electrónica', $datos['graficos'][2]['titulo']);
        $this->assertSame('Incompleto', $datos['graficos'][2]['filas'][0]['nota']);
    }
}
