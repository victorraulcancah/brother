<?php

namespace App\Services\Facturacion;

use App\Models\ConfiguracionFacturacion;
use App\Models\Empresa;
use App\Models\GuiaRemision;
use App\Models\GuiaRemisionDetalle;
use App\Models\NotaVenta;
use App\Models\SerieDocumento;
use App\Models\Transferencia;
use App\Support\Ubigeos;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use InvalidArgumentException;

/**
 * Guías de remisión electrónicas del remitente (tipo 09). Guardar numera, arma y
 * firma el XML; mientras no se envíe se puede corregir. El envío va por la API
 * nueva de SUNAT: responde un ticket y después el resultado.
 *
 * SUNAT no tiene ambiente de pruebas para guías: en modo pruebas se generan y
 * firman, pero no se envían.
 */
class GuiaRemisionService
{
    private const ENVIO_COLGADO = 5;

    public function __construct(
        protected ConfiguracionService $configuracion,
        protected DocumentoGreenter $greenter,
        protected SunatGateway $sunat,
    ) {}

    public static function reglas(): array
    {
        return [
            'fecha_emision' => 'required|date',
            'fecha_traslado' => 'required|date',
            'motivo_codigo' => 'required|in:'.implode(',', array_keys(Catalogos::MOTIVOS_TRASLADO)),
            'motivo_descripcion' => 'nullable|string|max:100',
            'modalidad' => 'required|in:01,02',
            'peso_bruto' => 'required|numeric|gt:0',
            'numero_bultos' => 'nullable|integer|min:1',
            'destinatario_tipo_doc' => 'required|in:1,4,6,7',
            'destinatario_num_doc' => 'required|string|max:15',
            'destinatario_nombre' => 'required|string|max:255',
            'partida_ubigeo' => 'required|digits:6',
            'partida_direccion' => 'required|string|max:200',
            'llegada_ubigeo' => 'required|digits:6',
            'llegada_direccion' => 'required|string|max:200',
            'transportista_num_doc' => 'nullable|string|max:11',
            'transportista_nombre' => 'nullable|string|max:255',
            'transportista_mtc' => 'nullable|string|max:20',
            'vehiculo_placa' => 'nullable|string|max:10',
            'conductor_tipo_doc' => 'nullable|in:1,4,7',
            'conductor_num_doc' => 'nullable|string|max:15',
            'conductor_nombres' => 'nullable|string|max:100',
            'conductor_apellidos' => 'nullable|string|max:100',
            'conductor_licencia' => 'nullable|string|max:20',
            'observaciones' => 'nullable|string|max:500',
            'nota_venta_id' => 'nullable|exists:notas_venta,id',
            'comprobante_id' => 'nullable|exists:comprobantes,id',
            'transferencia_id' => 'nullable|exists:transferencias,id',
            'items' => 'required|array|min:1',
            'items.*.producto_presentacion_id' => 'nullable|integer|exists:producto_presentaciones,id',
            'items.*.codigo' => 'nullable|string|max:30',
            'items.*.descripcion' => 'required|string|max:500',
            'items.*.unidad' => 'required|in:'.implode(',', array_keys(Catalogos::UNIDADES_SUNAT)),
            'items.*.cantidad' => 'required|numeric|gt:0',
        ];
    }

    /** Mensajes en español para lo que no pasa la validación. */
    public static function mensajes(): array
    {
        return [
            'required' => 'Falta :attribute.',
            'items.required' => 'Agrega al menos un bien.',
            'items.min' => 'Agrega al menos un bien.',
            'gt' => ':Attribute debe ser mayor que :value.',
            'min' => ':Attribute no puede ser menor que :min.',
            'digits' => ':Attribute debe tener :digits dígitos.',
            'in' => ':Attribute no es válido.',
            'date' => ':Attribute no es una fecha válida.',
            'numeric' => ':Attribute debe ser un número.',
            'integer' => ':Attribute debe ser un número entero.',
            'max' => ':Attribute es demasiado largo.',
            'exists' => ':Attribute no existe.',
        ];
    }

