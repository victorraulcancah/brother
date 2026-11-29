<?php

namespace Tests\Feature;

use App\Models\Empresa;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

/** Usuarios, roles, empresa y facturación solo los maneja un administrador. */
class PermisosGestionTest extends TestCase
{
    use RefreshDatabase;

    private User $empleado;

    private User $otro;

    private Empresa $empresa;

    protected function setUp(): void
    {
        parent::setUp();

        foreach (['super-admin', 'admin', 'user'] as $rol) {
            Role::findOrCreate($rol, 'web');
        }

        $this->empresa = Empresa::create(['ruc' => '20123456789', 'razon_social' => 'Prueba SAC', 'nombre_comercial' => 'Prueba', 'activa' => true]);
        $this->empleado = User::factory()->create();
        $this->empleado->assignRole('user');
        $this->otro = User::factory()->create();
    }

    public static function rutasDeGestion(): array
    {
        return [
            'ver un usuario' => ['get', '/api/users/{otro}'],
            'crear usuario' => ['post', '/api/users'],
            'editar usuario' => ['put', '/api/users/{otro}'],
            'eliminar usuario' => ['delete', '/api/users/{otro}'],
            'asignar rol' => ['post', '/api/users/{yo}/assign-role'],
            'ver roles' => ['get', '/api/roles'],
            'crear rol' => ['post', '/api/roles'],
            'eliminar rol' => ['delete', '/api/roles/{rol}'],
            'ver empresa' => ['get', '/api/empresas'],
            'editar empresa' => ['put', '/api/empresas/{empresa}'],
            'eliminar empresa' => ['delete', '/api/empresas/{empresa}'],
            'ver datos SUNAT' => ['get', '/api/facturacion/configuracion'],
            'cambiar datos SUNAT' => ['post', '/api/facturacion/configuracion'],
        ];
    }

    #[DataProvider('rutasDeGestion')]
    public function test_un_usuario_comun_recibe_403(string $metodo, string $ruta): void
    {
        $this->actingAs($this->empleado, 'api')
            ->json($metodo, $this->completar($ruta), ['name' => 'x', 'role' => 'super-admin'])
            ->assertForbidden();

        $this->assertFalse($this->empleado->fresh()->hasRole('super-admin'));
        $this->assertModelExists($this->otro);
        $this->assertModelExists($this->empresa);
    }

    public function test_el_usuario_comun_solo_ve_la_lista_corta_para_asignar_cajas(): void
    {
        $fila = $this->actingAs($this->empleado, 'api')->getJson('/api/users')->assertOk()->json('0');

        $this->assertEqualsCanonicalizing(['id', 'name', 'email', 'caja_id'], array_keys($fila));
    }

    #[DataProvider('administradores')]
    public function test_un_administrador_sigue_gestionando(string $rol): void
    {
        $jefe = User::factory()->create();
        $jefe->assignRole($rol);
        $this->actingAs($jefe, 'api');

        $this->getJson('/api/users')->assertOk()->assertJsonStructure([['id', 'roles']]);
        $this->getJson('/api/roles')->assertOk();
        $this->getJson('/api/empresas')->assertOk();
        $this->postJson('/api/users/'.$this->otro->id.'/assign-role', ['role' => 'user'])->assertOk();
    }

    public static function administradores(): array
    {
        return [['admin'], ['super-admin']];
    }

    public function test_los_roles_de_administrador_no_se_renombran_ni_se_borran(): void
    {
        $jefe = User::factory()->create();
        $jefe->assignRole('super-admin');
        $this->actingAs($jefe, 'api');

        foreach (['super-admin', 'admin'] as $nombre) {
            $id = Role::findByName($nombre, 'web')->id;

            $this->putJson("/api/roles/{$id}", ['name' => 'otro-nombre'])->assertStatus(422);
            $this->deleteJson("/api/roles/{$id}")->assertStatus(422);
            $this->assertDatabaseHas('roles', ['id' => $id, 'name' => $nombre]);
        }
    }

    private function completar(string $ruta): string
    {
        return strtr($ruta, [
            '{otro}' => $this->otro->id,
            '{yo}' => $this->empleado->id,
            '{empresa}' => $this->empresa->id,
            '{rol}' => Role::findByName('user', 'web')->id,
        ]);
    }
}
