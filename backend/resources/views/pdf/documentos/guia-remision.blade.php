@extends('pdf.layouts.' . $formato)

@section('titulo', $titulo . ' ' . $guia->documento)

@section('contenido')
    @php
        $estado = ($previa ?? false) ? 'VISTA PREVIA · SIN GUARDAR' : match ($guia->estado) {
            'rechazado' => 'RECHAZADA POR SUNAT',
            'pendiente', 'error', 'enviando', 'en_proceso' => 'PENDIENTE DE ENVÍO',
            default => null,
        };
    @endphp

    @if ($formato === 'ticket')
        <x-pdf.titulo :texto="$titulo" :numero="$guia->documento" :estado="$estado" formato="ticket" />
        <x-pdf.meta :items="$datos" formato="ticket" />
        <p><span class="strong">Partida:</span> {{ $partida }}</p>
        <p><span class="strong">Llegada:</span> {{ $llegada }}</p>
        <div class="sep"></div>
        <x-pdf.meta :items="$transporte" formato="ticket" />
        <x-pdf.items :filas="$filas" formato="ticket" />
        @if ($qr)
            <div class="center"><img src="{{ $qr }}" style="width: 95px; height: 95px;"></div>
        @endif
        <div class="center muted" style="font-size: 7px;">{{ $pieLegal }}</div>
    @else
        <x-pdf.encabezado :empresa="$empresa" :titulo="$titulo" :numero="$guia->documento" :estado="$estado" />
        <x-pdf.meta :items="$datos" />

        <table class="marco" style="margin-bottom: 6px;">
            <tr>
                <td style="width: 50%;"><span class="strong upper" style="font-size: 8px;">Punto de partida</span><br>{{ $partida }}</td>
                <td style="width: 50%;"><span class="strong upper" style="font-size: 8px;">Punto de llegada</span><br>{{ $llegada }}</td>
            </tr>
        </table>

        <x-pdf.meta :items="$transporte" />

        <x-pdf.items
            :columnas="[
                ['label' => 'Ítem', 'key' => 'n', 'width' => '32px'],
                ...($diseno['mostrar_codigo'] ? [['label' => 'Código', 'key' => 'codigo', 'width' => '80px']] : []),
                ['label' => 'Descripción', 'key' => 'producto'],
                ['label' => 'Und.', 'key' => 'unidad', 'width' => '45px'],
                ['label' => 'Cantidad', 'key' => 'cantidad', 'align' => 'right', 'width' => '70px'],
            ]"
            :filas="$filas"
            :minFilas="$diseno['filas_minimas']" />

        <table style="margin-top: 8px;">
            <tr>
                @if ($qr)
                    <td style="width: 110px;"><img src="{{ $qr }}" style="width: 100px; height: 100px;"></td>
                @endif
                <td class="muted" style="vertical-align: middle;">
                    @if ($guia->sunat_mensaje && $guia->estaAceptada()){{ $guia->sunat_mensaje }}<br>@endif
                    {{ $pieLegal }}
                </td>
            </tr>
        </table>
    @endif
@endsection
