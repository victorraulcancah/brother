<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Cómo se ven los documentos impresos (ver App\Pdf\DisenoDocumentos).
        Schema::table('empresas', function (Blueprint $table) {
            $table->json('diseno_documentos')->nullable()->after('logo');
        });
    }

    public function down(): void
    {
        Schema::table('empresas', function (Blueprint $table) {
            $table->dropColumn('diseno_documentos');
        });
    }
};
