<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class GuiaRemisionDetalle extends Model
{
    protected $table = 'guia_remision_detalles';

    protected $fillable = ['guia_remision_id', 'producto_presentacion_id', 'codigo', 'descripcion', 'unidad', 'cantidad'];

    protected function casts(): array
    {
        return ['cantidad' => 'decimal:3'];
    }
}
