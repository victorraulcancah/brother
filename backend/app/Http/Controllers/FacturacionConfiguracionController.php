<?php

namespace App\Http\Controllers;

use App\Services\Facturacion\Catalogos;
use App\Services\Facturacion\Certificado;
use App\Services\Facturacion\ConfiguracionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use InvalidArgumentException;

class FacturacionConfiguracionController extends Controller
{
    public function __construct(
        protected ConfiguracionService $configuracion,
        protected Certificado $certificado,
    ) {}

    public function show(): JsonResponse
    {
        try {
            return $this->respuesta();
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
    }

    public function update(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'entorno' => 'required|in:beta,produccion',
            'ubigeo' => 'nullable|digits:6',
            'usuario_sol' => 'nullable|string|max:50',
            'clave_sol' => 'nullable|string|max:100',
            'gre_client_id' => 'nullable|string|max:100',
            'gre_client_secret' => 'nullable|string|max:200',
            'certificado' => 'nullable|file|max:512',
            'certificado_clave' => 'nullable|string|max:100',
            'series' => 'array',
            'series.*.tipo' => ['required', Rule::in(array_keys(Catalogos::SERIES))],
            'series.*.serie' => 'required|string|size:4',
            'series.*.numero_actual' => 'required|integer|min:0|max:99999999',
        ]);

        try {
            DB::transaction(function () use ($request, $datos) {
                $config = $this->configuracion->actual();
                $config->fill([
                    'entorno' => $datos['entorno'],
                    'ubigeo' => $datos['ubigeo'] ?? null,
                    'usuario_sol' => $datos['usuario_sol'] ?? null,
                    'gre_client_id' => $datos['gre_client_id'] ?? null,
                ]);

                if (! empty($datos['gre_client_secret'])) {
                    $config->gre_client_secret = $datos['gre_client_secret'];
                }

                // La clave solo se reemplaza cuando se escribe una nueva.
                if (! empty($datos['clave_sol'])) {
                    $config->clave_sol = $datos['clave_sol'];
                }

                if ($archivo = $request->file('certificado')) {
                    $leido = $this->certificado->leer($archivo->get(), $datos['certificado_clave'] ?? null);
                    $config->fill([
                        'certificado' => $leido['pem'],
                        'certificado_titular' => $leido['titular'],
                        'certificado_rucs' => implode(', ', $leido['rucs']) ?: null,
                        'certificado_vence' => $leido['vence'],
                    ]);
                }

                $config->save();

                foreach ($datos['series'] ?? [] as $serie) {
                    $this->configuracion->guardarSerie($serie['tipo'], $serie['serie'], (int) $serie['numero_actual']);
                }
            });

            return $this->respuesta();
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
    }

    private function respuesta(): JsonResponse
    {
        $config = $this->configuracion->actual();
        $empresa = $config->empresa;
        $advertencias = [];

        if ($config->certificado_rucs && ! str_contains($config->certificado_rucs, $empresa->ruc)) {
            $advertencias[] = "El certificado es del RUC {$config->certificado_rucs} y la empresa es {$empresa->ruc}: SUNAT rechazará los comprobantes.";
        }
        $vacios = collect(['direccion' => 'dirección', 'departamento' => 'departamento', 'provincia' => 'provincia', 'distrito' => 'distrito'])
            ->filter(fn (string $nombre, string $campo) => ! $empresa->{$campo});
        if ($vacios->isNotEmpty()) {
            $advertencias[] = 'En Datos de la empresa falta (saldrá en blanco en los comprobantes): '.$vacios->join(', ', ' y ').'.';
        }

        return response()->json([
            'empresa' => $empresa->only(['ruc', 'razon_social', 'direccion']),
            'entorno' => $config->entorno,
            'ubigeo' => $config->ubigeo,
            'usuario_sol' => $config->usuario_sol,
            'tiene_clave' => (bool) $config->getRawOriginal('clave_sol'),
            'gre_client_id' => $config->gre_client_id,
            'tiene_gre_secret' => (bool) $config->getRawOriginal('gre_client_secret'),
            'pendientes_guias' => app(\App\Services\Facturacion\GuiaRemisionService::class)->pendientes($config),
            'certificado' => $config->getRawOriginal('certificado') ? [
                'titular' => $config->certificado_titular,
                'rucs' => $config->certificado_rucs,
                'vence' => $config->certificado_vence?->toDateString(),
            ] : null,
            'series' => $this->configuracion->series(),
            'pendientes' => $this->configuracion->pendientes($config),
            'advertencias' => $advertencias,
        ]);
    }
}
