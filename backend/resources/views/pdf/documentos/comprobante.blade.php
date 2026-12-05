@extends('pdf.layouts.' . $formato)

@section('titulo', $titulo . ' ' . $comprobante->documento)

@section('contenido')
    @php
        $estado = ($previa ?? false) ? 'VISTA PREVIA · SIN GUARDAR' : match ($comprobante->estado) {
            'rechazado' => 'RECHAZADO POR SUNAT',
            'anulado' => 'ANULADO (BAJA ANTE SUNAT)',
            'pendiente', 'error', 'enviando' => 'PENDIENTE DE ENVÍO',
            default => null,
        };
        $datosCliente = [
            'Cliente' => $comprobante->cliente_nombre,
            'Documento' => $comprobante->cliente_num_doc,
            'Dirección' => $comprobante->cliente_direccion,
            'F. emisión' => $comprobante->fecha_emision->format('d/m/Y'),
            'Moneda' => $comprobante->moneda === 'USD' ? 'DÓLARES' : 'SOLES',
            'Forma pago' => $comprobante->afectado ? null : ucfirst($comprobante->forma_pago),
            'Vence' => $comprobante->fecha_vencimiento?->format('d/m/Y'),
            'Modifica' => $comprobante->afectado?->documento,
            'Motivo' => $comprobante->motivo_descripcion,
        ];
    @endphp

    @if ($formato === 'ticket')
        <x-pdf.titulo :texto="$titulo" :numero="$comprobante->documento" :estado="$estado" formato="ticket" />
        <x-pdf.meta :items="$datosCliente" formato="ticket" />
        <x-pdf.items :filas="$filas" formato="ticket" />
        <x-pdf.totales :lineas="$lineas" :total="$total" :moneda="$moneda" :enLetras="$enLetras" formato="ticket" />
        @if ($comprobante->observaciones)
            <p style="margin: 4px 0;"><span class="strong">Obs.:</span> {{ $comprobante->observaciones }}</p>
        @endif
        <div class="center">
            <img src="{{ $qr }}" style="width: 95px; height: 95px;"><br>
            <span class="muted" style="font-size: 7px;">Resumen: {{ $comprobante->hash }}</span><br>
            <span class="muted" style="font-size: 7px;">{{ $pieLegal }}</span>
        </div>
    @else
        <x-pdf.encabezado :empresa="$empresa" :titulo="$titulo" :numero="$comprobante->documento" :estado="$estado" />
        <x-pdf.meta :items="$datosCliente" />
        <x-pdf.items
            :columnas="[
                ['label' => 'Ítem', 'key' => 'n', 'width' => '32px'],
                ...($diseno['mostrar_codigo'] ? [['label' => 'Código', 'key' => 'codigo', 'width' => '72px']] : []),
                ['label' => 'Cant.', 'key' => 'cantidad', 'align' => 'right', 'width' => '55px'],
                ['label' => 'Und.', 'key' => 'unidad', 'width' => '40px'],
                ['label' => 'Descripción', 'key' => 'producto'],
                ['label' => 'P. Uni.', 'key' => 'precio', 'align' => 'right', 'width' => '72px'],
                ['label' => 'Importe', 'key' => 'subtotal', 'align' => 'right', 'width' => '80px'],
            ]"
            :filas="$filas"
            :minFilas="$diseno['filas_minimas']" />
        <x-pdf.cierre :observaciones="$comprobante->observaciones" :lineas="$lineas" :total="$total" :moneda="$moneda" :enLetras="$enLetras" />

        <table style="margin-top: 8px;">
            <tr>
                <td style="width: 110px;"><img src="{{ $qr }}" style="width: 100px; height: 100px;"></td>
                <td class="muted" style="vertical-align: middle;">
                    Resumen: {{ $comprobante->hash }}<br>
                    @if ($comprobante->sunat_mensaje && $comprobante->estaAceptado()){{ $comprobante->sunat_mensaje }}<br>@endif
                    {{ $pieLegal }}
                </td>
            </tr>
        </table>
    @endif
@endsection
