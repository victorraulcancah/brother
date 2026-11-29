<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Gestión (usuarios, roles, empresa y facturación) es solo para administradores. */
class SoloAdministrador
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_unless((bool) $request->user()?->esAdministrador(), 403, 'Solo un administrador puede hacer esto.');

        return $next($request);
    }
}
