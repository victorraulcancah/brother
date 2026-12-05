<?php

namespace App\Events;

use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * Algo cambió en el negocio. No lleva datos: dice qué áreas se tocaron y cada
 * pantalla abierta decide si le interesa y vuelve a pedir lo suyo.
 */
class NegocioActualizado implements ShouldBroadcastNow
{
    use Dispatchable;

    /** @param string[] $areas p. ej. ventas, comprobantes, stock */
    public function __construct(public array $areas) {}

    /** @return PrivateChannel[] */
    public function broadcastOn(): array
    {
        return [new PrivateChannel('negocio')];
    }

    public function broadcastAs(): string
    {
        return 'actualizado';
    }
}
