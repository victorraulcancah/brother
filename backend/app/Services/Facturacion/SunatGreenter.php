<?php

namespace App\Services\Facturacion;

use Greenter\Model\DocumentInterface;
use Greenter\See;
use Greenter\Ws\Services\SoapClient;
use Greenter\Ws\Services\SunatEndpoints;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Throwable;

class SunatGreenter implements SunatGateway
{
    public function firmar(DocumentInterface $documento, string $certificadoPem): string
    {
        $see = new See;
        $see->setCertificate($certificadoPem);

        return $see->getXmlSigned($documento)
            ?? throw new RuntimeException('No se pudo firmar el comprobante.');
    }

    public function enviar(string $xml, array $credenciales, string $entorno): RespuestaSunat
    {
        try {
            // Por defecto Greenter no verifica el certificado TLS de SUNAT: aquí siempre se verifica.
            $ssl = array_filter(['cafile' => config('facturacion.cafile')]);
            $see = new See(SoapClient::createSecure('', $ssl, [
                'connection_timeout' => config('facturacion.tiempo_espera'),
            ]));
            $see->setService($entorno === 'produccion' ? SunatEndpoints::FE_PRODUCCION : SunatEndpoints::FE_BETA);
            $see->setClaveSOL($credenciales['ruc'], $credenciales['usuario'], $credenciales['clave']);

            $resultado = $see->sendXmlFile($xml);

            if (! $resultado->isSuccess()) {
                $error = $resultado->getError();

                return RespuestaSunat::fallo($error?->getCode(), $error?->getMessage());
            }

            $cdr = $resultado->getCdrResponse();

            return RespuestaSunat::conCdr(
                (string) $cdr?->getCode(),
                $cdr?->getDescription(),
                $cdr?->getNotes() ?? [],
                (string) $resultado->getCdrZip(),
            );
        } catch (Throwable $e) {
            Log::error('Falló el envío a SUNAT', ['entorno' => $entorno, 'error' => $e->getMessage()]);

            return RespuestaSunat::fallo(null, 'No se pudo conectar con SUNAT: '.$e->getMessage());
        }
    }
}
