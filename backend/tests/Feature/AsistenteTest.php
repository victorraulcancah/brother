<?php

namespace Tests\Feature;

use App\Models\Almacen;
use App\Models\Cliente;
use App\Models\CuentaPorCobrar;
use App\Models\NotaVenta;
use App\Models\User;
use App\Services\Asistente\Conversador;
use App\Services\Asistente\Herramientas;
use Illuminate\Foundation\Testing\RefreshDatabase;
use InvalidArgumentException;
use Tests\TestCase;

/** El asistente: lo que recibe el modelo y lo que puede consultar (el modelo se simula). */
class AsistenteTest extends TestCase
{
    use RefreshDatabase;

    private User $usuario;

    private object $modelo;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-05 10:00:00');
        $this->usuario = User::factory()->create(['name' => 'Rosa']);
        $this->actingAs($this->usuario, 'api');

        // Un "modelo" que consulta clientes y responde con lo que encontró.
        $this->modelo = new class implements Conversador
        {
            public array $recibido = [];

            public function conversar(array $sistema, array $mensajes, array $herramientas, callable $usar): array
            {
                $this->recibido = compact('sistema', 'mensajes', 'herramientas');
                $clientes = json_decode($usar('buscar_clientes', ['texto' => 'bodega']), true);

                return ['texto' => 'Encontré a '.($clientes[0]['nombre'] ?? 'nadie').'.', 'consultas' => ['buscar_clientes']];
            }
        };
        $this->app->instance(Conversador::class, $this->modelo);
    }

    private function venta(Cliente $cliente, string $fecha, float $total, string $pago = 'contado'): NotaVenta
    {
        static $n = 0;

        return NotaVenta::create([
            'serie' => 'NV01', 'numero' => (string) ++$n, 'cliente_id' => $cliente->id,
            'almacen_id' => Almacen::firstOrCreate(['codigo' => 'ALM1'], ['nombre' => 'Principal', 'activo' => true])->id,
            'vendedor_id' => $this->usuario->id, 'fecha_emision' => $fecha, 'moneda' => 'PEN',
            'tipo_pago' => $pago, 'subtotal' => $total, 'total' => $total, 'estado' => 'emitida',
        ]);
    }

    public function test_sin_clave_avisa_que_falta_configurarlo(): void
    {
        config(['asistente.clave' => null, 'asistente.activo' => false]);

        $this->getJson('/api/asistente')->assertOk()->assertJsonPath('disponible', false);
        $this->postJson('/api/asistente', ['mensajes' => [['rol' => 'usuario', 'texto' => 'Hola']]])
            ->assertStatus(503)
            ->assertJsonPath('message', fn ($m) => str_contains($m, 'ANTHROPIC_API_KEY'));
    }

    public function test_responde_sabiendo_la_pantalla_y_consultando_datos(): void
    {
        config(['asistente.clave' => 'clave-de-prueba']);
        Cliente::create(['nombre' => 'Bodega Sol', 'tipo_documento' => 'DNI', 'numero_documento' => '12345678', 'activo' => true]);

        $this->postJson('/api/asistente', [
            'mensajes' => [
                ['rol' => 'usuario', 'texto' => 'Hola'],
                ['rol' => 'asistente', 'texto' => '¿En qué te ayudo?'],
                ['rol' => 'usuario', 'texto' => '¿Quién es bodega sol?'],
            ],
            'pantalla' => 'Ventas › Clientes',
            'ruta' => '/clientes',
        ])->assertOk()->assertJsonPath('texto', 'Encontré a Bodega Sol.');

        $recibido = $this->modelo->recibido;
        $this->assertSame(['user', 'assistant', 'user'], array_column($recibido['mensajes'], 'role'));
        $this->assertSame(['type' => 'ephemeral'], $recibido['sistema'][0]['cacheControl']);
        $this->assertStringContainsString('Ventas › Clientes', $recibido['sistema'][1]['text']);
        $this->assertStringContainsString('Rosa', $recibido['sistema'][1]['text']);
        $this->assertCount(7, $recibido['herramientas']);

        $this->postJson('/api/asistente', ['mensajes' => [['rol' => 'asistente', 'texto' => 'Hola']]])->assertStatus(422);
    }

    public function test_las_herramientas_consultan_ventas_y_deudas(): void
    {
        $sol = Cliente::create(['nombre' => 'Bodega Sol', 'tipo_documento' => 'DNI', 'numero_documento' => '12345678', 'activo' => true]);
        $luna = Cliente::create(['nombre' => 'Minimarket Luna', 'tipo_documento' => 'RUC', 'numero_documento' => '20123456789', 'activo' => true]);
        $this->venta($sol, '2026-12-05', 100);
        $credito = $this->venta($luna, '2026-12-05', 250, 'credito');
        $this->venta($sol, '2026-12-01', 80);
        CuentaPorCobrar::create([
            'nota_venta_id' => $credito->id, 'cliente_id' => $luna->id, 'monto_total' => 250, 'monto_pagado' => 0,
            'saldo' => 250, 'fecha_vencimiento' => '2026-11-30', 'estado' => 'pendiente',
        ]);
        $h = app(Herramientas::class);

        $hoy = json_decode($h->usar('resumen_ventas', []), true);
        $this->assertEquals(350, $hoy['total']);
        $this->assertSame(2, $hoy['cantidad']);
        $this->assertEquals(250, $hoy['credito']);
        $this->assertSame('Minimarket Luna', $hoy['clientes_principales'][0]['cliente']);

        $semana = json_decode($h->usar('resumen_ventas', ['desde' => '2026-12-01', 'hasta' => '2026-12-05']), true);
        $this->assertEquals(430, $semana['total']);

        $deudas = json_decode($h->usar('cuentas_por_cobrar', ['solo_vencidas' => true]), true);
        $this->assertEquals(250, $deudas['total']);
        $this->assertSame(5, $deudas['primeras'][0]['dias_vencida']);

        $this->assertSame('Bodega Sol', json_decode($h->usar('buscar_clientes', ['texto' => '1234']), true)[0]['nombre']);
        $this->assertThrows(fn () => $h->usar('buscar_clientes', ['texto' => 'a']), InvalidArgumentException::class);
        $this->assertThrows(fn () => $h->usar('borrar_todo', []), InvalidArgumentException::class);
    }
}
