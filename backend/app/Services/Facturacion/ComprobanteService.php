<?php

namespace App\Services\Facturacion;

use App\Models\Comprobante;
use App\Models\ConfiguracionFacturacion;
use App\Models\NotaVenta;
use App\Models\SerieDocumento;
use App\Services\NotaVentaService;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use InvalidArgumentException;

/**
 * Emitir y enviar comprobantes electrónicos.
 *
 * Emitir es numerar, armar y firmar el XML: queda "pendiente". Enviar es un
 * paso aparte que alguien pide. El stock y la caja los mueve la venta; el
 * comprobante solo la documenta, salvo la nota de crédito que la anula entera.
 */
class ComprobanteService
{
    /** Minutos tras los que un envío que no terminó se puede reintentar. */
    private const ENVIO_COLGADO = 5;

    public function __construct(
        protected ConfiguracionService $configuracion,
        protected DocumentoGreenter $greenter,
        protected SunatGateway $sunat,
    ) {}

    /**
     * Boleta o factura de una venta.
     *
     * @param  string  $tipo  01 factura, 03 boleta
     */
    public function emitirDesdeVenta(
        NotaVenta $venta,
        string $tipo,
        ?string $fechaEmision = null,
        ?string $fechaVencimiento = null,
    ): Comprobante {
        if (! in_array($tipo, [Catalogos::FACTURA, Catalogos::BOLETA], true)) {
            throw new InvalidArgumentException('Desde una venta solo se emite boleta o factura.');
        }

        $config = $this->configuracion->paraEmitir();

        return DB::transaction(function () use ($venta, $tipo, $fechaEmision, $fechaVencimiento, $config) {
            // Bloquea la venta: dos pedidos a la vez no emiten dos comprobantes.
            $venta = NotaVenta::lockForUpdate()->findOrFail($venta->id);

            if ($venta->estado !== 'emitida') {
                throw new InvalidArgumentException('La venta está anulada.');
            }

            if ($vigente = $this->vigenteDe($venta, $config->entorno)) {
                throw new InvalidArgumentException("La venta ya tiene la {$vigente->tipo_nombre} {$vigente->documento}.");
            }

            $venta->load(['cliente', 'detalles.presentacion.producto.unidadBase']);

            $lineas = $this->lineasDeVenta($venta);
            $totales = Calculo::totales($lineas);

            if (abs($totales['total'] - (float) $venta->total) > 0.01) {
                throw new InvalidArgumentException(
                    "El detalle de la venta suma {$totales['total']} y el total es {$venta->total}. Edita la venta antes de facturar."
                );
            }

            $emision = $fechaEmision ?: now()->toDateString();
            $credito = $tipo === Catalogos::FACTURA && $venta->tipo_pago === 'credito';

            if ($credito && (! $fechaVencimiento || $fechaVencimiento <= $emision)) {
                throw new InvalidArgumentException('Una factura al crédito necesita una fecha de vencimiento posterior a la emisión.');
            }

            return $this->registrar($config, $tipo === Catalogos::FACTURA ? 'factura' : 'boleta', [
                'tipo' => $tipo,
                'nota_venta_id' => $venta->id,
                'fecha_emision' => $emision,
                'fecha_vencimiento' => $credito ? $fechaVencimiento : null,
                'forma_pago' => $credito ? 'credito' : 'contado',
                'moneda' => $venta->moneda,
            ] + $this->datosCliente($venta, $tipo) + $totales, $lineas);
        });
    }

