<?php

namespace Tests\Feature;

use App\Models\Almacen;
use App\Models\Cliente;
use App\Models\Comprobante;
use App\Models\Empresa;
use App\Models\Marca;
use App\Models\Producto;
use App\Models\ProductoAlmacenStock;
use App\Models\ProductoPresentacion;
use App\Models\UnidadMedida;
use App\Models\User;
use App\Pdf\PdfService;
use App\Services\Facturacion\Certificado;
use App\Services\Facturacion\ComprobanteService;
use App\Services\Facturacion\ConfiguracionService;
use App\Services\Facturacion\RespuestaSunat;
use App\Services\Facturacion\SunatGateway;
use App\Services\Facturacion\SunatGreenter;
use App\Services\NotaVentaService;
use App\Services\StockService;
use DOMDocument;
use DOMXPath;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use InvalidArgumentException;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

/** Firma XML de verdad; lo único que se simula es la respuesta de SUNAT. */
class FacturacionElectronicaTest extends TestCase
{
    use RefreshDatabase;

    private static ?string $pem = null;

    private Almacen $almacen;

    private ProductoPresentacion $arroz;

    private ProductoPresentacion $leche;

    private User $vendedor;

    private Cliente $bodega;

    private object $sunat;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');

        $this->sunat = new class extends SunatGreenter
        {
            public ?RespuestaSunat $respuesta = null;

            public array $enviados = [];

            public function enviar(string $xml, array $credenciales, string $entorno): RespuestaSunat
            {
                $this->enviados[] = compact('xml', 'credenciales', 'entorno');

                return $this->respuesta ?? RespuestaSunat::conCdr('0', 'Aceptado', [], 'zip');
            }

            public array $resumenes = [];

            public ?RespuestaSunat $ticket = null;

            public function enviarResumen(string $xml, array $credenciales, string $entorno): RespuestaSunat
            {
                $this->resumenes[] = $xml;

                return RespuestaSunat::enProceso('T-'.count($this->resumenes));
            }

            public function consultarTicket(string $ticket, array $credenciales, string $entorno): RespuestaSunat
            {
                return $this->ticket ?? RespuestaSunat::conCdr('0', 'Aceptada', [], 'zip');
            }
        };
        $this->app->instance(SunatGateway::class, $this->sunat);

        $this->vendedor = User::factory()->create();
        $this->actingAs($this->vendedor, 'api');

        $empresa = Empresa::create([
            'ruc' => '20123456789', 'razon_social' => 'Empresa de Prueba SAC', 'nombre_comercial' => 'Prueba',
            'direccion' => 'Av. Uno 123', 'departamento' => 'Lima', 'provincia' => 'Lima', 'distrito' => 'Lima', 'activa' => true,
        ]);
        $config = app(ConfiguracionService::class)->actual();
        $config->fill(['empresa_id' => $empresa->id, 'ubigeo' => '150101', 'certificado' => self::certificado(), 'certificado_vence' => now()->addYear()])->save();

        $this->almacen = Almacen::create(['nombre' => 'Principal', 'codigo' => 'ALM1', 'activo' => true]);
        $kg = UnidadMedida::create(['nombre' => 'Kilogramo', 'abreviatura' => 'kg', 'factor_base' => 1]);
        $marca = Marca::create(['nombre' => 'Marca']);
        $this->arroz = $this->producto('P1', 'Arroz', 'exonerado', $kg, $marca);
        $this->leche = $this->producto('P2', 'Leche', 'gravado', $kg, $marca);

