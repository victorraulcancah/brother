<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Las cuentas las crea un administrador: nadie se registra por su cuenta. */
class RegistroCerradoTest extends TestCase
{
    use RefreshDatabase;

    private array $datos = [
        'name' => 'Intruso',
        'email' => 'intruso@example.com',
        'password' => 'secreto123',
        'password_confirmation' => 'secreto123',
    ];

    public function test_un_anonimo_no_puede_registrarse(): void
    {
        $respuesta = $this->postJson('/api/register', $this->datos);

        // 405 y no 404: la ruta comodín de la web responde esa dirección solo por GET.
        $respuesta->assertMethodNotAllowed()->assertJsonMissingPath('access_token');

        $this->assertDatabaseCount('users', 0);
    }

    public function test_un_anonimo_tampoco_crea_usuarios_por_gestion(): void
    {
        $this->postJson('/api/users', $this->datos)->assertUnauthorized();

        $this->assertDatabaseCount('users', 0);
    }
}
