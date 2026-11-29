<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Cómo tributa cada producto: gravado (IGV 18%), exonerado o inafecto.
        Schema::table('productos', function (Blueprint $table) {
            $table->string('afectacion_igv', 10)->default('gravado')->after('precio_base');
        });

        Schema::create('facturacion_configuraciones', function (Blueprint $table) {
            $table->id();
            $table->foreignId('empresa_id')->unique()->constrained('empresas')->cascadeOnDelete();
            $table->string('entorno', 12)->default('beta');
            $table->string('ubigeo', 6)->nullable();
            $table->string('usuario_sol', 50)->nullable();
            // Cifrados con la APP_KEY (ver el modelo).
            $table->text('clave_sol')->nullable();
            $table->longText('certificado')->nullable();
            $table->string('certificado_titular')->nullable();
            $table->string('certificado_rucs')->nullable();
            $table->date('certificado_vence')->nullable();
            $table->timestamps();
        });

        Schema::create('comprobantes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('nota_venta_id')->nullable()->constrained('notas_venta')->restrictOnDelete();
            $table->foreignId('comprobante_afectado_id')->nullable()->constrained('comprobantes')->restrictOnDelete();
            // Catálogo 01 de SUNAT: 01 factura, 03 boleta, 07 nota de crédito, 08 nota de débito.
            $table->string('tipo', 2);
            $table->string('serie', 4);
            $table->unsignedInteger('numero');
            $table->string('entorno', 12);
            $table->date('fecha_emision');
            $table->date('fecha_vencimiento')->nullable();
            $table->string('forma_pago', 10)->default('contado');
            $table->string('moneda', 3)->default('PEN');
            // El cliente tal como salió en el documento, aunque después se edite.
            $table->string('cliente_tipo_doc', 1);
            $table->string('cliente_num_doc', 15);
            $table->string('cliente_nombre');
            $table->string('cliente_direccion')->nullable();
            $table->string('motivo_codigo', 2)->nullable();
            $table->string('motivo_descripcion')->nullable();
            $table->decimal('op_gravadas', 12, 2)->default(0);
            $table->decimal('op_exoneradas', 12, 2)->default(0);
            $table->decimal('op_inafectas', 12, 2)->default(0);
            $table->decimal('igv', 12, 2)->default(0);
            $table->decimal('total', 12, 2);
            $table->string('estado', 12)->default('pendiente');
            $table->string('nombre_archivo', 60)->nullable();
            $table->string('hash', 100)->nullable();
            $table->string('xml_path')->nullable();
            $table->string('cdr_path')->nullable();
            $table->string('sunat_codigo', 20)->nullable();
            $table->text('sunat_mensaje')->nullable();
            $table->json('sunat_notas')->nullable();
            $table->dateTime('enviado_at')->nullable();
            $table->foreignId('usuario_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            // Las pruebas (beta) y producción numeran por separado.
            $table->unique(['entorno', 'tipo', 'serie', 'numero']);
            $table->index(['fecha_emision', 'estado']);
        });

        Schema::create('comprobante_detalles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('comprobante_id')->constrained('comprobantes')->cascadeOnDelete();
            $table->foreignId('producto_presentacion_id')->nullable()->constrained('producto_presentaciones')->nullOnDelete();
            $table->string('codigo', 30)->nullable();
            $table->string('descripcion', 500);
            $table->string('unidad', 3)->default('NIU');
            $table->decimal('cantidad', 12, 2);
            $table->string('afectacion', 10)->default('gravado');
            // Precio con impuesto y valor sin impuesto, por unidad.
            $table->decimal('precio_unitario', 18, 10);
            $table->decimal('valor_unitario', 18, 10);
            $table->decimal('valor_venta', 12, 2);
            $table->decimal('igv', 12, 2);
            $table->decimal('total', 12, 2);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('comprobante_detalles');
        Schema::dropIfExists('comprobantes');
        Schema::dropIfExists('facturacion_configuraciones');
        Schema::table('productos', function (Blueprint $table) {
            $table->dropColumn('afectacion_igv');
        });
    }
};