        $this->bodega = Cliente::create([
            'nombre' => 'Bodega SAC', 'tipo_documento' => 'RUC', 'numero_documento' => '20987654321', 'direccion' => 'Jr. Dos 45', 'activo' => true,
        ]);
    }

    public function test_la_boleta_nace_con_la_venta_con_sus_totales_y_firmada(): void
    {
        $venta = $this->vender(['comprobante' => 'boleta']);
        $boleta = $venta->comprobantes->sole();

        $this->assertSame('B001-1', $boleta->documento);
        $this->assertSame('pendiente', $boleta->estado);
        // 2 kg de arroz exonerado a 4 y 1 kg de leche gravada a 11.80 (ya con IGV).
        $this->assertSame('8.00', $boleta->op_exoneradas);
        $this->assertSame('10.00', $boleta->op_gravadas);
        $this->assertSame('1.80', $boleta->igv);
        $this->assertSame('19.80', $boleta->total);
        $this->assertSame('00000000', $boleta->cliente_num_doc);
        $this->assertNotEmpty($boleta->hash);
        $this->assertSame([], $this->sunat->enviados, 'El envío es manual.');

        $xml = $this->xml($boleta);
        $this->assertSame('19.80', $xml->evaluate('string(//cac:LegalMonetaryTotal/cbc:PayableAmount)'));
        $this->assertSame('B001-1', $xml->evaluate('string(/*/cbc:ID)'));
        $this->assertSame('KGM', $xml->evaluate('string((//cbc:InvoicedQuantity)[1]/@unitCode)'));
        $this->assertSame(1, $xml->query('//ds:SignatureValue')->length);
    }

    public function test_si_la_factura_no_se_puede_emitir_no_queda_ni_la_venta(): void
    {
        try {
            $this->vender(['comprobante' => 'factura']);
            $this->fail('La factura sin RUC debía rechazarse.');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('RUC', $e->getMessage());
        }

        $this->assertDatabaseCount('notas_venta', 0);
        $this->assertDatabaseCount('comprobantes', 0);
        $this->assertSame(100.0, $this->stock($this->arroz));
    }

    public function test_la_factura_al_credito_lleva_cuota_y_exige_vencimiento(): void
    {
        $datos = ['comprobante' => 'factura', 'cliente_id' => $this->bodega->id, 'tipo_pago' => 'credito'];

        $this->assertThrows(fn () => $this->vender($datos), InvalidArgumentException::class);

        $factura = $this->vender($datos + ['fecha_vencimiento' => now()->addDays(15)->toDateString()])->comprobantes->sole();

        $this->assertSame('F001-1', $factura->documento);
        $this->assertSame('Cuota001', $this->xml($factura)->evaluate('string(//cac:PaymentTerms[cbc:PaymentMeansID="Cuota001"]/cbc:PaymentMeansID)'));
    }

    public function test_enviar_guarda_la_respuesta_y_no_se_envia_dos_veces(): void
    {
        $boleta = $this->vender(['comprobante' => 'boleta'])->comprobantes->sole();

        $enviada = app(ComprobanteService::class)->enviar($boleta);

        $this->assertSame('aceptado', $enviada->estado);
        $this->assertSame('MODDATOS', $this->sunat->enviados[0]['credenciales']['usuario']);
        $this->assertSame('beta', $this->sunat->enviados[0]['entorno']);
        Storage::disk('local')->assertExists($enviada->cdr_path);
        $this->assertThrows(fn () => app(ComprobanteService::class)->enviar($enviada), InvalidArgumentException::class);
    }

    public function test_un_fallo_de_conexion_se_puede_reintentar_y_un_rechazo_libera_la_venta(): void
    {
        $venta = $this->vender(['comprobante' => 'boleta']);
        $servicio = app(ComprobanteService::class);

        $this->sunat->respuesta = RespuestaSunat::fallo(null, 'Sin conexión');
        $this->assertSame('error', $servicio->enviar($venta->comprobantes->sole())->estado);

        $this->sunat->respuesta = RespuestaSunat::fallo('2335', 'Documento rechazado');
        $this->assertSame('rechazado', $servicio->enviar($venta->comprobantes->sole())->estado);

        $nueva = $servicio->emitirDesdeVenta($venta, '03');
        $this->assertSame('B001-2', $nueva->documento);
    }

    public function test_con_comprobante_la_venta_no_se_anula_a_mano(): void
    {
        $venta = $this->vender(['comprobante' => 'boleta']);

        $this->assertThrows(fn () => app(NotaVentaService::class)->anular($venta, 'error'), InvalidArgumentException::class);
        $this->assertSame('emitida', $venta->fresh()->estado);
    }

    public function test_la_nota_de_credito_total_aceptada_anula_la_venta_y_devuelve_el_stock(): void
    {
        $venta = $this->vender(['comprobante' => 'factura', 'cliente_id' => $this->bodega->id]);
        $servicio = app(ComprobanteService::class);
        $factura = $venta->comprobantes->sole();

        // Hasta que SUNAT no la acepte, no admite notas.
        $this->assertThrows(fn () => $servicio->emitirNota($factura, '07', '01', null), InvalidArgumentException::class);

        $nota = $servicio->emitirNota($servicio->enviar($factura), '07', '01', 'Pedido anulado');

        $this->assertSame('FC01-1', $nota->documento);
        $this->assertSame($factura->total, $nota->total);
        $this->assertSame('emitida', $venta->fresh()->estado);
        $this->assertSame('F001-1', $this->xml($nota)->evaluate('string(//cac:BillingReference//cbc:ID)'));
        $this->assertThrows(fn () => $servicio->emitirNota($factura, '07', '01', null), InvalidArgumentException::class);

        $servicio->enviar($nota);

        $this->assertSame('anulada', $venta->fresh()->estado);
        $this->assertSame(100.0, $this->stock($this->arroz));
    }

    public function test_la_nota_de_credito_parcial_no_supera_lo_vendido_ni_mueve_stock(): void
    {
        $servicio = app(ComprobanteService::class);
        $venta = $this->vender(['comprobante' => 'boleta']);
        $boleta = $servicio->enviar($venta->comprobantes->sole());
        $linea = $boleta->detalles->firstWhere('codigo', 'P1');

        $this->assertThrows(fn () => $servicio->emitirNota($boleta, '07', '07', null, [
            ['detalle_id' => $linea->id, 'cantidad' => 3, 'precio_unitario' => 4],
        ]), InvalidArgumentException::class);

        $nota = $servicio->emitirNota($boleta, '07', '07', null, [['detalle_id' => $linea->id, 'cantidad' => 1, 'precio_unitario' => 4]]);
        $servicio->enviar($nota);

        $this->assertSame('BC01-1', $nota->documento);
        $this->assertSame('4.00', $nota->total);
        $this->assertSame('emitida', $venta->fresh()->estado);
        $this->assertSame(98.0, $this->stock($this->arroz));
    }

    public function test_la_nota_de_debito_agrega_un_concepto(): void
    {
        $servicio = app(ComprobanteService::class);
        $boleta = $servicio->enviar($this->vender(['comprobante' => 'boleta'])->comprobantes->sole());

        $nota = $servicio->emitirNota($boleta, '08', '01', null, [['descripcion' => 'Interés por mora', 'monto' => 5.9]]);

        $this->assertSame('BD01-1', $nota->documento);
        $this->assertSame('0.90', $nota->igv);
        $this->assertSame('5.90', $this->xml($nota)->evaluate('string(//cac:RequestedMonetaryTotal/cbc:PayableAmount)'));
    }

    public function test_editar_la_venta_antes_de_enviar_regenera_el_xml_con_el_mismo_numero(): void
    {
        $venta = $this->vender(['comprobante' => 'boleta']);
        $antes = $venta->comprobantes->sole();

        // 5 kg de arroz en vez de 2.
        $this->putJson("/api/notas-venta/{$venta->id}", $this->datosVenta([
            'cliente_id' => $this->bodega->id, 'subtotal' => 31.8, 'total' => 31.8,
            'detalles' => [
                ['producto_presentacion_id' => $this->arroz->id, 'cantidad' => 5, 'precio_unitario' => 4, 'subtotal' => 20],
                ['producto_presentacion_id' => $this->leche->id, 'cantidad' => 1, 'precio_unitario' => 11.8, 'subtotal' => 11.8],
            ],
            'pagos' => [['forma_pago' => 'efectivo', 'monto' => 31.8, 'fecha' => now()->toDateString()]],
        ]))->assertOk();

        $boleta = Comprobante::sole();
        $this->assertSame('B001-1', $boleta->documento);
        $this->assertSame('pendiente', $boleta->estado);
        $this->assertSame('31.80', $boleta->total);
        $this->assertSame('20987654321', $boleta->cliente_num_doc);
        $this->assertCount(2, $boleta->detalles);
        $this->assertNotSame($antes->hash, $boleta->hash);
        $this->assertSame('31.80', $this->xml($boleta)->evaluate('string(//cac:LegalMonetaryTotal/cbc:PayableAmount)'));
        $this->assertSame(95.0, $this->stock($this->arroz));

        // Lo que se envía es el XML nuevo.
        app(ComprobanteService::class)->enviar($boleta);
        $this->assertStringContainsString('31.80', $this->sunat->enviados[0]['xml']);
    }

    public function test_al_cambiar_de_mes_el_xml_viejo_se_borra(): void
    {
        $venta = $this->vender(['comprobante' => 'boleta']);
        $viejo = $venta->comprobantes->sole()->xml_path;
        $fecha = now()->subMonth()->toDateString();

        app(NotaVentaService::class)->actualizar($venta, $this->datosVenta(['fecha_emision' => $fecha]));

        $boleta = Comprobante::sole();
        $this->assertSame($fecha, $boleta->fecha_emision->toDateString());
        $this->assertNotSame($viejo, $boleta->xml_path);
        Storage::disk('local')->assertExists($boleta->xml_path);
        Storage::disk('local')->assertMissing($viejo);
    }

    public function test_si_los_datos_nuevos_no_se_pueden_facturar_no_cambia_nada(): void
    {
        $venta = $this->vender(['comprobante' => 'factura', 'cliente_id' => $this->bodega->id]);
        $antes = $venta->comprobantes->sole();

        $this->putJson("/api/notas-venta/{$venta->id}", $this->datosVenta(['cliente_id' => null]))
            ->assertStatus(422)
            ->assertJsonPath('message', 'La factura necesita un cliente con RUC de 11 dígitos.');

        $this->assertSame($this->bodega->id, $venta->fresh()->cliente_id);
        $this->assertSame($antes->hash, Comprobante::sole()->hash);
        $this->assertSame(98.0, $this->stock($this->arroz));
    }

    public function test_solo_se_edita_lo_que_sunat_todavia_no_tiene(): void
    {
        $venta = $this->vender(['comprobante' => 'boleta']);
        $servicio = app(ComprobanteService::class);
        $editar = fn () => app(NotaVentaService::class)->actualizar($venta->fresh(), $this->datosVenta());

        // Un envío fallido se puede corregir y vuelve a quedar por enviar.
        $this->sunat->respuesta = RespuestaSunat::fallo('0306', 'No se pudo leer el XML');
        $servicio->enviar(Comprobante::sole());
        $editar();
        $this->assertSame('pendiente', Comprobante::sole()->estado);
        $this->assertNull(Comprobante::sole()->sunat_mensaje);

        // Si SUNAT ya lo tenía registrado, no.
        $this->sunat->respuesta = RespuestaSunat::fallo('1033', 'Ya fue registrado');
        $servicio->enviar(Comprobante::sole());
        $this->assertFalse(Comprobante::sole()->editable);
        $this->assertThrows($editar, InvalidArgumentException::class);

        $this->sunat->respuesta = null;
        $servicio->enviar(Comprobante::sole());
        $this->assertThrows($editar, InvalidArgumentException::class);
        $this->assertSame(98.0, $this->stock($this->arroz));
    }

    public function test_una_nota_sin_enviar_se_corrige_y_una_boleta_no_por_ese_camino(): void
    {
        $servicio = app(ComprobanteService::class);
        $boleta = $servicio->enviar($this->vender(['comprobante' => 'boleta'])->comprobantes->sole());
        $nota = $servicio->emitirNota($boleta, '08', '01', null, [['descripcion' => 'Interés', 'monto' => 5.9]]);
        $cambio = ['motivo' => '02', 'items' => [['descripcion' => 'Ajuste', 'monto' => 11.8, 'afectacion' => 'gravado']]];

        $this->putJson("/api/comprobantes/{$nota->id}", $cambio)
            ->assertOk()
            ->assertJsonPath('documento', 'BD01-1')
            ->assertJsonPath('total', '11.80')
            ->assertJsonPath('motivo_descripcion', 'Aumento en el valor');

        $this->assertSame('11.80', $this->xml($nota)->evaluate('string(//cac:RequestedMonetaryTotal/cbc:PayableAmount)'));
        $this->assertCount(1, $nota->detalles()->get());

        $this->putJson("/api/comprobantes/{$boleta->id}", $cambio)->assertStatus(422);

        $servicio->enviar($nota->fresh());
        $this->putJson("/api/comprobantes/{$nota->id}", $cambio)->assertStatus(422);
    }

    public function test_la_baja_de_una_factura_espera_el_ticket_y_la_anula(): void
    {
        $venta = $this->vender(['comprobante' => 'factura', 'cliente_id' => $this->bodega->id]);
        $factura = app(ComprobanteService::class)->enviar($venta->comprobantes->sole());
        $this->sunat->ticket = RespuestaSunat::enProceso('T-1');

        $baja = $this->postJson("/api/comprobantes/{$factura->id}/baja", ['motivo' => 'Error en los datos'])
            ->assertCreated()
            ->assertJsonPath('estado', 'en_proceso')
            ->assertJsonPath('tipo', 'RA')
            ->assertJsonPath('ticket', 'T-1')
            ->json();

        $this->assertStringContainsString('VoidedDocuments', $this->sunat->resumenes[0]);
        $this->assertStringContainsString('Error en los datos', $this->sunat->resumenes[0]);
        $this->assertSame('aceptado', $factura->fresh()->estado);
        // Con la baja en curso no se comunica otra ni se emiten notas.
        $this->postJson("/api/comprobantes/{$factura->id}/baja", ['motivo' => 'Otra vez'])->assertStatus(422);
        $this->assertThrows(fn () => app(ComprobanteService::class)->emitirNota($factura, '07', '01', null), InvalidArgumentException::class);

        $this->sunat->ticket = null;
        $this->postJson("/api/bajas/{$baja['id']}/seguir")->assertOk()->assertJsonPath('estado', 'aceptada');

        $this->assertSame('anulado', $factura->fresh()->estado);
        // Sin pedirlo, la venta sigue y se puede volver a facturar con otro número.
        $this->assertSame('emitida', $venta->fresh()->estado);
        $this->assertSame('F001-2', app(ComprobanteService::class)->emitirDesdeVenta($venta, '01')->documento);
        $this->postJson("/api/bajas/{$baja['id']}/seguir")->assertStatus(422);
    }

    public function test_la_boleta_se_anula_por_resumen_diario_y_puede_anular_la_venta(): void
    {
        $venta = $this->vender(['comprobante' => 'boleta']);
        $boleta = app(ComprobanteService::class)->enviar($venta->comprobantes->sole());

        $this->postJson("/api/comprobantes/{$boleta->id}/baja", ['motivo' => 'No se entregó', 'anular_venta' => true])
            ->assertCreated()
            ->assertJsonPath('estado', 'aceptada')
            ->assertJsonPath('identificador', 'RC-'.now()->format('Ymd').'-1');

        $this->assertStringContainsString('SummaryDocuments', $this->sunat->resumenes[0]);
        $this->assertStringContainsString('B001-1', $this->sunat->resumenes[0]);
        $this->assertSame('anulado', $boleta->fresh()->estado);
        $this->assertSame('anulada', $venta->fresh()->estado);
        $this->assertSame(100.0, $this->stock($this->arroz));
    }

    public function test_la_baja_se_niega_fuera_de_plazo_sin_enviar_o_con_notas_y_se_repite_si_la_rechazan(): void
    {
        $servicio = app(ComprobanteService::class);
        $sinEnviar = $this->vender(['comprobante' => 'boleta'])->comprobantes->sole();
        $baja = fn (Comprobante $c) => $this->postJson("/api/comprobantes/{$c->id}/baja", ['motivo' => 'Error']);

        $baja($sinEnviar)->assertStatus(422);

        $boleta = $servicio->enviar($sinEnviar);
        $this->travel(8)->days();
        $baja($boleta)->assertStatus(422);
        $this->travelBack();

        $this->sunat->ticket = new RespuestaSunat('rechazado', '2987', 'No procede');
        $baja($boleta)->assertCreated()->assertJsonPath('estado', 'rechazada');
        $this->assertSame('aceptado', $boleta->fresh()->estado);

        $servicio->emitirNota($boleta, '08', '01', null, [['descripcion' => 'Interés', 'monto' => 5]]);
        $baja($boleta)->assertStatus(422)->assertJsonPath('message', 'Tiene notas emitidas: dalas de baja primero.');
        $this->assertCount(1, $this->sunat->resumenes);
    }

    /** Lo que manda la pantalla de edición, a partir del comprobante. */
    private function edicion(Comprobante $c, array $cambios = []): array
    {
        return $cambios + [
            'cliente_tipo_doc' => 'sin',
            'cliente_nombre' => $c->cliente_nombre,
            'fecha_emision' => $c->fecha_emision->toDateString(),
            'items' => $c->detalles->map(fn ($d) => [
                'producto_presentacion_id' => $d->producto_presentacion_id,
                'descripcion' => $d->descripcion,
                'unidad' => $d->unidad,
                'cantidad' => (float) $d->cantidad,
                'precio_unitario' => (float) $d->precio_unitario,
                'afectacion' => $d->afectacion,
            ])->all(),
        ];
    }

    public function test_la_boleta_se_edita_entera_y_la_venta_se_corrige_con_ella(): void
    {
        $venta = $this->vender(['comprobante' => 'boleta']);
        $boleta = $venta->comprobantes->sole();
        $datos = $this->edicion($boleta, [
            'cliente_tipo_doc' => '1', 'cliente_num_doc' => '45678912', 'cliente_nombre' => 'María Quispe',
            'cliente_direccion' => 'Jr. Los Olivos 234', 'observaciones' => 'Entregar en almacén',
        ]);
        $datos['items'][0]['cantidad'] = 5;
        $datos['items'][0]['descripcion'] = 'Arroz extra (saco abierto)';

        $this->putJson("/api/comprobantes/{$boleta->id}", $datos)
            ->assertOk()
            ->assertJsonPath('documento', 'B001-1')
            ->assertJsonPath('total', '31.80')
            ->assertJsonPath('observaciones', 'Entregar en almacén');

        $boleta->refresh();
        $this->assertSame('45678912', $boleta->cliente_num_doc);
        $this->assertSame('Arroz extra (saco abierto)', $boleta->detalles()->first()->descripcion);
        $this->assertStringContainsString('Arroz extra (saco abierto)', app(ComprobanteService::class)->xmlDe($boleta));
        $this->assertSame('31.80', $this->xml($boleta)->evaluate('string(//cac:LegalMonetaryTotal/cbc:PayableAmount)'));
        // La venta dice lo mismo: total, stock y cobro.
        $this->assertSame('31.80', $venta->fresh()->total);
        $this->assertSame(95.0, $this->stock($this->arroz));
        $this->assertEquals(31.8, $venta->fresh()->pagos->sum('monto'));
    }

    public function test_cambiar_solo_textos_no_toca_la_venta(): void
    {
        $venta = $this->vender(['comprobante' => 'boleta']);
        $boleta = $venta->comprobantes->sole();
        $movimientos = \App\Models\MovimientoInventario::count();
        $datos = $this->edicion($boleta, ['cliente_nombre' => 'Cliente del mostrador']);
        $datos['items'][1]['descripcion'] = 'Leche entera 1 L';
        $datos['items'][1]['unidad'] = 'LTR';

        $this->putJson("/api/comprobantes/{$boleta->id}", $datos)->assertOk();

        $this->assertSame($movimientos, \App\Models\MovimientoInventario::count());
        $this->assertSame('LTR', $boleta->detalles()->latest('id')->first()->unidad);
    }

    public function test_la_vista_previa_no_guarda_y_avisa_lo_que_falta(): void
    {
        $venta = $this->vender(['comprobante' => 'factura', 'cliente_id' => $this->bodega->id]);
        $factura = $venta->comprobantes->sole();
        $datos = $this->edicion($factura, ['cliente_tipo_doc' => '1', 'cliente_num_doc' => '45678912']);

        $respuesta = $this->postJson("/api/comprobantes/{$factura->id}/vista-previa?formato=a4", $datos)->assertOk();

        $this->assertStringStartsWith('%PDF', $respuesta->getContent());
        $this->assertSame('La factura necesita un cliente con RUC de 11 dígitos.', rawurldecode($respuesta->headers->get('X-Aviso')));
        $this->assertSame('20987654321', $factura->fresh()->cliente_num_doc);

        $this->putJson("/api/comprobantes/{$factura->id}", $datos)->assertStatus(422);
        $this->postJson("/api/comprobantes/{$factura->id}/vista-previa?formato=ticket", $this->edicion($factura, ['cliente_tipo_doc' => '6', 'cliente_num_doc' => '20987654321']))
            ->assertOk()->assertHeaderMissing('X-Aviso');
    }

    public function test_el_pdf_se_genera_en_a4_y_ticket(): void
    {
        $boleta = $this->vender(['comprobante' => 'boleta'])->comprobantes->sole();
        $pdf = app(PdfService::class);

        foreach (['a4', 'ticket'] as $formato) {
            $this->assertStringStartsWith('%PDF', $pdf->generar($pdf->documento('comprobante'), $boleta->id, $formato)->output());
        }
    }

    public function test_solo_un_administrador_configura_y_los_secretos_no_salen(): void
    {
        $datos = ['entorno' => 'beta', 'ubigeo' => '150101', 'usuario_sol' => 'USUARIO', 'clave_sol' => 'secreta'];

        $this->postJson('/api/facturacion/configuracion', $datos)->assertForbidden();

        Role::findOrCreate('admin', 'web');
        $this->vendedor->assignRole('admin');

        $respuesta = $this->postJson('/api/facturacion/configuracion', $datos)->assertOk();

        $respuesta->assertJsonPath('tiene_clave', true);
        $this->assertStringNotContainsString('secreta', $respuesta->getContent());
        $this->assertStringNotContainsString('PRIVATE KEY', $respuesta->getContent());
        $this->assertStringNotContainsString('secreta', (string) \DB::table('facturacion_configuraciones')->value('clave_sol'));
    }

    public function test_vender_por_la_api_responde_el_motivo_cuando_no_se_puede_facturar(): void
    {
        $this->postJson('/api/notas-venta', $this->datosVenta(['comprobante' => 'factura']))
            ->assertStatus(422)
            ->assertJsonPath('message', 'La factura necesita un cliente con RUC de 11 dígitos.');
    }

    /* ------------------------------------------------------------------ */

    private function producto(string $codigo, string $nombre, string $afectacion, UnidadMedida $unidad, Marca $marca): ProductoPresentacion
    {
        $producto = Producto::create([
            'codigo' => $codigo, 'nombre' => $nombre, 'precio_base' => 4, 'activo' => true, 'afectacion_igv' => $afectacion,
            'marca_id' => $marca->id, 'unidad_medida_id' => $unidad->id, 'unidad_base_id' => $unidad->id,
        ]);
        $presentacion = ProductoPresentacion::create([
            'producto_id' => $producto->id, 'nombre' => 'Kilogramo', 'precio_venta' => 5, 'factor_conversion' => 1, 'activo' => true,
        ]);
        app(StockService::class)->entrada($presentacion, $this->almacen, 100, 3, 'compra');

        return $presentacion;
    }

    private function datosVenta(array $extra = []): array
    {
        $hoy = now()->toDateString();

        return $extra + [
            'cliente_id' => null,
            'almacen_id' => $this->almacen->id,
            'vendedor_id' => $this->vendedor->id,
            'fecha_emision' => $hoy,
            'moneda' => 'PEN',
            'tipo_pago' => 'contado',
            'subtotal' => 19.8,
            'total' => 19.8,
            'detalles' => [
                ['producto_presentacion_id' => $this->arroz->id, 'cantidad' => 2, 'precio_unitario' => 4, 'subtotal' => 8],
                ['producto_presentacion_id' => $this->leche->id, 'cantidad' => 1, 'precio_unitario' => 11.8, 'subtotal' => 11.8],
            ],
            'pagos' => [['forma_pago' => 'efectivo', 'monto' => 19.8, 'fecha' => $hoy]],
        ];
    }

    private function vender(array $extra = [])
    {
        return app(NotaVentaService::class)->crear($this->datosVenta($extra));
    }

    private function stock(ProductoPresentacion $presentacion): float
    {
        return (float) ProductoAlmacenStock::where('producto_id', $presentacion->producto_id)
            ->where('almacen_id', $this->almacen->id)
            ->value('stock_actual');
    }

    private function xml(Comprobante $comprobante): DOMXPath
    {
        $documento = new DOMDocument;
        $documento->loadXML(app(ComprobanteService::class)->xmlDe($comprobante->fresh()));

        $xpath = new DOMXPath($documento);
        $xpath->registerNamespace('cac', 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2');
        $xpath->registerNamespace('cbc', 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2');
        $xpath->registerNamespace('ds', 'http://www.w3.org/2000/09/xmldsig#');

        return $xpath;
    }

    /** Certificado autofirmado, creado al vuelo: no se guarda ninguna clave en el repositorio. */
    private static function certificado(): string
    {
        if (self::$pem) {
            return self::$pem;
        }

        $config = ['private_key_bits' => 2048, 'digest_alg' => 'sha256'];
        // En Windows, PHP no encuentra solo su openssl.cnf.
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
