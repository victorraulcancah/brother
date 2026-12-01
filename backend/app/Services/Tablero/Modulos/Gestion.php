<?php

namespace App\Services\Tablero\Modulos;

use App\Models\Almacen;
use App\Models\Caja;
use App\Models\Empresa;
use App\Models\NotaVenta;
use App\Models\SerieDocumento;
use App\Models\User;
use App\Services\Facturacion\ConfiguracionService;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;

class Gestion extends Modulo
{
    public function indicadores(): array
    {
        return [
            $this->indicador('Usuarios', User::count(), 'personas', vista: '/usuarios'),
            $this->indicador('Roles', Role::count(), 'escudo', vista: '/roles'),
            $this->indicador('Almacenes activos', Almacen::where('activo', true)->count(), 'almacen', vista: '/almacenes'),
            $this->indicador('Cajas activas', Caja::where('activo', true)->count(), 'caja', vista: '/cajas'),
        ];
    }

    public function graficos(): array
    {
        $usuarios = User::with('roles:id,name', 'caja:id,nombre')->latest('id')->get();
        $ventas = NotaVenta::with('vendedor:id,name')->where('estado', 'emitida')
            ->whereBetween('fecha_emision', $this->periodo->rango)->get(['id', 'vendedor_id', 'total']);

        return [
            $this->ranking('Ventas por usuario', $this->mayores(
                $ventas,
                fn ($v) => $v->vendedor?->name ?? 'Sin vendedor',
                fn ($v) => (float) $v->total,
                fn (Collection $g) => $this->plural($g->count(), 'venta', 'ventas'),
            ), 'dinero'),
            $this->anillo('Usuarios por rol', $usuarios->toBase()
                ->countBy(fn (User $u) => Str::ucfirst($u->roles->first()?->name ?? 'sin rol'))->sortDesc(), centro: 'Usuarios'),
            $this->lista('Facturación electrónica', $this->facturacion(), '/empresa', 'Sin empresa configurada'),
            $this->lista('Usuarios', $usuarios->toBase()->take(6)->map(fn (User $u) => [
                'nombre' => $u->name,
                'detalle' => $u->email,
                'nota' => $u->caja?->nombre ?? 'Sin caja',
                'tono' => $u->caja ? 'gris' : 'ambar',
            ]), '/usuarios', 'Sin usuarios'),
            $this->lista('Series de documentos', SerieDocumento::where('activo', true)->orderBy('tipo_documento')->limit(8)->get()
                ->toBase()
                ->map(fn (SerieDocumento $s) => [
                    'nombre' => Str::ucfirst(str_replace('_', ' ', $s->tipo_documento)),
                    'detalle' => $s->serie,
                    'nota' => 'Van '.$s->numero_actual,
                    'tono' => 'gris',
                ]), '/empresa', 'Sin series creadas', 2),
        ];
    }

    /** Si ya se puede emitir o qué falta. */
    private function facturacion(): Collection
    {
        if (! Empresa::activa()) {
            return collect();
        }

        $servicio = app(ConfiguracionService::class);
        $config = $servicio->actual();
        $falta = collect($servicio->pendientes($config))->map(fn (string $dato) => [
            'nombre' => Str::ucfirst(preg_replace('/^(el|la|un) /', '', $dato)),
            'detalle' => 'Falta para emitir',
            'nota' => 'Pendiente',
            'tono' => 'rojo',
        ]);

        return collect([[
            'nombre' => $config->entorno === 'produccion' ? 'Producción' : 'Modo pruebas',
            'detalle' => $falta->isEmpty() ? 'Todo listo para emitir' : 'Completa los datos de la empresa',
            'nota' => $falta->isEmpty() ? 'Listo' : 'Incompleto',
            'tono' => $falta->isEmpty() ? 'verde' : 'ambar',
        ]])->concat($falta);
    }
}
