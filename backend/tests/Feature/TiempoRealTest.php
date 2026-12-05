<?php

namespace Tests\Feature;

use App\Events\NegocioActualizado;
use App\Models\Almacen;
use App\Models\Cliente;
use App\Models\NotaVenta;
use App\Models\User;
use App\Support\TiempoReal;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

/** Las pantallas abiertas se enteran de lo que cambia. */
class TiempoRealTest extends TestCase
{
    use RefreshDatabase;

    public function test_los_cambios_de_una_peticion_salen_en_un_solo_aviso_con_sus_areas(): void
    {
        $usuario = User::factory()->create();
        $almacen = Almacen::create(['nombre' => 'Principal', 'codigo' => 'ALM1', 'activo' => true]);
        TiempoReal::enviar(true); // lo que dejó la preparación
        Event::fake([NegocioActualizado::class]);

        NotaVenta::create([
            'serie' => 'NV01', 'numero' => '1', 'almacen_id' => $almacen->id, 'vendedor_id' => $usuario->id,
            'fecha_emision' => today(), 'moneda' => 'PEN', 'tipo_pago' => 'contado', 'subtotal' => 10, 'total' => 10, 'estado' => 'emitida',
        ]);
        Cliente::create(['nombre' => 'Bodega', 'tipo_documento' => 'DNI', 'numero_documento' => '12345678', 'activo' => true]);
        Event::assertNotDispatched(NegocioActualizado::class);

        TiempoReal::enviar(true);

        Event::assertDispatchedTimes(NegocioActualizado::class, 1);
        Event::assertDispatched(NegocioActualizado::class, fn ($e) => $e->areas === ['ventas', 'clientes']);

        // Sin cambios no hay aviso.
        TiempoReal::enviar(true);
        Event::assertDispatchedTimes(NegocioActualizado::class, 1);
    }

    public function test_si_el_servidor_de_tiempo_real_no_esta_el_sistema_sigue(): void
    {
        Cliente::create(['nombre' => 'Bodega', 'tipo_documento' => 'DNI', 'numero_documento' => '12345678', 'activo' => true]);
        TiempoReal::enviar(true);

        $this->assertDatabaseCount('clientes', 1);
    }

    public function test_el_canal_del_negocio_solo_lo_abre_quien_inició_sesión(): void
    {
        $datos = ['socket_id' => '123.456', 'channel_name' => 'private-negocio'];

        $this->postJson('/api/broadcasting/auth', $datos)->assertUnauthorized();

        $this->actingAs(User::factory()->create(), 'api')
            ->postJson('/api/broadcasting/auth', $datos)
            ->assertOk()
            ->assertJsonStructure(['auth']);
    }
}
