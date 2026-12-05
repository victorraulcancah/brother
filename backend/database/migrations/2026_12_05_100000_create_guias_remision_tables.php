<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // La guía de remisión va por la API nueva de SUNAT, que pide estas credenciales.
        Schema::table('facturacion_configuraciones', function (Blueprint $table) {
            $table->string('gre_client_id', 100)->nullable()->after('clave_sol');
            $table->text('gre_client_secret')->nullable()->after('gre_client_id');
        });

        // Guía de remisión electrónica del remitente (tipo 09).
        Schema::create('guias_remision', function (Blueprint $table) {
            $table->id();
            $table->string('entorno', 12);
            $table->string('serie', 4);
            $table->unsignedInteger('numero');
            $table->date('fecha_emision');
            $table->date('fecha_traslado');
            // Catálogo 20 (motivo) y 18 (modalidad: 01 público, 02 privado).
            $table->string('motivo_codigo', 2);
            $table->string('motivo_descripcion', 100)->nullable();
            $table->string('modalidad', 2);
            $table->decimal('peso_bruto', 12, 3);
            $table->unsignedInteger('numero_bultos')->nullable();
            $table->string('destinatario_tipo_doc', 1);
            $table->string('destinatario_num_doc', 15);
            $table->string('destinatario_nombre');
            $table->string('partida_ubigeo', 6);
            $table->string('partida_direccion');
            $table->string('llegada_ubigeo', 6);
            $table->string('llegada_direccion');
            $table->string('transportista_num_doc', 11)->nullable();
            $table->string('transportista_nombre')->nullable();
            $table->string('transportista_mtc', 20)->nullable();
            $table->string('vehiculo_placa', 10)->nullable();
            $table->string('conductor_tipo_doc', 1)->nullable();
            $table->string('conductor_num_doc', 15)->nullable();
            $table->string('conductor_nombres', 100)->nullable();
            $table->string('conductor_apellidos', 100)->nullable();
            $table->string('conductor_licencia', 20)->nullable();
            $table->string('observaciones', 500)->nullable();
            $table->foreignId('nota_venta_id')->nullable()->constrained('notas_venta')->nullOnDelete();
            $table->foreignId('comprobante_id')->nullable()->constrained('comprobantes')->nullOnDelete();
            $table->foreignId('transferencia_id')->nullable()->constrained('transferencias')->nullOnDelete();
            $table->string('estado', 12)->default('pendiente');
            $table->string('ticket', 60)->nullable();
            $table->string('nombre_archivo', 60)->nullable();
            $table->string('hash', 100)->nullable();
            $table->string('xml_path')->nullable();
            $table->string('cdr_path')->nullable();
            $table->string('qr_url', 500)->nullable();
            $table->string('sunat_codigo', 20)->nullable();
            $table->text('sunat_mensaje')->nullable();
            $table->json('sunat_notas')->nullable();
            $table->dateTime('enviado_at')->nullable();
            $table->foreignId('usuario_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['entorno', 'serie', 'numero']);
        });

        Schema::create('guia_remision_detalles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('guia_remision_id')->constrained('guias_remision')->cascadeOnDelete();
            $table->foreignId('producto_presentacion_id')->nullable()->constrained('producto_presentaciones')->nullOnDelete();
            $table->string('codigo', 30)->nullable();
            $table->string('descripcion', 500);
            $table->string('unidad', 3)->default('NIU');
            $table->decimal('cantidad', 12, 3);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('guia_remision_detalles');
        Schema::dropIfExists('guias_remision');
        Schema::table('facturacion_configuraciones', function (Blueprint $table) {
            $table->dropColumn(['gre_client_id', 'gre_client_secret']);
        });
    }
};
