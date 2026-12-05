<?php

namespace App\Providers;

use App\Services\Facturacion\SunatGateway;
use App\Services\Facturacion\SunatGreenter;
use App\Services\Asistente\Conversador;
use App\Services\Asistente\ConversadorClaude;
use App\Support\TiempoReal;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(SunatGateway::class, SunatGreenter::class);
        $this->app->bind(Conversador::class, ConversadorClaude::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        TiempoReal::vigilar();
    }
}
