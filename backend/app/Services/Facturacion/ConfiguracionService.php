<?php

namespace App\Services\Facturacion;

use App\Models\ConfiguracionFacturacion;
use App\Models\Empresa;
use App\Models\SerieDocumento;
use InvalidArgumentException;

/** La configuración de facturación de la empresa activa y sus series. */
class ConfiguracionService
{
    public function actual(): ConfiguracionFacturacion
    {
        $empresa = Empresa::activa()
            ?? throw new InvalidArgumentException('Registra la empresa antes de facturar.');

        return ConfiguracionFacturacion::firstOrNew(['empresa_id' => $empresa->id], ['entorno' => 'beta'])
            ->setRelation('empresa', $empresa);
    }

    /** La configuración, siempre que ya permita emitir. */
    public function paraEmitir(): ConfiguracionFacturacion
    {
        $config = $this->actual();
        $falta = $this->pendientes($config);

        if ($falta !== []) {
            throw new InvalidArgumentException('Antes de emitir, completa en Empresa › Facturación SUNAT: '.implode(', ', $falta).'.');
        }

        return $config;
    }

    /** @return string[] lo que falta para poder emitir. */
    public function pendientes(ConfiguracionFacturacion $config): array
    {
        $falta = [];
        $empresa = $config->empresa;

        if (! preg_match('/^\d{11}$/', (string) $empresa->ruc)) {
            $falta[] = 'el RUC de la empresa';
        }
        if (! preg_match('/^\d{6}$/', (string) $config->ubigeo)) {
            $falta[] = 'el ubigeo';
        }
        if (! $config->certificado) {
            $falta[] = 'el certificado digital';
        } elseif ($config->certificado_vence?->isPast()) {
            $falta[] = 'un certificado digital vigente';
        }
        if ($config->entorno === 'produccion' && (! $config->usuario_sol || ! $config->clave_sol)) {
            $falta[] = 'el usuario y la clave SOL';
        }

        return $falta;
    }

    /** @return array{ruc: string, usuario: string, clave: string} */
    public function credenciales(ConfiguracionFacturacion $config, string $entorno): array
    {
        if ($config->usuario_sol && $config->clave_sol) {
            // En pruebas, las claves reales no se mandan al servidor beta.
            if ($entorno === 'produccion') {
                return ['ruc' => $config->empresa->ruc, 'usuario' => $config->usuario_sol, 'clave' => $config->clave_sol];
            }
        } elseif ($entorno === 'produccion') {
            throw new InvalidArgumentException('Falta el usuario y la clave SOL.');
        }

        // Usuario de pruebas que publica SUNAT para su servidor beta.
        return ['ruc' => $config->empresa->ruc, 'usuario' => 'MODDATOS', 'clave' => 'moddatos'];
    }

    /** @return array<int, array{tipo: string, nombre: string, serie: string, numero_actual: int}> */
    public function series(): array
    {
        return collect(Catalogos::SERIES)->map(function (array $datos, string $tipo) {
            $serie = $this->serie($tipo);

            return ['tipo' => $tipo, 'nombre' => $datos[0], 'serie' => $serie->serie, 'numero_actual' => $serie->numero_actual];
        })->values()->all();
    }

    /** La serie en uso para un tipo de documento; se crea con la de partida. */
    public function serie(string $tipo): SerieDocumento
    {
        return SerieDocumento::where('tipo_documento', $tipo)->where('activo', true)->first()
            ?? SerieDocumento::firstOrCreate(
                ['tipo_documento' => $tipo, 'serie' => Catalogos::SERIES[$tipo][1]],
                ['numero_actual' => 0, 'activo' => true],
            );
    }

    /** Cambia la serie en uso y el último número emitido con ella. */
    public function guardarSerie(string $tipo, string $serie, int $numeroActual): void
    {
        $serie = strtoupper($serie);
        $letra = Catalogos::SERIES[$tipo][2];

        if (! preg_match('/^'.$letra.'[A-Z0-9]{3}$/', $serie)) {
            throw new InvalidArgumentException(
                Catalogos::SERIES[$tipo][0].": la serie tiene 4 caracteres y empieza con {$letra}."
            );
        }

        SerieDocumento::where('tipo_documento', $tipo)->where('serie', '!=', $serie)->update(['activo' => false]);
        SerieDocumento::updateOrCreate(
            ['tipo_documento' => $tipo, 'serie' => $serie],
            ['numero_actual' => $numeroActual, 'activo' => true],
        );
    }
}
