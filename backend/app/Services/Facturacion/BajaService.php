<?php

namespace App\Services\Facturacion;

use App\Models\Baja;
use App\Models\Comprobante;
use App\Services\NotaVentaService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use InvalidArgumentException;

/**
 * Dar de baja lo que SUNAT ya aceptó. Las facturas (y sus notas) van en una
 * comunicación de baja; las boletas (y las suyas), en un resumen diario que las
 * marca como anuladas. SUNAT responde primero un ticket y después el resultado.
 */
class BajaService
{
    /** Minutos tras los que un envío que no terminó se puede reintentar. */
    private const ENVIO_COLGADO = 5;

    public function __construct(
        protected ConfiguracionService $configuracion,
        protected DocumentoGreenter $greenter,
        protected SunatGateway $sunat,
        protected NotaVentaService $ventas,
    ) {}

    /** Por qué no se puede dar de baja; null si se puede. */
    public function impedimento(Comprobante $comprobante): ?string
    {
        if (! $comprobante->estaAceptado()) {
            return 'Solo se da de baja lo que SUNAT ya aceptó. Si todavía no se envió, edítalo.';
        }
        if ($comprobante->bajaEnCurso()) {
            return 'Ya hay una baja en curso: consulta su estado.';
        }

        $hasta = $comprobante->baja_hasta;

        if (! $hasta || $hasta < today()->toDateString()) {
            return 'Ya venció el plazo de '.Comprobante::DIAS_PARA_BAJA.' días: corrígelo con una nota de crédito.';
        }
        if ($comprobante->tipo === Catalogos::NOTA_CREDITO
            && in_array($comprobante->motivo_codigo, Catalogos::MOTIVOS_CREDITO_TOTALES, true)) {
            return 'Esta nota de crédito ya anuló la venta: no se puede dar de baja.';
        }
        if ($comprobante->notas()->whereNotIn('estado', Comprobante::SIN_VALOR)->exists()) {
            return 'Tiene notas emitidas: dalas de baja primero.';
        }

        return null;
    }

    /**
     * Arma, firma y envía la baja.
     *
     * @param  bool  $anularVenta  deshacer también la venta cuando SUNAT la acepte
     */
    public function comunicar(Comprobante $comprobante, string $motivo, bool $anularVenta = false): Baja
    {
        $config = $this->configuracion->paraEmitir();

        $baja = DB::transaction(function () use ($comprobante, $motivo, $anularVenta, $config) {
            // Bloqueado: dos pedidos a la vez no comunican dos bajas.
            $comprobante = Comprobante::lockForUpdate()->findOrFail($comprobante->id);

            if ($impedimento = $this->impedimento($comprobante)) {
                throw new InvalidArgumentException($impedimento);
            }

            $tipo = $comprobante->esDeBoleta() ? 'RC' : 'RA';
            $hoy = today();
            $correlativo = 1 + (int) Baja::where('entorno', $comprobante->entorno)
                ->where('tipo', $tipo)
                ->whereDate('fecha_comunicacion', $hoy->toDateString())
                ->lockForUpdate()
                ->max('correlativo');

            $baja = new Baja([
                'comprobante_id' => $comprobante->id,
                'entorno' => $comprobante->entorno,
                'tipo' => $tipo,
                'fecha_comunicacion' => $hoy->toDateString(),
                'correlativo' => $correlativo,
                'identificador' => "{$tipo}-{$hoy->format('Ymd')}-{$correlativo}",
                'motivo' => $motivo,
                'anular_venta' => $anularVenta && in_array($comprobante->tipo, [Catalogos::FACTURA, Catalogos::BOLETA], true),
                'estado' => 'pendiente',
                'usuario_id' => auth()->id(),
            ]);

            $xml = $this->sunat->firmar($this->greenter->baja($baja, $comprobante, $config), $config->certificado);
            $baja->xml_path = $this->carpeta($baja)."/{$config->empresa->ruc}-{$baja->identificador}.xml";
            Storage::disk('local')->put($baja->xml_path, $xml);
            $baja->save();

            return $baja;
        });

        return $this->enviar($baja);
    }

