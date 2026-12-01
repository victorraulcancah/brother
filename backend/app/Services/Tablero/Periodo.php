<?php

namespace App\Services\Tablero;

/** Los últimos N días y los N de antes, para comparar. */
final class Periodo
{
    private const OPCIONES = [7, 30, 90, 365];

    /**
     * @param  array{0: string, 1: string}  $rango
     * @param  array{0: string, 1: string}  $anterior
     */
    private function __construct(
        public readonly int $dias,
        public readonly array $rango,
        public readonly array $anterior,
    ) {}

    public static function de(int $dias): self
    {
        $dias = in_array($dias, self::OPCIONES, true) ? $dias : 30;
        $desde = now()->subDays($dias - 1)->startOfDay();

        // Hasta el final del último día: la fecha puede venir guardada con hora.
        return new self(
            $dias,
            [$desde->toDateString(), now()->endOfDay()->toDateTimeString()],
            [$desde->copy()->subDays($dias)->toDateString(), $desde->copy()->subDay()->endOfDay()->toDateTimeString()],
        );
    }

    public function paraLaWeb(): array
    {
        return ['desde' => $this->rango[0], 'hasta' => substr($this->rango[1], 0, 10), 'dias' => $this->dias];
    }
}