    public static function atributos(): array
    {
        return [
            'fecha_emision' => 'la fecha de emisión',
            'fecha_traslado' => 'la fecha de inicio del traslado',
            'motivo_codigo' => 'el motivo',
            'motivo_descripcion' => 'la descripción del motivo',
            'modalidad' => 'la modalidad de transporte',
            'peso_bruto' => 'el peso bruto',
            'numero_bultos' => 'el número de bultos',
            'destinatario_tipo_doc' => 'el tipo de documento del destinatario',
            'destinatario_num_doc' => 'el documento del destinatario',
            'destinatario_nombre' => 'el nombre del destinatario',
            'partida_ubigeo' => 'el distrito de partida',
            'partida_direccion' => 'la dirección de partida',
            'llegada_ubigeo' => 'el distrito de llegada',
            'llegada_direccion' => 'la dirección de llegada',
            'transportista_num_doc' => 'el RUC del transportista',
            'vehiculo_placa' => 'la placa',
            'conductor_num_doc' => 'el documento del conductor',
            'items.*.descripcion' => 'la descripción de un bien',
            'items.*.unidad' => 'la unidad de un bien',
            'items.*.cantidad' => 'la cantidad de un bien',
        ];
    }

    /** Crea una guía nueva, o corrige una que todavía no salió. */
    public function guardar(array $datos, ?GuiaRemision $guia = null): GuiaRemision
    {
        [$cabecera, $lineas] = $this->armar($datos);
        $config = $this->configuracion->paraEmitir();

        return DB::transaction(function () use ($guia, $cabecera, $lineas, $config) {
            if ($guia) {
                $guia = GuiaRemision::lockForUpdate()->findOrFail($guia->id);
                if (! $guia->seEdita()) {
                    throw new InvalidArgumentException("La guía {$guia->documento} ya salió a SUNAT: no se puede editar.");
                }
                $guia->update($cabecera + [
                    'estado' => 'pendiente', 'sunat_codigo' => null, 'sunat_mensaje' => null, 'sunat_notas' => null,
                ]);
                $guia->detalles()->delete();
            } else {
                $guia = GuiaRemision::create($cabecera + $this->numero($config) + [
                    'entorno' => $config->entorno,
                    'estado' => 'pendiente',
                    'usuario_id' => auth()->id(),
                ]);
            }

            $guia->detalles()->createMany($lineas);
            $this->archivar($guia, $config);

            return $guia->fresh('detalles');
        });
    }

    /**
     * La guía como quedaría, sin guardar nada. Si algo no se podría guardar, el
     * motivo va junto.
     *
     * @return array{0: GuiaRemision, 1: ?string}
     */
    public function vistaPrevia(array $datos, ?GuiaRemision $guia = null, ?string $aviso = null): array
    {
        // Con datos a medias igual se dibuja: lo que falte queda en blanco y se avisa.
        $datos = $this->conValoresPorDefecto($datos);

        if ($aviso === null) {
            try {
                [$cabecera, $lineas] = $this->armar($datos);
            } catch (InvalidArgumentException $e) {
                $aviso = $e->getMessage();
            }
        }
        if ($aviso !== null) {
            [$cabecera, $lineas] = $this->armar($datos, estricto: false);
        }

        $copia = $guia ? $guia->replicate() : new GuiaRemision($this->numeroTentativo());
        $copia->forceFill($cabecera + ['estado' => 'pendiente']);
        $copia->setRelation('detalles', collect($lineas)->map(fn (array $l) => new GuiaRemisionDetalle($l)));

        return [$copia, $aviso];
    }

    public function enviar(GuiaRemision $guia): GuiaRemision
    {
        if ($guia->entorno !== 'produccion') {
            throw new InvalidArgumentException(
                'SUNAT no tiene ambiente de pruebas para guías de remisión: esta guía se generó en modo pruebas y no se envía. Pasa a producción para emitir guías reales.'
            );
        }

        $config = $this->configuracion->actual();
        [$credenciales, $api] = $this->credenciales($config);
        $xml = Storage::disk('local')->get((string) $guia->xml_path)
            ?? throw new InvalidArgumentException('No se encontró el XML de la guía.');

        $reservada = GuiaRemision::whereKey($guia->id)
            ->whereNull('ticket')
            ->where(fn ($q) => $q->whereIn('estado', ['pendiente', 'error'])
                ->orWhere(fn ($q) => $q->where('estado', 'enviando')
                    ->where('updated_at', '<', now()->subMinutes(self::ENVIO_COLGADO))))
            ->update(['estado' => 'enviando', 'updated_at' => now()]);

        if (! $reservada) {
            throw new InvalidArgumentException('Esta guía ya fue enviada o se está enviando.');
        }

        $respuesta = $this->sunat->enviarGuia($xml, $guia->nombre_archivo, $credenciales, $api);

        $guia->refresh()->update([
            'estado' => $respuesta->ticket ? 'en_proceso' : $respuesta->estado,
            'ticket' => $respuesta->ticket,
            'sunat_codigo' => $respuesta->codigo,
            'sunat_mensaje' => $respuesta->mensaje,
            'enviado_at' => now(),
        ]);

        // SUNAT suele tener la respuesta en segundos: se pregunta una vez.
        return $respuesta->ticket ? $this->consultar($guia) : $guia->fresh('detalles');
    }

