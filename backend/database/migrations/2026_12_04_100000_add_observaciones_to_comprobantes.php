<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Nota libre que sale impresa en el comprobante.
        Schema::table('comprobantes', function (Blueprint $table) {
            $table->string('observaciones', 500)->nullable()->after('motivo_descripcion');
        });
    }

    public function down(): void
    {
        Schema::table('comprobantes', function (Blueprint $table) {
            $table->dropColumn('observaciones');
        });
    }
};
