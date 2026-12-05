<?php

namespace Tests\Feature;

use App\Models\Almacen;
use App\Models\Cliente;
use App\Models\Empresa;
use App\Models\GuiaRemision;
use App\Models\Marca;
use App\Models\Producto;
use App\Models\ProductoPresentacion;
use App\Models\UnidadMedida;
use App\Models\User;
use App\Pdf\PdfService;
use App\Services\Facturacion\Certificado;
use App\Services\Facturacion\ConfiguracionService;
use App\Services\Facturacion\RespuestaSunat;
use App\Services\Facturacion\SunatGateway;
use App\Services\Facturacion\SunatGreenter;
use App\Services\NotaVentaService;
use App\Services\StockService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

/** Guía de remisión electrónica: se firma de verdad; SUNAT se simula. */
class GuiaRemisionTest extends TestCase
{
    use RefreshDatabase;

    private static ?string $pem = null;

    private object $sunat;

    private User $usuario;

    private Almacen $almacen;

    private ProductoPresentacion $saco;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');

        $this->sunat = new class extends SunatGreenter
        {
            public array $guias = [];

            public ?RespuestaSunat $estado = null;

            public function enviarGuia(string $xml, string $nombre, array $credenciales, array $api): RespuestaSunat
            {
                $this->guias[] = compact('xml', 'nombre', 'credenciales', 'api');

                return RespuestaSunat::enProceso('TK-1');
            }

            public function consultarGuia(string $ticket, array $credenciales, array $api): RespuestaSunat
            {
                return $this->estado ?? RespuestaSunat::conCdr('0', 'La Guia ha sido aceptada', [], 'zip', 'https://e-factura.sunat.gob.pe/v1/contribuyente/gre/comprobantes/descargaqr?hashqr=abc');
            }
        };
        $this->app->instance(SunatGateway::class, $this->sunat);

        $this->usuario = User::factory()->create();
        $this->actingAs($this->usuario, 'api');

        $empresa = Empresa::create([
            'ruc' => '20123456789', 'razon_social' => 'Empresa de Prueba SAC', 'nombre_comercial' => 'Prueba',
            'direccion' => 'Av. Uno 123', 'departamento' => 'Lima', 'provincia' => 'Lima', 'distrito' => 'Lima', 'activa' => true,
        ]);
        app(ConfiguracionService::class)->actual()
            ->fill(['empresa_id' => $empresa->id, 'ubigeo' => '150101', 'certificado' => self::certificado(), 'certificado_vence' => now()->addYear()])
            ->save();