    /** Pregunta a SUNAT en qué quedó una guía enviada. */
    public function consultar(GuiaRemision $guia): GuiaRemision
    {
        if (! $guia->ticket || ! in_array($guia->estado, GuiaRemision::EN_CURSO, true)) {
            throw new InvalidArgumentException('Esta guía no está esperando respuesta de SUNAT.');
        }

        [$credenciales, $api] = $this->credenciales($this->configuracion->actual());
        $respuesta = $this->sunat->consultarGuia($guia->ticket, $credenciales, $api);

        // Sin respuesta (p. ej. sin conexión) sigue en proceso: reenviarla duplicaría la guía.
        if ($respuesta->estado === 'error' && ! $respuesta->cdr) {
            $guia->update(['sunat_mensaje' => $respuesta->mensaje]);

            return $guia->fresh('detalles');
        }

        $cdr = null;
        if ($respuesta->cdr) {
            $cdr = $this->carpeta($guia)."/R-{$guia->nombre_archivo}.zip";
            Storage::disk('local')->put($cdr, $respuesta->cdr);
        }

        $guia->update([
            'estado' => $respuesta->estado,
            'sunat_codigo' => $respuesta->codigo,
            'sunat_mensaje' => $respuesta->mensaje,
            'sunat_notas' => $respuesta->notas ?: null,
            'cdr_path' => $cdr ?? $guia->cdr_path,
            'qr_url' => $respuesta->referencia && str_starts_with($respuesta->referencia, 'http') ? $respuesta->referencia : $guia->qr_url,
        ]);

        return $guia->fresh('detalles');
    }

    public function xmlDe(GuiaRemision $guia): string
    {
        return ($guia->xml_path ? Storage::disk('local')->get($guia->xml_path) : null)
            ?? throw new InvalidArgumentException('No se encontró el XML de la guía.');
    }

    /** Lo que falta en la configuración para poder enviar guías. */
    public function pendientes(ConfiguracionFacturacion $config): array
    {
        return array_values(array_filter([
            $config->gre_client_id && $config->getRawOriginal('gre_client_secret') ? null : 'el Client ID y Client Secret de la API de SUNAT',
            $config->usuario_sol && $config->getRawOriginal('clave_sol') ? null : 'el usuario y la clave SOL',
        ]));
    }

    /* ------------------------------------------------------------------ */
    /* Borradores: la guía armada a partir de una venta o un traslado.     */

    public function borradorDesdeVenta(NotaVenta $venta): array
    {
        $venta->load('cliente', 'almacen', 'detalles.presentacion.producto.unidadBase', 'comprobantes');
        $cliente = $venta->cliente;
        $comprobante = app(ComprobanteService::class)->vigenteEntre($venta->comprobantes);
        $peso = 0.0;

        $items = $venta->detalles->map(function ($d) use (&$peso) {
            [$item, $kilos] = $this->itemDe($d->presentacion, (float) $d->cantidad);
            $peso += $kilos;

            return $item;
        })->all();

        // Lo de la venta o el traslado manda sobre lo de por defecto.
        return [
            'motivo_codigo' => '01',
            'destinatario_tipo_doc' => Catalogos::DOCUMENTOS_IDENTIDAD[strtoupper((string) $cliente?->tipo_documento)] ?? '1',
            'destinatario_num_doc' => (string) $cliente?->numero_documento,
            'destinatario_nombre' => $cliente?->nombre ?? '',
            'partida_direccion' => $venta->almacen?->direccion ?: (string) Empresa::activa()?->direccion,
            'llegada_direccion' => (string) $cliente?->direccion,
            'peso_bruto' => $peso > 0 ? round($peso, 3) : '',
            'nota_venta_id' => $venta->id,
            'comprobante_id' => $comprobante?->id,
            'observaciones' => $comprobante ? "{$comprobante->tipo_nombre} {$comprobante->documento}" : "Venta {$venta->serie}-{$venta->numero}",
            'items' => $items,
        ] + $this->base();
    }

