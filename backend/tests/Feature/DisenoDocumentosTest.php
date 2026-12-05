<?php

namespace Tests\Feature;

use App\Models\Almacen;
use App\Models\Empresa;
use App\Models\NotaVenta;
use App\Models\User;
use App\Pdf\DisenoDocumentos;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

/** Configuración › Diseño de documentos. */
class DisenoDocumentosTest extends TestCase
{
    use RefreshDatabase;

    private User $usuario;

    private array $diseno = [
        'estilo' => 'minimalista', 'fuente' => 'helvetica', 'color_texto' => '#111827', 'color_secundario' => '#4b5563',
        'color' => '#059669', 'mostrar_logo' => false, 'mostrar_contacto' => true, 'mostrar_codigo' => false,
        'filas_minimas' => 4, 'tamano_letra' => 11, 'ticket_ancho' => 58, 'mensaje_pie' => 'Vuelva pronto',
    ];

    protected function setUp(): void
    {
        parent::setUp();
        $this->usuario = User::factory()->create();
        $this->actingAs($this->usuario, 'api');
        Empresa::create(['ruc' => '20123456789', 'razon_social' => 'Prueba SAC', 'nombre_comercial' => 'Prueba', 'activa' => true]);
    }

    private function administrador(): void
    {
        Role::findOrCreate('admin', 'web');
        $this->usuario->assignRole('admin');
    }

    public function test_solo_un_administrador_lo_cambia(): void
    {
        $this->getJson('/api/documentos/diseno')->assertForbidden();
        $this->putJson('/api/documentos/diseno', $this->diseno)->assertForbidden();
    }

    public function test_se_guarda_y_lo_que_falta_toma_el_valor_de_siempre(): void
    {
        $this->administrador();

        $this->getJson('/api/documentos/diseno')->assertOk()->assertJsonPath('diseno.color', '#2563eb');
        $this->putJson('/api/documentos/diseno', ['color' => 'azul'] + $this->diseno)->assertStatus(422);

        $this->putJson('/api/documentos/diseno', $this->diseno + ['otra_cosa' => 'x'])
            ->assertOk()
            ->assertJsonPath('ticket_ancho', 58)
            ->assertJsonPath('color_oscuro', '#047b56')
            ->assertJsonPath('color_sobre', '#ffffff')
            ->assertJsonPath('fuente_css', 'Helvetica, Arial, sans-serif');
        $this->putJson('/api/documentos/diseno', ['fuente' => 'comic-sans'] + $this->diseno)->assertStatus(422);
        $this->putJson('/api/documentos/diseno', ['tamano_letra' => 20] + $this->diseno)->assertStatus(422);

        $this->assertEquals($this->diseno, Empresa::activa()->diseno_documentos);
        $this->assertSame('Vuelva pronto', app(DisenoDocumentos::class)->actual()['mensaje_pie']);
    }

    public function test_la_vista_previa_usa_un_documento_real_sin_guardar_el_diseno(): void
    {
        $this->administrador();

        $this->postJson('/api/documentos/diseno/vista-previa?documento=nota-venta', $this->diseno)->assertStatus(422);

        $almacen = Almacen::create(['nombre' => 'Principal', 'codigo' => 'ALM1', 'activo' => true]);
        NotaVenta::create([
            'serie' => 'NV01', 'numero' => '1', 'almacen_id' => $almacen->id, 'vendedor_id' => $this->usuario->id,
            'fecha_emision' => today(), 'moneda' => 'PEN', 'tipo_pago' => 'contado', 'subtotal' => 10, 'total' => 10, 'estado' => 'emitida',
        ]);

        foreach (['a4', 'ticket'] as $formato) {
            $pdf = $this->postJson("/api/documentos/diseno/vista-previa?documento=nota-venta&formato={$formato}", $this->diseno)->assertOk();
            $this->assertStringStartsWith('%PDF', $pdf->getContent());
        }

        $this->assertNull(Empresa::activa()->diseno_documentos);
    }
}
