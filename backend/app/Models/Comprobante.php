<?php

namespace App\Models;

use App\Services\Facturacion\Catalogos;
use Illuminate\Database\Eloquent\Model;

class Comprobante extends Model
{
    /** Estados en los que el comprobante ya no ampara nada. */
    public const SIN_VALOR = ['rechazado', 'anulado'];

    /** Plazo para dar de baja, en días calendario. */
    public const DIAS_PARA_BAJA = 7;

    protected $table = 'comprobantes';

    protected $guarded = ['id'];

    protected $appends = ['documento', 'tipo_nombre', 'tiene_cdr', 'editable', 'baja_hasta'];

    protected $hidden = ['xml_path', 'cdr_path'];

    protected function casts(): array
    {
        return [
            'numero' => 'integer',
            'fecha_emision' => 'date:Y-m-d',
            'fecha_vencimiento' => 'date:Y-m-d',
            'enviado_at' => 'datetime',
            'sunat_notas' => 'array',
            'op_gravadas' => 'decimal:2',
            'op_exoneradas' => 'decimal:2',
            'op_inafectas' => 'decimal:2',
            'igv' => 'decimal:2',
            'total' => 'decimal:2',
        ];
    }

    /** Serie y número como se imprimen: F001-12. */
    public function getDocumentoAttribute(): string
    {
        return "{$this->serie}-{$this->numero}";
    }

    public function getTipoNombreAttribute(): string
    {
        return Catalogos::TIPOS[$this->tipo] ?? $this->tipo;
    }

    public function getTieneCdrAttribute(): bool
    {
        return (bool) $this->cdr_path;
    }

    public function getEditableAttribute(): bool
    {
        return $this->seEdita();
    }

    /**
     * Mientras SUNAT no lo tenga se puede corregir: no se envió, o el envío
     * falló. El código 1033 dice que ya lo tenía registrado.
     */
    public function seEdita(): bool
    {
        return in_array($this->estado, ['pendiente', 'error'], true) && $this->sunat_codigo !== '1033';
    }

    /** SUNAT lo recibió y lo dio por válido (con o sin observaciones). */
    public function estaAceptado(): bool
    {
        return in_array($this->estado, ['aceptado', 'observado'], true);
    }

    /** Las boletas y sus notas se anulan en el resumen diario. */
    public function esDeBoleta(): bool
    {
        return str_starts_with((string) $this->serie, 'B');
    }

    /**
     * Último día para darlo de baja: se cuenta desde que SUNAT lo aceptó (en las
     * boletas, desde su emisión). Null si no está aceptado.
     */
    public function getBajaHastaAttribute(): ?string
    {
        if (! $this->estaAceptado()) {
            return null;
        }

        $desde = $this->esDeBoleta() ? $this->fecha_emision : ($this->enviado_at ?? $this->fecha_emision);

        return $desde?->copy()->addDays(self::DIAS_PARA_BAJA)->toDateString();
    }

    public function bajaEnCurso(): bool
    {
        return $this->bajas()->whereIn('estado', Baja::EN_CURSO)->exists();
    }

    public function bajas()
    {
        return $this->hasMany(Baja::class);
    }

    public function ultimaBaja()
    {
        return $this->hasOne(Baja::class)->latestOfMany();
    }

    public function detalles()
    {
        return $this->hasMany(ComprobanteDetalle::class);
    }

    public function notaVenta()
    {
        return $this->belongsTo(NotaVenta::class);
    }

    public function afectado()
    {
        return $this->belongsTo(self::class, 'comprobante_afectado_id');
    }

    public function notas()
    {
        return $this->hasMany(self::class, 'comprobante_afectado_id');
    }
}