        $this->almacen = Almacen::create(['nombre' => 'Principal', 'codigo' => 'ALM1', 'direccion' => 'Av. Molino 45', 'activo' => true]);
        $kg = UnidadMedida::create(['nombre' => 'Kilogramo', 'abreviatura' => 'kg', 'factor_base' => 1]);
        $producto = Producto::create([
            'codigo' => 'P1', 'nombre' => 'Arroz extra', 'precio_base' => 4, 'activo' => true, 'afectacion_igv' => 'exonerado',
            'marca_id' => Marca::create(['nombre' => 'Marca'])->id, 'unidad_medida_id' => $kg->id, 'unidad_base_id' => $kg->id,
        ]);
        $this->saco = ProductoPresentacion::create([
            'producto_id' => $producto->id, 'nombre' => 'Saco 50 kg', 'precio_venta' => 180, 'factor_conversion' => 50, 'activo' => true,
        ]);
        app(StockService::class)->entrada($this->saco, $this->almacen, 20, 150, 'compra');
    }

    private function venta()
    {
        $cliente = Cliente::create([
            'nombre' => 'Bodega SAC', 'tipo_documento' => 'RUC', 'numero_documento' => '20987654321', 'direccion' => 'Jr. Dos 45', 'activo' => true,
        ]);
        $hoy = today()->toDateString();

        return app(NotaVentaService::class)->crear([
            'cliente_id' => $cliente->id, 'almacen_id' => $this->almacen->id, 'vendedor_id' => $this->usuario->id,
            'fecha_emision' => $hoy, 'moneda' => 'PEN', 'tipo_pago' => 'contado', 'subtotal' => 360, 'total' => 360,
            'detalles' => [['producto_presentacion_id' => $this->saco->id, 'cantidad' => 2, 'precio_unitario' => 180, 'subtotal' => 360]],
            'pagos' => [['forma_pago' => 'efectivo', 'monto' => 360, 'fecha' => $hoy]],
        ]);
    }

    /** El borrador de una venta, completado como lo haría la persona. */
    private function datos(array $cambios = []): array
    {
        $borrador = $this->getJson('/api/guias-remision/borrador?venta='.$this->venta()->id)->assertOk()->json('borrador');

        return $cambios + [
            'llegada_ubigeo' => '150122',
            'vehiculo_placa' => 'ABC-123',
            'conductor_tipo_doc' => '1', 'conductor_num_doc' => '45678912', 'conductor_nombres' => 'Juan',
            'conductor_apellidos' => 'Pérez Ramos', 'conductor_licencia' => 'Q45678912',
        ] + $borrador;
    }

    public function test_el_borrador_de_una_venta_trae_destinatario_productos_y_peso(): void
    {
        $datos = $this->datos();

        $this->assertSame('01', $datos['motivo_codigo']);
        $this->assertSame('6', $datos['destinatario_tipo_doc']);
        $this->assertSame('02', $datos['modalidad']);
        $this->assertSame('6', $datos['destinatario_tipo_doc']);
        $this->assertSame('20987654321', $datos['destinatario_num_doc']);
        $this->assertSame('150101', $datos['partida_ubigeo']);
        $this->assertSame('Av. Molino 45', $datos['partida_direccion']);
        $this->assertSame('Jr. Dos 45', $datos['llegada_direccion']);
        $this->assertEquals(100, $datos['peso_bruto']);
        $this->assertSame('Arroz extra - Saco 50 kg', $datos['items'][0]['descripcion']);
    }

    public function test_se_guarda_firmada_y_se_corrige_antes_de_enviar(): void
    {
        $guia = $this->postJson('/api/guias-remision', $this->datos())
            ->assertCreated()
            ->assertJsonPath('documento', 'T001-1')
            ->assertJsonPath('estado', 'pendiente')
            ->assertJsonPath('vehiculo_placa', 'ABC123')
            ->json();

        $xml = Storage::disk('local')->get(GuiaRemision::find($guia['id'])->xml_path);
        $this->assertStringContainsString('DespatchAdvice', $xml);
        $this->assertStringContainsString('ABC123', $xml);
        $this->assertStringContainsString('150122', $xml);
        $this->assertStringContainsString('SignatureValue', $xml);

        $this->putJson("/api/guias-remision/{$guia['id']}", $this->datos(['peso_bruto' => 105]))
            ->assertOk()
            ->assertJsonPath('documento', 'T001-1')
            ->assertJsonPath('peso_bruto', '105.000');
    }

    public function test_se_niega_lo_que_sunat_rechazaria_y_la_vista_previa_lo_avisa(): void
    {
        $this->postJson('/api/guias-remision', $this->datos(['vehiculo_placa' => '']))
            ->assertStatus(422)
            ->assertJsonPath('message', 'En transporte privado va la placa del vehículo (6 a 8 letras y números).');
        $this->postJson('/api/guias-remision', $this->datos(['llegada_ubigeo' => '999999']))->assertStatus(422);
        $this->postJson('/api/guias-remision', $this->datos(['modalidad' => '01']))->assertStatus(422);

        $previa = $this->postJson('/api/guias-remision/vista-previa', $this->datos(['conductor_licencia' => '']))->assertOk();
        $this->assertStringStartsWith('%PDF', $previa->getContent());
        $this->assertStringContainsString('conductor', rawurldecode($previa->headers->get('X-Aviso')));
        $this->assertDatabaseCount('guias_remision', 0);

        // A medias también se dibuja, y dice en español qué falta.
        $incompleta = $this->postJson('/api/guias-remision/vista-previa', ['peso_bruto' => 0, 'items' => []])->assertOk();
        $this->assertStringStartsWith('%PDF', $incompleta->getContent());
        $this->assertSame('Falta la fecha de emisión.', rawurldecode($incompleta->headers->get('X-Aviso')));
    }

    public function test_en_modo_pruebas_no_se_envia_y_en_produccion_va_con_ticket(): void
    {
        $guia = GuiaRemision::find($this->postJson('/api/guias-remision', $this->datos())->json('id'));

        $this->postJson("/api/guias-remision/{$guia->id}/enviar")
            ->assertStatus(422)
            ->assertJsonPath('message', fn ($m) => str_contains($m, 'no tiene ambiente de pruebas'));

        $config = app(ConfiguracionService::class)->actual();
        $config->fill(['entorno' => 'produccion', 'usuario_sol' => 'USUARIO', 'clave_sol' => 'clave'])->save();
        $guia->update(['entorno' => 'produccion']);

        $this->postJson("/api/guias-remision/{$guia->id}/enviar")
            ->assertStatus(422)
            ->assertJsonPath('message', fn ($m) => str_contains($m, 'Client ID'));

        $config->fill(['gre_client_id' => 'id-cliente', 'gre_client_secret' => 'secreto'])->save();

        $this->postJson("/api/guias-remision/{$guia->id}/enviar")
            ->assertOk()
            ->assertJsonPath('estado', 'aceptado')
            ->assertJsonPath('ticket', 'TK-1');

        $this->assertSame(['client_id' => 'id-cliente', 'client_secret' => 'secreto'], $this->sunat->guias[0]['api']);
        $this->assertSame('USUARIO', $this->sunat->guias[0]['credenciales']['usuario']);
        $this->assertStringStartsWith('https://e-factura.sunat.gob.pe', $guia->fresh()->qr_url);
        $this->putJson("/api/guias-remision/{$guia->id}", $this->datos())->assertStatus(422);

        $pdf = app(PdfService::class);
        $this->assertStringStartsWith('%PDF', $pdf->generar($pdf->documento('guia-remision'), $guia->id, 'a4')->output());
    }

    public function test_si_sunat_no_responde_la_guia_sigue_en_proceso(): void
    {
        $guia = GuiaRemision::find($this->postJson('/api/guias-remision', $this->datos())->json('id'));
        app(ConfiguracionService::class)->actual()
            ->fill(['entorno' => 'produccion', 'usuario_sol' => 'U', 'clave_sol' => 'c', 'gre_client_id' => 'i', 'gre_client_secret' => 's'])->save();
        $guia->update(['entorno' => 'produccion']);
        $this->sunat->estado = RespuestaSunat::fallo(null, 'Sin conexión');

        $this->postJson("/api/guias-remision/{$guia->id}/enviar")->assertOk()->assertJsonPath('estado', 'en_proceso');
        $this->postJson("/api/guias-remision/{$guia->id}/enviar")->assertStatus(422);

        $this->sunat->estado = null;
        $this->postJson("/api/guias-remision/{$guia->id}/consultar")->assertOk()->assertJsonPath('estado', 'aceptado');
    }

    public function test_las_credenciales_de_la_api_no_salen_y_se_avisa_si_faltan(): void
    {
        Role::findOrCreate('admin', 'web');
        $this->usuario->assignRole('admin');

        $respuesta = $this->postJson('/api/facturacion/configuracion', [
            'entorno' => 'beta', 'ubigeo' => '150101', 'gre_client_id' => 'id-cliente', 'gre_client_secret' => 'secreto-gre',
        ])->assertOk();

        $respuesta->assertJsonPath('gre_client_id', 'id-cliente')->assertJsonPath('tiene_gre_secret', true);
        $this->assertStringNotContainsString('secreto-gre', $respuesta->getContent());
        $this->assertSame(['el usuario y la clave SOL'], $respuesta->json('pendientes_guias'));
    }

    /** Certificado autofirmado, creado al vuelo. */
    private static function certificado(): string
    {
        if (self::$pem) {
            return self::$pem;
        }

        $config = ['private_key_bits' => 2048, 'digest_alg' => 'sha256'];
        $cnf = dirname(PHP_BINARY).'/extras/ssl/openssl.cnf';
        if (is_file($cnf)) {
            $config['config'] = $cnf;
        }

        $clave = openssl_pkey_new($config);
        $solicitud = openssl_csr_new(['commonName' => 'PRUEBA', 'organizationalUnitName' => '20123456789'], $clave, $config);
        openssl_x509_export(openssl_csr_sign($solicitud, null, $clave, 30, $config), $certificado);
        openssl_pkey_export($clave, $privada, null, $config);

        return self::$pem = app(Certificado::class)->leer($privada.$certificado)['pem'];
    }
}
