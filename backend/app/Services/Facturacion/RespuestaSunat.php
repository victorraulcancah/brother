<?php

namespace App\Services\Facturacion;

/**
 * Resultado de un envío.
 *
 * Que haya CDR no significa que SUNAT aceptó: el código dice qué pasó.
 * 0 aceptado · 2000-3999 rechazado · 4000 o más aceptado con observaciones.
 * Sin CDR ni código de rechazo es un error (de conexión o del servicio) y se
 * puede volver a enviar. Las bajas responden primero con un ticket.
 */
final class RespuestaSunat
{
    public function __construct(
        public readonly string $estado,
        public readonly ?string $codigo = null,
        public readonly ?string $mensaje = null,
        public readonly array $notas = [],
        public readonly ?string $cdr = null,
        public readonly ?string $ticket = null,
        /** En las guías, el enlace del QR que SUNAT pone en la constancia. */
        public readonly ?string $referencia = null,
    ) {}

    /** SUNAT lo recibió y todavía lo procesa. */
    public static function enProceso(string $ticket): self
    {
        return new self('en_proceso', mensaje: 'SUNAT todavía lo está procesando.', ticket: $ticket);
    }

    public static function conCdr(string $codigo, ?string $mensaje, array $notas, string $cdr, ?string $referencia = null): self
    {
        $estado = match (true) {
            self::esRechazo($codigo) => 'rechazado',
            ! is_numeric($codigo) => 'error',
            (int) $codigo === 0 => $notas === [] ? 'aceptado' : 'observado',
            (int) $codigo >= 4000 => 'observado',
            default => 'error',
        };

        return new self($estado, $codigo, $mensaje, $notas, $cdr, referencia: $referencia);
    }

    public static function fallo(?string $codigo, ?string $mensaje): self
    {
        return new self(self::esRechazo((string) $codigo) ? 'rechazado' : 'error', $codigo, $mensaje);
    }

    private static function esRechazo(string $codigo): bool
    {
        return is_numeric($codigo) && (int) $codigo >= 2000 && (int) $codigo <= 3999;
    }
}
