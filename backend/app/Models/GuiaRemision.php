<?php

namespace App\Models;

use App\Services\Facturacion\Catalogos;
use Illuminate\Database\Eloquent\Model;

/** Guía de remisión electrónica del remitente. */
class GuiaRemision extends Model
{
    /** Todavía sin respuesta definitiva de SUNAT. */
    public const EN_CURSO = ['enviando', 'en_proceso'];

    protected $table = 'guias_remision';

    protected $guarded = ['id'];

    protected $appends = ['documento', 'motivo_nombre', 'tiene_cdr', 'editable'];

    protected $hidden = ['xml_path', 'cdr_path'];

    protected function casts(): array
    {
        return [
            'numero' => 'integer',
            'numero_bultos' => 'integer',
            'fecha_emision' => 'date:Y-m-d',
            'fecha_traslado' => 'date:Y-m-d',
            'peso_bruto' => 'decimal:3',
            'enviado_at' => 'datetime',
            'sunat_notas' => 'array',
        ];
    }

    public function getDocumentoAttribute(): string
    {
        return "{$this->serie}-{$this->numero}";
    }

    public function getMotivoNombreAttribute(): string
    {
        return $this->motivo_descripcion ?: (Catalogos::MOTIVOS_TRASLADO[$this->motivo_codigo] ?? $this->motivo_codigo);
    }

    public function getTieneCdrAttribute(): bool
    {
        return (bool) $this->cdr_path;
    }

    public function getEditableAttribute(): bool
    {
        return $this->seEdita();
    }

    /** Mientras SUNAT no la tenga se puede corregir. */
    public function seEdita(): bool
    {
        return in_array($this->estado, ['pendiente', 'error'], true) && ! $this->ticket;
    }

    public function estaAceptada(): bool
    {
        return in_array($this->estado, ['aceptado', 'observado'], true);
    }

    public function detalles()
    {
        return $this->hasMany(GuiaRemisionDetalle::class);
    }

    public function notaVenta()
    {
        return $this->belongsTo(NotaVenta::class);
    }

    public function comprobante()
    {
        return $this->belongsTo(Comprobante::class);
    }

    public function transferencia()
    {
        return $this->belongsTo(Transferencia::class);
    }
}
