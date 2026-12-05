<!DOCTYPE html>
<html lang="es">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>{{ config('app.name', 'Laravel') }}</title>
        {{-- El tema (claro, oscuro o el del sistema) se aplica antes de dibujar: sin parpadeo. --}}
        <script>
            (function () {
                try {
                    var t = localStorage.getItem('tema') || 'sistema';
                    var oscuro = t === 'oscuro' || (t === 'sistema' && window.matchMedia('(prefers-color-scheme: dark)').matches);
                    document.documentElement.dataset.tema = oscuro ? 'oscuro' : 'claro';
                } catch (e) {}
            })();
        </script>
        @fonts
        @viteReactRefresh
        @vite(['resources/css/app.css', 'resources/js/app.jsx'])
    </head>
    <body class="antialiased">
        <div id="root"></div>
    </body>
</html>
