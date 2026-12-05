<?php

namespace App\Services\Asistente;

use Anthropic\Client;
use Anthropic\Core\Exceptions\APIConnectionException;
use Anthropic\Core\Exceptions\APIStatusException;
use Anthropic\Core\Exceptions\AuthenticationException;
use Anthropic\Core\Exceptions\RateLimitException;
use RuntimeException;

/** La conversación con Claude por la API de Anthropic, con el ciclo de herramientas. */
class ConversadorClaude implements Conversador
{
    public function conversar(array $sistema, array $mensajes, array $herramientas, callable $usar): array
    {
        $cliente = new Client(apiKey: config('asistente.clave') ?: null);
        $consultas = [];

        try {
            for ($vuelta = 0; ; $vuelta++) {
                $respuesta = $cliente->beta->messages->create(
                    model: config('asistente.modelo'),
                    maxTokens: config('asistente.max_tokens'),
                    system: $sistema,
                    tools: $herramientas,
                    messages: $mensajes,
                    outputConfig: ['effort' => config('asistente.esfuerzo')],
                    // Si el modelo declina por política, la API reintenta sola con otro.
                    fallbacks: 'default',
                    betas: ['server-side-fallback-2026-07-01'],
                );

                if ($respuesta->stopReason !== 'tool_use' || $vuelta >= config('asistente.max_consultas')) {
                    break;
                }

                $resultados = [];
                foreach ($respuesta->content as $bloque) {
                    if ($bloque->type !== 'tool_use') {
                        continue;
                    }
                    $consultas[] = $bloque->name;
                    try {
                        $contenido = $usar($bloque->name, (array) $bloque->input);
                        $resultados[] = ['type' => 'tool_result', 'toolUseID' => $bloque->id, 'content' => $contenido];
                    } catch (\Throwable $e) {
                        $resultados[] = ['type' => 'tool_result', 'toolUseID' => $bloque->id, 'content' => 'Error: '.$e->getMessage(), 'isError' => true];
                    }
                }

                // Todo lo que respondió (no solo el texto) vuelve tal cual, y los resultados juntos.
                $mensajes[] = ['role' => 'assistant', 'content' => $respuesta->content];
                $mensajes[] = ['role' => 'user', 'content' => $resultados];
            }
        } catch (AuthenticationException) {
            throw new RuntimeException('La clave de Anthropic no es válida: revisa ANTHROPIC_API_KEY en el .env.');
        } catch (RateLimitException) {
            throw new RuntimeException('Hay demasiadas consultas al asistente en este momento: intenta en un minuto.');
        } catch (APIConnectionException) {
            throw new RuntimeException('No se pudo conectar con el asistente: revisa la conexión a internet.');
        } catch (APIStatusException $e) {
            throw new RuntimeException('El asistente no pudo responder ('.$e->getMessage().').');
        }

        if ($respuesta->stopReason === 'refusal') {
            return ['texto' => 'No puedo ayudarte con eso. Pregúntame por el uso del sistema o por los datos del negocio.', 'consultas' => $consultas];
        }

        $texto = collect($respuesta->content)
            ->filter(fn ($bloque) => $bloque->type === 'text')
            ->map(fn ($bloque) => $bloque->text)
            ->implode("\n\n");

        return ['texto' => trim($texto) ?: 'No encontré una respuesta. ¿Puedes preguntarlo de otra forma?', 'consultas' => $consultas];
    }
}
