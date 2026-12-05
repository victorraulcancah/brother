<?php

namespace App\Services\Facturacion;

use Greenter\Model\DocumentInterface;

/**
 * Lo que se le pide a SUNAT. Es una interfaz para que las pruebas no salgan a
 * la red: la implementación real es SunatGreenter.
 */
interface SunatGateway
{
    /** XML firmado con el certificado. No sale a la red. */
    public function firmar(DocumentInterface $documento, string $certificadoPem): string;

    /**
     * Envía el XML firmado.
     *
     * @param  array{ruc: string, usuario: string, clave: string}  $credenciales
     */
    public function enviar(string $xml, array $credenciales, string $entorno): RespuestaSunat;

    /**
     * Envía una comunicación de baja o un resumen diario: responde un ticket.
     *
     * @param  array{ruc: string, usuario: string, clave: string}  $credenciales
     */
    public function enviarResumen(string $xml, array $credenciales, string $entorno): RespuestaSunat;

    /**
     * Pregunta en qué quedó un ticket.
     *
     * @param  array{ruc: string, usuario: string, clave: string}  $credenciales
     */
    public function consultarTicket(string $ticket, array $credenciales, string $entorno): RespuestaSunat;

    /**
     * Envía una guía de remisión por la API de SUNAT (solo producción): responde un ticket.
     *
     * @param  array{ruc: string, usuario: string, clave: string}  $credenciales
     * @param  array{client_id: string, client_secret: string}  $api
     */
    public function enviarGuia(string $xml, string $nombre, array $credenciales, array $api): RespuestaSunat;

    /**
     * @param  array{ruc: string, usuario: string, clave: string}  $credenciales
     * @param  array{client_id: string, client_secret: string}  $api
     */
    public function consultarGuia(string $ticket, array $credenciales, array $api): RespuestaSunat;
}
