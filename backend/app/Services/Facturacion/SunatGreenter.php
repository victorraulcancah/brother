<?php

namespace App\Services\Facturacion;

use Closure;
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
        return $this->conSunat($credenciales, $entorno, function (See $see) use ($xml) {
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
        });
    }

    public function enviarResumen(string $xml, array $credenciales, string $entorno): RespuestaSunat
    {
        return $this->conSunat($credenciales, $entorno, function (See $see) use ($xml) {
            $resultado = $see->sendXmlFile($xml);

            if (! $resultado->isSuccess()) {
                $error = $resultado->getError();

                return RespuestaSunat::fallo($error?->getCode(), $error?->getMessage());
            }

            return RespuestaSunat::enProceso((string) $resultado->getTicket());
        });
    }

    public function consultarTicket(string $ticket, array $credenciales, string $entorno): RespuestaSunat
    {
        return $this->conSunat($credenciales, $entorno, function (See $see) use ($ticket) {
            $resultado = $see->getStatus($ticket);
            // 0 procesado · 98 en proceso · 99 procesado con errores.
            $estado = $resultado->getCode();

            if ($estado !== null && (int) $estado === 98) {
                return RespuestaSunat::enProceso($ticket);
            }

            if ($cdr = $resultado->getCdrResponse()) {
                return RespuestaSunat::conCdr(
                    (string) $cdr->getCode(),
                    $cdr->getDescription(),
                    $cdr->getNotes() ?? [],
                    (string) $resultado->getCdrZip(),
                );
            }

            $error = $resultado->getError();

            return $estado !== null && (int) $estado === 99
                ? new RespuestaSunat('rechazado', $error?->getCode() ?? $estado, $error?->getMessage() ?? 'SUNAT la procesó con errores.')
                : RespuestaSunat::fallo($error?->getCode(), $error?->getMessage());
        });
    }

    /** Abre la conexión con el entorno y devuelve cualquier fallo como respuesta. */
    private function conSunat(array $credenciales, string $entorno, Closure $accion): RespuestaSunat
    {
        try {
            // Por defecto Greenter no verifica el certificado TLS de SUNAT: aquí siempre se verifica.
            $ssl = array_filter(['cafile' => config('facturacion.cafile')]);
            $see = new See(SoapClient::createSecure('', $ssl, [
                'connection_timeout' => config('facturacion.tiempo_espera'),
            ]));
            $see->setService($entorno === 'produccion' ? SunatEndpoints::FE_PRODUCCION : SunatEndpoints::FE_BETA);
            $see->setClaveSOL($credenciales['ruc'], $credenciales['usuario'], $credenciales['clave']);

            return $accion($see);
        } catch (Throwable $e) {
            Log::error('Falló la comunicación con SUNAT', ['entorno' => $entorno, 'error' => $e->getMessage()]);

            return RespuestaSunat::fallo(null, 'No se pudo conectar con SUNAT: '.$e->getMessage());
        }
    }
}