    /**
     * Nota de crédito o de débito sobre una boleta o factura aceptada.
     *
     * @param  string  $tipo  07 crédito, 08 débito
     * @param  array  $items  crédito parcial: [{detalle_id, cantidad, precio_unitario}];
     *                        débito: [{descripcion, monto, afectacion}]
     */
    public function emitirNota(Comprobante $origen, string $tipo, string $motivo, ?string $descripcion, array $items = []): Comprobante
    {
        $credito = $tipo === Catalogos::NOTA_CREDITO;
        $motivos = $credito ? Catalogos::MOTIVOS_CREDITO : Catalogos::MOTIVOS_DEBITO;

        if (! isset($motivos[$motivo])) {
            throw new InvalidArgumentException('El motivo de la nota no es válido.');
        }

        $config = $this->configuracion->paraEmitir();

        return DB::transaction(function () use ($origen, $tipo, $credito, $motivo, $motivos, $descripcion, $items, $config) {
            $origen = Comprobante::lockForUpdate()->with('detalles')->findOrFail($origen->id);

            if (! in_array($origen->tipo, [Catalogos::FACTURA, Catalogos::BOLETA], true)) {
                throw new InvalidArgumentException('Las notas se emiten sobre una boleta o una factura.');
            }
            if (! $origen->estaAceptado()) {
                throw new InvalidArgumentException('Primero envía el comprobante a SUNAT y espera que lo acepte.');
            }
            if ($origen->entorno !== $config->entorno) {
                throw new InvalidArgumentException("El comprobante es del entorno {$origen->entorno} y ahora estás en {$config->entorno}.");
            }

            $previas = $origen->notas()->where('tipo', Catalogos::NOTA_CREDITO)->where('estado', '!=', 'rechazado')->get();

            if ($previas->whereIn('motivo_codigo', Catalogos::MOTIVOS_CREDITO_TOTALES)->isNotEmpty()) {
                throw new InvalidArgumentException('El comprobante ya tiene una nota de crédito que lo anula.');
            }

            $total = $credito && in_array($motivo, Catalogos::MOTIVOS_CREDITO_TOTALES, true);

            if ($total && $previas->isNotEmpty()) {
                throw new InvalidArgumentException('Ya hay notas de crédito sobre este comprobante: solo puedes emitir una parcial.');
            }

            $lineas = match (true) {
                $total => $origen->detalles->map(fn ($d) => $this->copiaDe($d))->all(),
                $credito => $this->lineasDeCredito($origen, $items),
                default => $this->lineasDeDebito($items),
            };
            $totales = Calculo::totales($lineas);

            if ($credito && round($previas->sum('total') + $totales['total'], 2) > (float) $origen->total + 0.01) {
                throw new InvalidArgumentException('Las notas de crédito no pueden superar el total del comprobante.');
            }

            $serie = ($credito ? 'nota_credito_' : 'nota_debito_').($origen->tipo === Catalogos::FACTURA ? 'factura' : 'boleta');

            return $this->registrar($config, $serie, [
                'tipo' => $tipo,
                'nota_venta_id' => $origen->nota_venta_id,
                'comprobante_afectado_id' => $origen->id,
                'fecha_emision' => now()->toDateString(),
                'moneda' => $origen->moneda,
                'cliente_tipo_doc' => $origen->cliente_tipo_doc,
                'cliente_num_doc' => $origen->cliente_num_doc,
                'cliente_nombre' => $origen->cliente_nombre,
                'cliente_direccion' => $origen->cliente_direccion,
                'motivo_codigo' => $motivo,
                'motivo_descripcion' => trim((string) $descripcion) ?: $motivos[$motivo],
            ] + $totales, $lineas);
        });
    }

    /** Envía a SUNAT un comprobante pendiente (o que falló antes). */
    public function enviar(Comprobante $comprobante): Comprobante
    {
        $config = $this->configuracion->actual();
        $credenciales = $this->configuracion->credenciales($config, $comprobante->entorno);
        $xml = $this->xmlDe($comprobante);

        // Se reserva antes de salir a la red: un doble clic no envía dos veces.
        $reservado = Comprobante::whereKey($comprobante->id)
            ->where(fn ($q) => $q->whereIn('estado', ['pendiente', 'error'])
                ->orWhere(fn ($q) => $q->where('estado', 'enviando')
                    ->where('updated_at', '<', now()->subMinutes(self::ENVIO_COLGADO))))
            ->update(['estado' => 'enviando', 'updated_at' => now()]);

        if (! $reservado) {
            throw new InvalidArgumentException('Este comprobante ya fue enviado o se está enviando.');
        }

        $respuesta = $this->sunat->enviar($xml, $credenciales, $comprobante->entorno);

        $cdr = null;
        if ($respuesta->cdr) {
            $cdr = $this->carpeta($comprobante)."/R-{$comprobante->nombre_archivo}.zip";
            Storage::disk('local')->put($cdr, $respuesta->cdr);
        }

        $comprobante->refresh()->update([
            'estado' => $respuesta->estado,
            'sunat_codigo' => $respuesta->codigo,
            'sunat_mensaje' => $respuesta->mensaje,
            'sunat_notas' => $respuesta->notas,
            'cdr_path' => $cdr ?? $comprobante->cdr_path,
            'enviado_at' => now(),
        ]);

        $this->anularVentaSiCorresponde($comprobante);

        return $comprobante->fresh(['detalles', 'afectado']);
    }

    /** La boleta o factura que hoy ampara una venta (las rechazadas no cuentan). */
    public function vigenteDe(NotaVenta $venta, ?string $entorno = null): ?Comprobante
    {
        return $this->vigenteEntre(Comprobante::where('nota_venta_id', $venta->id)->get(), $entorno);
    }

