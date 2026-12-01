<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Lo que se comunica a SUNAT para dejar sin efecto un comprobante ya aceptado.
        Schema::create('bajas', function (Blueprint $table) {
            $table->id();
            $table->foreignId('comprobante_id')->constrained('comprobantes')->restrictOnDelete();
            $table->string('entorno', 12);
            // RA comunicación de baja (facturas y sus notas) · RC resumen diario (boletas y sus notas).
            $table->string('tipo', 2);
            $table->date('fecha_comunicacion');
            $table->unsignedInteger('correlativo');
            $table->string('identificador', 20);
            $table->string('motivo', 100);
            // Si al aceptarla SUNAT también se deshace la venta.
            $table->boolean('anular_venta')->default(false);
            $table->string('estado', 12)->default('pendiente');
            $table->string('ticket', 40)->nullable();
            $table->string('sunat_codigo', 20)->nullable();
            $table->text('sunat_mensaje')->nullable();
            $table->string('xml_path')->nullable();
            $table->string('cdr_path')->nullable();
            $table->foreignId('usuario_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['entorno', 'identificador']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bajas');
    }
};
