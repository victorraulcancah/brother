<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Datos para emitir comprobantes electrónicos. La clave SOL y el certificado se
 * guardan cifrados y nunca salen en las respuestas de la API.
 */
class ConfiguracionFacturacion extends Model
{
    protected $table = 'facturacion_configuraciones';

    protected $fillable = [
        'empresa_id',
        'entorno',
        'ubigeo',
        'usuario_sol',
        'clave_sol',
        'gre_client_id',
        'gre_client_secret',
        'certificado',
        'certificado_titular',
        'certificado_rucs',
        'certificado_vence',
    ];

    protected $hidden = ['clave_sol', 'gre_client_secret', 'certificado'];

    protected function casts(): array
    {
        return [
            'clave_sol' => 'encrypted',
            'gre_client_secret' => 'encrypted',
            'certificado' => 'encrypted',
            'certificado_vence' => 'date',
        ];
    }

    public function empresa()
    {
        return $this->belongsTo(Empresa::class);
    }
}