    /** Lo mismo, sobre comprobantes ya cargados. */
    public function vigenteEntre(Collection $comprobantes, ?string $entorno = null): ?Comprobante
    {
        $candidatos = $comprobantes
            ->whereIn('tipo', [Catalogos::FACTURA, Catalogos::BOLETA])
            ->where('estado', '!=', 'rechazado')
            ->sortByDesc('id');

        // Sin comprobantes no hace falta ni la empresa configurada.
        if ($candidatos->isEmpty()) {
            return null;
        }

        $entorno ??= $this->configuracion->actual()->entorno;

        // Un comprobante real manda siempre; uno de prueba, solo mientras se prueba.
        return $candidatos->first(fn (Comprobante $c) => $c->entorno === 'produccion' || $c->entorno === $entorno);
    }

    public function xmlDe(Comprobante $comprobante): string
    {
        return ($comprobante->xml_path ? Storage::disk('local')->get($comprobante->xml_path) : null)
            ?? throw new InvalidArgumentException('No se encontró el XML del comprobante.');
    }

    /* ------------------------------------------------------------------ */

    /** Numera, guarda, firma y archiva el XML. Se llama dentro de una transacción. */
    private function registrar(ConfiguracionFacturacion $config, string $tipoSerie, array $datos, array $lineas): Comprobante
    {
        if ($datos['total'] <= 0) {
            throw new InvalidArgumentException('El comprobante no puede salir en cero.');
        }

        $serie = SerieDocumento::lockForUpdate()->find($this->configuracion->serie($tipoSerie)->id);

        // Se salta los números ya usados en este entorno (p. ej. si se bajó el contador).
        do {
            $serie->numero_actual++;
        } while (Comprobante::where([
            'entorno' => $config->entorno,
            'tipo' => $datos['tipo'],
            'serie' => $serie->serie,
            'numero' => $serie->numero_actual,
        ])->exists());
        $serie->save();

        $comprobante = Comprobante::create($datos + [
            'serie' => $serie->serie,
            'numero' => $serie->numero_actual,
            'entorno' => $config->entorno,
            'estado' => 'pendiente',
            'usuario_id' => auth()->id(),
        ]);
        $comprobante->detalles()->createMany($lineas);

        $xml = $this->sunat->firmar(
            $this->greenter->armar($comprobante->load('detalles', 'afectado'), $config),
            $config->certificado,
        );

        $nombre = "{$config->empresa->ruc}-{$comprobante->tipo}-{$comprobante->serie}-{$comprobante->numero}";
        $ruta = $this->carpeta($comprobante)."/{$nombre}.xml";
        Storage::disk('local')->put($ruta, $xml);

        $comprobante->update([
            'nombre_archivo' => $nombre,
            'xml_path' => $ruta,
            'hash' => $this->resumenDe($xml),
        ]);

        return $comprobante;
    }

    private function carpeta(Comprobante $comprobante): string
    {
        return "facturacion/{$comprobante->entorno}/{$comprobante->fecha_emision->format('Y/m')}";
    }

    /** El valor resumen (DigestValue) de la firma, que va impreso y en el QR. */
    private function resumenDe(string $xml): ?string
    {
        return preg_match('/<(?:ds:)?DigestValue>([^<]+)</', $xml, $m) ? $m[1] : null;
    }

    private function lineasDeVenta(NotaVenta $venta): array
    {
        return $venta->detalles->map(function ($detalle) {
            $presentacion = $detalle->presentacion;
            $producto = $presentacion?->producto;
            $cantidad = (float) $detalle->cantidad;

            if (! $producto) {
                throw new InvalidArgumentException('Un producto de la venta ya no existe.');
            }
            if ((float) $detalle->subtotal <= 0) {
                throw new InvalidArgumentException("\"{$producto->nombre}\" va en cero: las entregas gratuitas no se facturan desde aquí.");
            }

            // Solo la unidad base tiene unidad de medida propia; un saco o una caja se cuentan como unidades.
            $abreviatura = strtolower((string) $producto->unidadBase?->abreviatura);
            $esBase = abs((float) $presentacion->factor_conversion - 1) < 0.0001;

            return [
                'producto_presentacion_id' => $presentacion->id,
                'codigo' => $producto->codigo,
                'descripcion' => trim($producto->nombre.($esBase ? '' : " - {$presentacion->nombre}")),
                'unidad' => $esBase ? (Catalogos::UNIDADES[$abreviatura] ?? 'NIU') : 'NIU',
            ] + Calculo::linea($cantidad, (float) $detalle->subtotal, $producto->afectacion_igv ?: 'gravado');
        })->all();
    }