    public function borradorDesdeTraslado(Transferencia $traslado): array
    {
        $traslado->load('almacenOrigen', 'almacenDestino', 'detalles.presentacion.producto.unidadBase');
        $empresa = Empresa::activa();
        $peso = 0.0;

        $items = $traslado->detalles->map(function ($d) use (&$peso) {
            [$item, $kilos] = $this->itemDe($d->presentacion, (float) $d->cantidad_enviada);
            $peso += $kilos;

            return $item;
        })->all();

        $publico = $traslado->modalidad_transporte === 'publico';

        // Lo de la venta o el traslado manda sobre lo de por defecto.
        return [
            'motivo_codigo' => '04',
            'modalidad' => $publico ? '01' : '02',
            'destinatario_tipo_doc' => '6',
            'destinatario_num_doc' => (string) $empresa?->ruc,
            'destinatario_nombre' => (string) $empresa?->razon_social,
            'partida_direccion' => (string) $traslado->almacenOrigen?->direccion,
            'llegada_direccion' => (string) $traslado->almacenDestino?->direccion,
            'peso_bruto' => $traslado->peso_bruto_kg ? (float) $traslado->peso_bruto_kg : ($peso > 0 ? round($peso, 3) : ''),
            'numero_bultos' => $traslado->numero_bultos,
            'transportista_num_doc' => $publico ? $traslado->transportista_ruc : null,
            'transportista_nombre' => $publico ? $traslado->transportista_razon_social : null,
            'vehiculo_placa' => $publico ? null : $traslado->vehiculo_placa,
            'conductor_tipo_doc' => $publico || ! $traslado->conductor_documento ? null : '1',
            'conductor_num_doc' => $publico ? null : $traslado->conductor_documento,
            // El traslado guarda el nombre completo: en la guía se separan nombres y apellidos.
            'conductor_nombres' => $publico ? null : $traslado->conductor_nombre,
            'conductor_licencia' => $publico ? null : $traslado->conductor_licencia,
            'transferencia_id' => $traslado->id,
            'observaciones' => "Traslado {$traslado->documento}",
            'items' => $items,
        ] + $this->base();
    }

    /* ------------------------------------------------------------------ */

    private function base(): array
    {
        $config = $this->configuracion->actual();

        return [
            'fecha_emision' => today()->toDateString(),
            'fecha_traslado' => today()->toDateString(),
            'modalidad' => '02',
            'partida_ubigeo' => (string) $config->ubigeo,
            'llegada_ubigeo' => '',
            'destinatario_tipo_doc' => '6',
        ];
    }

    /** Una línea de la guía y lo que pesa (si la unidad base es de peso). */
    private function itemDe($presentacion, float $cantidad): array
    {
        $producto = $presentacion?->producto;
        $factor = (float) ($presentacion?->factor_conversion ?: 1);
        $base = abs($factor - 1) < 0.0001;
        $abreviatura = strtolower((string) $producto?->unidadBase?->abreviatura);
        $kilos = match ($abreviatura) {
            'kg' => $cantidad * $factor,
            'g' => $cantidad * $factor / 1000,
            't' => $cantidad * $factor * 1000,
            default => 0,
        };

        return [[
            'producto_presentacion_id' => $presentacion?->id,
            'codigo' => $producto?->codigo,
            'descripcion' => trim(($producto?->nombre ?? 'Producto').($base ? '' : " - {$presentacion->nombre}")),
            'unidad' => $base ? (Catalogos::UNIDADES[$abreviatura] ?? 'NIU') : 'NIU',
            'cantidad' => $cantidad,
        ], $kilos];
    }

