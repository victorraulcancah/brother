<?php

namespace App\Support;

use Illuminate\Support\Facades\Cache;

/**
 * Los 1 892 distritos del Perú con su código de ubigeo (INEI), para elegir el
 * punto de partida y de llegada de una guía por nombre.
 */
final class Ubigeos
{
    /** @return array<int, array{codigo: string, distrito: string, provincia: string, departamento: string}> */
    public static function todos(): array
    {
        return Cache::rememberForever('ubigeos:v1', fn () => json_decode(
            file_get_contents(database_path('data/ubigeos.json')),
            true,
        ));
    }

    public static function existe(?string $codigo): bool
    {
        return self::de($codigo) !== null;
    }

    /** "Miraflores, Lima, Lima" */
    public static function nombre(?string $codigo): ?string
    {
        $u = self::de($codigo);

        return $u ? "{$u['distrito']}, {$u['provincia']}, {$u['departamento']}" : null;
    }

    private static function de(?string $codigo): ?array
    {
        static $porCodigo = null;
        $porCodigo ??= array_column(self::todos(), null, 'codigo');

        return $porCodigo[(string) $codigo] ?? null;
    }
}
