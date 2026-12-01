<?php

namespace App\Models;

use App\Services\Facturacion\Catalogos;
use Illuminate\Database\Eloquent\Model;

class Comprobante extends Model
{
    protected $table = 'comprobantes';

    protected $guarded = ['id'];

    protected $appends = ['documento', 'tipo_nombre', 'tiene_cdr', 'editable'];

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
