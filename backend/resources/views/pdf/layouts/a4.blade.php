<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="utf-8">
    <title>@yield('titulo', 'Documento')</title>
    @php
        // Colores y letra vienen de Configuración › Diseño de documentos.
        $c = $diseno['color'];
        $oscuro = $diseno['color_oscuro'];
        $suave = $diseno['color_suave'];
        $borde = $diseno['color_borde'];
        $sobre = $diseno['color_sobre'];
        $texto = $diseno['color_texto'];
        $secundario = $diseno['color_secundario'];
        $estilo = $diseno['estilo'];
    @endphp
    <style>
        /* Contenido casi a todo el ancho, como una factura/boleta impresa. */
        @page { margin: 22px 22px 40px 22px; }
        * { box-sizing: border-box; }
        body {
            font-family: {!! $diseno['fuente_css'] !!};
            font-size: {{ $diseno['tamano_letra'] }}px;
            color: {{ $texto }};
            margin: 0;
        }
        footer { position: fixed; bottom: -26px; left: 0; right: 0; height: 26px; font-size: 8px; color: {{ $secundario }}; }

        h1, h2, h3, p { margin: 0; }
        .muted { color: {{ $secundario }}; }
        .strong { font-weight: bold; }
        .right { text-align: right; }
        .center { text-align: center; }
        .upper { text-transform: uppercase; }

        table { width: 100%; border-collapse: collapse; }

        .empresa-nombre { font-size: 14px; color: {{ $texto }}; }
        .mensaje-pie { margin-top: 12px; text-align: center; font-weight: bold; color: {{ $c }}; }

        /* Recuadros de datos (cliente, son, observaciones). */
        .marco td { padding: 4px 8px; vertical-align: top; }
        .etiqueta { color: {{ $secundario }}; }

        /* Recuadro de la cabecera: RUC / tipo de documento / número. */
        .docbox td { padding: 5px 8px; text-align: center; }
        .docbox .hl { font-weight: bold; text-transform: uppercase; letter-spacing: .4px; }
        .docbox .num { font-weight: bold; font-size: 13px; }

        /* Tabla de ítems y totales. */
        .items th { font-size: 0.9em; text-transform: uppercase; letter-spacing: .3px; padding: 5px 6px; text-align: left; }
        .items td { padding: 4px 6px; }
        .items .filler td { padding: 5px 6px; }
        .totales td { padding: 5px 10px; }
        .totales .lbl { text-align: right; font-weight: bold; text-transform: uppercase; }

    @if ($estilo === 'clasico')
        /* Clásico: todo en recuadros, como el formato impreso de siempre. */
        .marco { border: 1px solid #d9cfc4; }
        .docbox td { border: 1px solid {{ $oscuro }}; }
        .docbox .hl { background: {{ $c }}; color: {{ $sobre }}; }
        .items { border: 1px solid #d4d8de; }
        .items th { background: {{ $c }}; color: {{ $sobre }}; }
        .items td { border-bottom: 1px solid #eeeeee; }
        .totales td { border: 1px solid #d4d8de; }
        .totales .tot { background: {{ $c }}; color: {{ $sobre }}; border-color: {{ $oscuro }}; }
    @elseif ($estilo === 'minimalista')
        /* Minimalista: sin fondos, solo líneas finas y el color en los títulos. */
        .marco { border-bottom: 1px solid {{ $borde }}; }
        .marco td { padding: 4px 2px; }
        .docbox { border-left: 3px solid {{ $c }}; }
        .docbox td { text-align: left; padding: 2px 10px; }
        .docbox .hl { color: {{ $c }}; }
        .docbox .num { font-size: 15px; }
        .items th { color: {{ $c }}; border-bottom: 2px solid {{ $c }}; padding-left: 2px; }
        .items td { border-bottom: 1px solid #eeeeee; padding-left: 2px; }
        .totales .lbl { color: {{ $secundario }}; }
        .totales .tot { color: {{ $c }}; border-top: 2px solid {{ $c }}; font-size: 1.15em; }
    @else
        /* Moderno: franjas de color, fondos suaves y filas alternadas. */
        .empresa-nombre { font-size: 15px; color: {{ $c }}; }
        .marco { background: {{ $suave }}; }
        .marco td { padding: 5px 10px; }
        .docbox { border: 1.5px solid {{ $c }}; }
        .docbox .hl { background: {{ $c }}; color: {{ $sobre }}; }
        .docbox .num { font-size: 15px; color: {{ $texto }}; }
        .items th { background: {{ $c }}; color: {{ $sobre }}; }
        .items td { border-bottom: 1px solid {{ $borde }}; }
        .items tbody tr:nth-child(even) td { background: {{ $suave }}; }
        .totales td { border-bottom: 1px solid {{ $borde }}; }
        .totales .lbl { color: {{ $secundario }}; }
        .totales .tot { background: {{ $c }}; color: {{ $sobre }}; border-bottom-color: {{ $c }}; font-size: 1.1em; }
    @endif
    </style>
</head>
<body>
    <footer>
        <table>
            <tr>
                <td class="muted">{{ $pieLegal ?? '' }}</td>
                <td style="width: 140px;"></td>
            </tr>
        </table>
    </footer>

    <main>
        @yield('contenido')
        @if ($diseno['mensaje_pie'])
            <p class="mensaje-pie">{{ $diseno['mensaje_pie'] }}</p>
        @endif
    </main>
</body>
</html>
