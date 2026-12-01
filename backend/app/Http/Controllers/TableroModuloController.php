<?php

namespace App\Http\Controllers;

use App\Services\Tablero\Modulos;
use App\Services\Tablero\Periodo;
use Illuminate\Http\Request;

/** El tablero de cada módulo del menú. */
class TableroModuloController extends Controller
{
    private const MODULOS = [
        'ventas' => Modulos\Ventas::class,
        'catalogo' => Modulos\Catalogo::class,
        'compras' => Modulos\Compras::class,
        'inventario' => Modulos\Inventario::class,
        'tesoreria' => Modulos\Tesoreria::class,
        'reportes' => Modulos\Reportes::class,
        'gestion' => Modulos\Gestion::class,
    ];

    public function show(Request $request, string $modulo)
    {
        abort_unless(isset(self::MODULOS[$modulo]), 404);

        $periodo = Periodo::de($request->integer('dias', 30));
        $clase = self::MODULOS[$modulo];
        $tablero = new $clase($periodo);

        return response()->json([
            'rango' => $periodo->paraLaWeb(),
            'indicadores' => $tablero->indicadores(),
            'graficos' => $tablero->graficos(),
        ] + $tablero->extra());
    }

    /** El de Gestión habla de usuarios y de la empresa: su ruta es solo para administradores. */
    public function gestion(Request $request)
    {
        return $this->show($request, 'gestion');
    }
}