    private function conValoresPorDefecto(array $datos): array
    {
        $hoy = today()->toDateString();
        $datos = array_replace([
            'fecha_emision' => $hoy, 'fecha_traslado' => $hoy, 'motivo_codigo' => '01', 'modalidad' => '02',
            'peso_bruto' => 0, 'destinatario_tipo_doc' => '6', 'destinatario_num_doc' => '', 'destinatario_nombre' => '',
            'partida_ubigeo' => '', 'partida_direccion' => '', 'llegada_ubigeo' => '', 'llegada_direccion' => '', 'items' => [],
        ], array_filter($datos, fn ($v) => $v !== null && $v !== ''));

        $datos['items'] = collect(is_array($datos['items']) ? $datos['items'] : [])
            ->filter(fn ($i) => is_array($i))
            ->map(fn (array $i) => array_replace(['descripcion' => '', 'unidad' => 'NIU', 'cantidad' => 0], array_filter($i, fn ($v) => $v !== null)))
            ->values()->all();

        return $datos;
    }

    /** @return array{0: array, 1: array} cabecera y líneas */
    private function armar(array $datos, bool $estricto = true): array
    {
        $texto = fn (string $campo) => trim((string) ($datos[$campo] ?? '')) ?: null;
        $publico = $datos['modalidad'] === '01';

        $cabecera = [
            'fecha_emision' => substr($datos['fecha_emision'], 0, 10),
            'fecha_traslado' => substr($datos['fecha_traslado'], 0, 10),
            'motivo_codigo' => $datos['motivo_codigo'],
            'motivo_descripcion' => $texto('motivo_descripcion'),
            'modalidad' => $datos['modalidad'],
            'peso_bruto' => round((float) $datos['peso_bruto'], 3),
            'numero_bultos' => $datos['numero_bultos'] ?? null ?: null,
            'destinatario_tipo_doc' => $datos['destinatario_tipo_doc'],
            'destinatario_num_doc' => trim($datos['destinatario_num_doc']),
            'destinatario_nombre' => trim($datos['destinatario_nombre']),
            'partida_ubigeo' => $datos['partida_ubigeo'],
            'partida_direccion' => trim($datos['partida_direccion']),
            'llegada_ubigeo' => $datos['llegada_ubigeo'],
            'llegada_direccion' => trim($datos['llegada_direccion']),
            // Cada modalidad lleva sus datos: lo de la otra no viaja.
            'transportista_num_doc' => $publico ? $texto('transportista_num_doc') : null,
            'transportista_nombre' => $publico ? $texto('transportista_nombre') : null,
            'transportista_mtc' => $publico ? $texto('transportista_mtc') : null,
            'vehiculo_placa' => $publico ? null : (strtoupper(str_replace([' ', '-'], '', (string) $texto('vehiculo_placa'))) ?: null),
            'conductor_tipo_doc' => $publico ? null : $texto('conductor_tipo_doc'),
            'conductor_num_doc' => $publico ? null : $texto('conductor_num_doc'),
            'conductor_nombres' => $publico ? null : $texto('conductor_nombres'),
            'conductor_apellidos' => $publico ? null : $texto('conductor_apellidos'),
            'conductor_licencia' => $publico ? null : $texto('conductor_licencia'),
            'observaciones' => $texto('observaciones'),
            'nota_venta_id' => $datos['nota_venta_id'] ?? null,
            'comprobante_id' => $datos['comprobante_id'] ?? null,
            'transferencia_id' => $datos['transferencia_id'] ?? null,
        ];

        $lineas = collect($datos['items'])->values()->map(fn (array $i) => [
            'producto_presentacion_id' => $i['producto_presentacion_id'] ?? null,
            'codigo' => trim((string) ($i['codigo'] ?? '')) ?: null,
            'descripcion' => trim($i['descripcion']),
            'unidad' => strtoupper($i['unidad']),
            'cantidad' => round((float) $i['cantidad'], 3),
        ])->all();

        if ($estricto) {
            $this->validar($cabecera);
        }

        return [$cabecera, $lineas];
    }

