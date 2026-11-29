<?php

namespace App\Providers;

use App\Services\Facturacion\SunatGateway;
use App\Services\Facturacion\SunatGreenter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(SunatGateway::class, SunatGreenter::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        //
    }
}
