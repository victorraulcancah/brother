<?php

namespace App\Services\Facturacion;

/** Códigos de SUNAT que usa la facturación electrónica. */
final class Catalogos
{
    public const FACTURA = '01';
    public const BOLETA = '03';
    public const NOTA_CREDITO = '07';
    public const NOTA_DEBITO = '08';

    /** Guía de remisión electrónica del remitente. */
    public const GUIA_REMITENTE = '09';

    /** Catálogo 20: motivos de traslado más usados. */
    public const MOTIVOS_TRASLADO = [
        '01' => 'Venta',
        '14' => 'Venta sujeta a confirmación del comprador',
        '02' => 'Compra',
        '04' => 'Traslado entre establecimientos de la misma empresa',
        '13' => 'Otros',
    ];

    /** Catálogo 18: modalidad de transporte. */
    public const MODALIDADES = [
        '01' => 'Transporte público',
        '02' => 'Transporte privado',
    ];

    /** Catálogo 01. */
    public const TIPOS = [
        self::FACTURA => 'Factura',
        self::BOLETA => 'Boleta',
        self::NOTA_CREDITO => 'Nota de crédito',
        self::NOTA_DEBITO => 'Nota de débito',
    ];

    /**
     * Series: clave => [nombre, serie inicial, primera letra obligatoria]. Las
     * notas usan serie F… si corrigen una factura y B… si corrigen una boleta.
     */
    public const SERIES = [
        'factura' => ['Facturas', 'F001', 'F'],
        'boleta' => ['Boletas', 'B001', 'B'],
        'nota_credito_factura' => ['Notas de crédito de facturas', 'FC01', 'F'],
        'nota_credito_boleta' => ['Notas de crédito de boletas', 'BC01', 'B'],
        'nota_debito_factura' => ['Notas de débito de facturas', 'FD01', 'F'],
        'nota_debito_boleta' => ['Notas de débito de boletas', 'BD01', 'B'],
        'guia_remision' => ['Guías de remisión', 'T001', 'T'],
    ];

    /** Catálogo 09: motivos de nota de crédito que se pueden emitir. */
    public const MOTIVOS_CREDITO = [
        '01' => 'Anulación de la operación',
        '02' => 'Anulación por error en el RUC',
        '06' => 'Devolución total',
        '05' => 'Descuento por ítem',
        '07' => 'Devolución por ítem',
        '09' => 'Disminución en el valor',
    ];

    /** Motivos que dejan sin efecto todo el comprobante. */
    public const MOTIVOS_CREDITO_TOTALES = ['01', '02', '06'];

    /** Catálogo 10: motivos de nota de débito. */
    public const MOTIVOS_DEBITO = [
        '01' => 'Intereses por mora',
        '02' => 'Aumento en el valor',
        '03' => 'Penalidades u otros conceptos',
    ];

    /** Catálogo 07: afectación al IGV de cada línea. */
    public const AFECTACIONES = [
        'gravado' => '10',
        'exonerado' => '20',
        'inafecto' => '30',
    ];

    public const TASA_IGV = 0.18;

    /** Catálogo 06, desde el tipo de documento que guarda el cliente. */
    public const DOCUMENTOS_IDENTIDAD = [
        'DNI' => '1',
        'RUC' => '6',
        'CE' => '4',
        'PASAPORTE' => '7',
    ];

    /** Una boleta por encima de este monto necesita identificar al comprador. */
    public const BOLETA_MAXIMO_SIN_IDENTIFICAR = 700.00;

    /** Unidades (catálogo 03) que se pueden elegir al editar un comprobante. */
    public const UNIDADES_SUNAT = [
        'NIU' => 'Unidad',
        'KGM' => 'Kilogramo',
        'GRM' => 'Gramo',
        'TNE' => 'Tonelada',
        'LTR' => 'Litro',
        'MLT' => 'Mililitro',
        'MTR' => 'Metro',
        'SA' => 'Saco',
        'BG' => 'Bolsa',
        'BX' => 'Caja',
        'PK' => 'Paquete',
        'DZN' => 'Docena',
        'ZZ' => 'Servicio',
    ];

    /** Unidades de medida (catálogo 03) según la abreviatura de la unidad base. */
    public const UNIDADES = [
        'kg' => 'KGM',
        'g' => 'GRM',
        'l' => 'LTR',
        'ml' => 'MLT',
        'm' => 'MTR',
        't' => 'TNE',
    ];
}
