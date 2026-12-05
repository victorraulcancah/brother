<?php

use Illuminate\Support\Facades\Broadcast;

// Todo el que inicia sesión ve el mismo negocio: un solo canal para todos.
Broadcast::channel('negocio', fn ($user) => $user !== null);

Broadcast::channel('App.Models.User.{id}', function ($user, $id) {
    return (int) $user->id === (int) $id;
});
