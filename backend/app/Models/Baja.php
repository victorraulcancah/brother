<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Una comunicación de baja (o el resumen diario que anula boletas). */
class Baja extends Model
{
    /** Todavía sin respuesta definitiva de SUNAT. */
    public const EN_CURSO = ['pendiente', 'enviando', 'en_proceso', 'error'];

    protected $table = 'bajas';

    protected $guarded = ['id'];

    protected $hidden = ['xml_path', 'cdr_path'];

    protected function casts(): array
    {
        return [
            'fecha_comunicacion' => 'date:Y-m-d',
            'correlativo' => 'integer',
            'anular_venta' => 'boolean',
        ];
    }

    public function enCurso(): bool
    {
        return in_array($this->estado, self::EN_CURSO, true);
    }

    public function comprobante()
    {
        return $this->belongsTo(Comprobante::class);
    }
}