    private function validar(array $g): void
    {
        $falla = fn (string $mensaje) => throw new InvalidArgumentException($mensaje);

        $docValido = match ($g['destinatario_tipo_doc']) {
            '6' => (bool) preg_match('/^\d{11}$/', $g['destinatario_num_doc']),
            '1' => (bool) preg_match('/^\d{8}$/', $g['destinatario_num_doc']),
            default => $g['destinatario_num_doc'] !== '',
        };
        if (! $docValido) {
            $falla('El documento del destinatario no es válido.');
        }
        if ($g['motivo_codigo'] === '04' && $g['destinatario_num_doc'] !== (string) Empresa::activa()?->ruc) {
            $falla('En un traslado entre establecimientos de la misma empresa, el destinatario es la propia empresa.');
        }
        if ($g['motivo_codigo'] === '13' && ! $g['motivo_descripcion']) {
            $falla('Con el motivo "Otros" describe el motivo del traslado.');
        }
        if ($g['fecha_emision'] > today()->toDateString()) {
            $falla('La fecha de emisión no puede ser futura.');
        }
        if ($g['fecha_traslado'] < $g['fecha_emision']) {
            $falla('El traslado no puede empezar antes de la emisión.');
        }
        if (! Ubigeos::existe($g['partida_ubigeo'])) {
            $falla('Elige el distrito del punto de partida.');
        }
        if (! Ubigeos::existe($g['llegada_ubigeo'])) {
            $falla('Elige el distrito del punto de llegada.');
        }

        if ($g['modalidad'] === '01') {
            if (! preg_match('/^\d{11}$/', (string) $g['transportista_num_doc']) || ! $g['transportista_nombre']) {
                $falla('En transporte público van el RUC (11 dígitos) y la razón social del transportista.');
            }

            return;
        }

        if (! preg_match('/^[A-Z0-9]{6,8}$/', (string) $g['vehiculo_placa'])) {
            $falla('En transporte privado va la placa del vehículo (6 a 8 letras y números).');
        }
        $conductor = array_filter([$g['conductor_num_doc'], $g['conductor_nombres'], $g['conductor_apellidos'], $g['conductor_licencia']]);
        if (count($conductor) !== 4) {
            $falla('En transporte privado van los datos completos del conductor: documento, nombres, apellidos y licencia.');
        }
    }

    /** @return array{serie: string, numero: int} */
    private function numero(ConfiguracionFacturacion $config): array
    {
        $serie = SerieDocumento::lockForUpdate()->find($this->configuracion->serie('guia_remision')->id);

        do {
            $serie->numero_actual++;
        } while (GuiaRemision::where(['entorno' => $config->entorno, 'serie' => $serie->serie, 'numero' => $serie->numero_actual])->exists());
        $serie->save();

        return ['serie' => $serie->serie, 'numero' => $serie->numero_actual];
    }

    /** El número que le tocaría a una guía nueva (solo para la vista previa). */
    private function numeroTentativo(): array
    {
        $serie = $this->configuracion->serie('guia_remision');

        return ['serie' => $serie->serie, 'numero' => $serie->numero_actual + 1, 'entorno' => $this->configuracion->actual()->entorno];
    }

    private function archivar(GuiaRemision $guia, ConfiguracionFacturacion $config): void
    {
        $anterior = $guia->xml_path;
        $xml = $this->sunat->firmar($this->greenter->guia($guia->load('detalles'), $config), $config->certificado);
        $nombre = "{$config->empresa->ruc}-".Catalogos::GUIA_REMITENTE."-{$guia->serie}-{$guia->numero}";
        $ruta = $this->carpeta($guia)."/{$nombre}.xml";
        Storage::disk('local')->put($ruta, $xml);

        $guia->update([
            'nombre_archivo' => $nombre,
            'xml_path' => $ruta,
            'hash' => preg_match('/<(?:ds:)?DigestValue>([^<]+)</', $xml, $m) ? $m[1] : null,
        ]);

        if ($anterior && $anterior !== $ruta) {
            DB::afterCommit(fn () => Storage::disk('local')->delete($anterior));
        }
    }

    private function carpeta(GuiaRemision $guia): string
    {
        return "facturacion/{$guia->entorno}/guias/{$guia->fecha_emision->format('Y/m')}";
    }

    /** @return array{0: array, 1: array} credenciales SOL y de la API */
    private function credenciales(ConfiguracionFacturacion $config): array
    {
        if ($falta = $this->pendientes($config)) {
            throw new InvalidArgumentException('Para enviar guías completa en Empresa › Facturación SUNAT: '.implode(' y ', $falta).'.');
        }

        return [
            $this->configuracion->credenciales($config, 'produccion'),
            ['client_id' => $config->gre_client_id, 'client_secret' => $config->gre_client_secret],
        ];
    }
}
