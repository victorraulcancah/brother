<?php

namespace App\Http\Controllers;

use App\Services\Asistente\Asistente;
use Illuminate\Http\Request;
use RuntimeException;

class AsistenteController extends Controller
{
    public function estado()
    {
        return response()->json(['disponible' => Asistente::disponible()]);
    }

    public function responder(Request $request, Asistente $asistente)
    {
        $datos = $request->validate([
            'mensajes' => 'required|array|min:1|max:40',
            'mensajes.*.rol' => 'required|in:usuario,asistente',
            'mensajes.*.texto' => 'required|string|max:4000',
            'pantalla' => 'nullable|string|max:150',
            'ruta' => 'nullable|string|max:200',
        ]);

        if (! Asistente::disponible()) {
            return response()->json(['message' => 'El asistente no está configurado: falta ANTHROPIC_API_KEY en el .env del servidor.'], 503);
        }
        if (end($datos['mensajes'])['rol'] !== 'usuario') {
            return response()->json(['message' => 'Falta la pregunta.'], 422);
        }

        try {
            return response()->json($asistente->responder($request->user(), $datos['mensajes'], $datos['pantalla'] ?? null, $datos['ruta'] ?? null));
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 502);
        }
    }
}