    /**
     * Lo que toque según dónde se quedó: enviarla, o preguntar por su ticket.
     */
    public function seguir(Baja $baja): Baja
    {
        if (! $baja->enCurso()) {
            throw new InvalidArgumentException('Esta baja ya tiene respuesta de SUNAT.');
        }

        return $baja->ticket ? $this->consultar($baja) : $this->enviar($baja);
    }

    private function enviar(Baja $baja): Baja
    {
        $credenciales = $this->credenciales($baja);
        $xml = Storage::disk('local')->get($baja->xml_path)
            ?? throw new InvalidArgumentException('No se encontró el XML de la baja.');

        // Se reserva antes de salir a la red: un doble clic no envía dos veces.
        $reservada = Baja::whereKey($baja->id)
            ->whereNull('ticket')
            ->where(fn ($q) => $q->whereIn('estado', ['pendiente', 'error'])
                ->orWhere(fn ($q) => $q->where('estado', 'enviando')
                    ->where('updated_at', '<', now()->subMinutes(self::ENVIO_COLGADO))))
            ->update(['estado' => 'enviando', 'updated_at' => now()]);

        if (! $reservada) {
            throw new InvalidArgumentException('Esta baja ya se está enviando.');
        }

        $respuesta = $this->sunat->enviarResumen($xml, $credenciales, $baja->entorno);

        $baja->refresh()->update([
            'estado' => $respuesta->ticket ? 'en_proceso' : $this->estadoDe($respuesta),
            'ticket' => $respuesta->ticket,
            'sunat_codigo' => $respuesta->codigo,
            'sunat_mensaje' => $respuesta->mensaje,
        ]);

        // SUNAT suele tener la respuesta enseguida: se pregunta una vez.
        return $respuesta->ticket ? $this->consultar($baja) : $baja->fresh();
    }

    private function consultar(Baja $baja): Baja
    {
        $respuesta = $this->sunat->consultarTicket($baja->ticket, $this->credenciales($baja), $baja->entorno);

        DB::transaction(function () use ($baja, $respuesta) {
            $baja = Baja::lockForUpdate()->findOrFail($baja->id);

            if (! $baja->enCurso()) {
                return;
            }

            $cdr = $baja->cdr_path;
            if ($respuesta->cdr) {
                $cdr = $this->carpeta($baja)."/R-{$baja->identificador}.zip";
                Storage::disk('local')->put($cdr, $respuesta->cdr);
            }

            $baja->update([
                'estado' => $this->estadoDe($respuesta),
                'sunat_codigo' => $respuesta->codigo,
                'sunat_mensaje' => $respuesta->mensaje,
                'cdr_path' => $cdr,
            ]);

            if ($baja->estado === 'aceptada') {
                $this->aplicar($baja);
            }
        });

        return $baja->fresh();
    }

    /** SUNAT la aceptó: el comprobante queda anulado y, si se pidió, la venta. */
    private function aplicar(Baja $baja): void
    {
        $comprobante = $baja->comprobante;
        $comprobante->update(['estado' => 'anulado']);
        $venta = $comprobante->notaVenta;

        if (! $baja->anular_venta || $venta?->estado !== 'emitida') {
            return;
        }

        try {
            $this->ventas->anular($venta, "Baja {$baja->identificador}: {$baja->motivo}");
        } catch (InvalidArgumentException $e) {
            // La baja ya es un hecho en SUNAT: se avisa y la venta se revisa a mano.
            $baja->update(['sunat_mensaje' => trim("{$baja->sunat_mensaje} La venta no se anuló: {$e->getMessage()}")]);
        }
    }

    private function estadoDe(RespuestaSunat $respuesta): string
    {
        return match ($respuesta->estado) {
            'aceptado', 'observado' => 'aceptada',
            'rechazado' => 'rechazada',
            'en_proceso' => 'en_proceso',
            default => 'error',
        };
    }

    private function credenciales(Baja $baja): array
    {
        return $this->configuracion->credenciales($this->configuracion->actual(), $baja->entorno);
    }

    private function carpeta(Baja $baja): string
    {
        return "facturacion/{$baja->entorno}/bajas/{$baja->fecha_comunicacion->format('Y/m')}";
    }
}