    private function datosCliente(NotaVenta $venta, string $tipo): array
    {
        $cliente = $venta->cliente;
        $tipoDoc = Catalogos::DOCUMENTOS_IDENTIDAD[strtoupper((string) $cliente?->tipo_documento)] ?? null;
        $numero = trim((string) $cliente?->numero_documento);

        $valido = match ($tipoDoc) {
            '6' => (bool) preg_match('/^\d{11}$/', $numero),
            '1' => (bool) preg_match('/^\d{8}$/', $numero) && $numero !== '00000000',
            null => false,
            default => $numero !== '',
        };

        if ($tipo === Catalogos::FACTURA) {
            if ($tipoDoc !== '6' || ! $valido) {
                throw new InvalidArgumentException('La factura necesita un cliente con RUC de 11 dígitos.');
            }
        } elseif (! $valido) {
            if ((float) $venta->total > Catalogos::BOLETA_MAXIMO_SIN_IDENTIFICAR) {
                throw new InvalidArgumentException('Una boleta de más de S/ 700 necesita un cliente con su documento.');
            }

            return [
                'cliente_tipo_doc' => '1',
                'cliente_num_doc' => '00000000',
                'cliente_nombre' => $cliente?->nombre ?: 'CLIENTES VARIOS',
                'cliente_direccion' => $cliente?->direccion,
            ];
        }

        return [
            'cliente_tipo_doc' => $tipoDoc,
            'cliente_num_doc' => $numero,
            'cliente_nombre' => $cliente->nombre,
            'cliente_direccion' => $cliente->direccion,
        ];
    }

    private function copiaDe($detalle): array
    {
        return $detalle->only([
            'producto_presentacion_id', 'codigo', 'descripcion', 'unidad', 'cantidad',
            'afectacion', 'precio_unitario', 'valor_unitario', 'valor_venta', 'igv', 'total',
        ]);
    }

    private function lineasDeCredito(Comprobante $origen, array $items): array
    {
        if ($items === []) {
            throw new InvalidArgumentException('Indica qué ítems corrige la nota.');
        }

        return array_map(function (array $item) use ($origen) {
            $original = $origen->detalles->firstWhere('id', (int) $item['detalle_id'])
                ?? throw new InvalidArgumentException('Un ítem no pertenece al comprobante.');
            $cantidad = (float) $item['cantidad'];
            $precio = (float) $item['precio_unitario'];

            if ($cantidad <= 0 || $cantidad > (float) $original->cantidad + 0.001) {
                throw new InvalidArgumentException("La cantidad de \"{$original->descripcion}\" supera la del comprobante.");
            }
            if ($precio <= 0 || $precio > $original->precio_unitario + 0.005) {
                throw new InvalidArgumentException("El importe unitario de \"{$original->descripcion}\" supera el del comprobante.");
            }

            return [
                'producto_presentacion_id' => $original->producto_presentacion_id,
                'codigo' => $original->codigo,
                'descripcion' => $original->descripcion,
                'unidad' => $original->unidad,
            ] + Calculo::linea($cantidad, min($cantidad * $precio, (float) $original->total), $original->afectacion);
        }, array_values($items));
    }

    private function lineasDeDebito(array $items): array
    {
        if ($items === []) {
            throw new InvalidArgumentException('Indica el concepto y el monto de la nota.');
        }

        return array_map(function (array $item) {
            $monto = (float) ($item['monto'] ?? 0);
            $descripcion = trim((string) ($item['descripcion'] ?? ''));

            if ($descripcion === '' || $monto <= 0) {
                throw new InvalidArgumentException('Cada concepto lleva descripción y un monto mayor a cero.');
            }

            return [
                'producto_presentacion_id' => null,
                'codigo' => null,
                'descripcion' => $descripcion,
                'unidad' => 'ZZ', // servicio
            ] + Calculo::linea(1, $monto, $item['afectacion'] ?? 'gravado');
        }, array_values($items));
    }

    /** Una nota de crédito total aceptada deshace la venta: stock, caja y deuda. */
    private function anularVentaSiCorresponde(Comprobante $nota): void
    {
        if ($nota->tipo !== Catalogos::NOTA_CREDITO
            || ! $nota->estaAceptado()
            || ! in_array($nota->motivo_codigo, Catalogos::MOTIVOS_CREDITO_TOTALES, true)) {
            return;
        }

        $venta = $nota->notaVenta;

        if ($venta?->estado === 'emitida') {
            // Se pide aquí y no en el constructor: NotaVentaService depende de esta clase.
            app(NotaVentaService::class)->anular(
                $venta,
                "Nota de crédito {$nota->documento}: {$nota->motivo_descripcion}",
                porNotaCredito: true,
            );
        }
    }
}
