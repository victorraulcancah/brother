<?php

namespace App\Services\Asistente;

/**
 * Quien conversa con el modelo. Es una interfaz para que las pruebas no salgan
 * a la red: la implementación real es ConversadorClaude.
 */
interface Conversador
{
    /**
     * Hace la conversación, llamando a las herramientas cuando el modelo lo pida.
     *
     * @param  array<int, array{type: string, text: string, cacheControl?: array}>  $sistema
     * @param  array<int, array{role: string, content: string}>  $mensajes
     * @param  callable(string, array): string  $usar  ejecuta una herramienta y devuelve su resultado
     * @return array{texto: string, consultas: string[]}
     */
    public function conversar(array $sistema, array $mensajes, array $herramientas, callable $usar): array;
}
