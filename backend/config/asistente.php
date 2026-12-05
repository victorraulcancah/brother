<?php

return [
    /*
    | Asistente del sistema (Claude). Con ANTHROPIC_API_KEY en el .env queda
    | activo; sin clave, también si en este equipo se inició sesión con
    | `ant auth login` y se pone ASISTENTE_ACTIVO=true.
    */
    'clave' => env('ANTHROPIC_API_KEY'),
    'activo' => (bool) env('ASISTENTE_ACTIVO', false),
    'modelo' => env('ASISTENTE_MODELO', 'claude-opus-5-5'),
    // Una conversación de ayuda no necesita pensar mucho: respuestas rápidas.
    'esfuerzo' => env('ASISTENTE_ESFUERZO', 'low'),
    'max_tokens' => 4000,
    // Cuántas veces puede consultar datos antes de responder.
    'max_consultas' => 6,
];
