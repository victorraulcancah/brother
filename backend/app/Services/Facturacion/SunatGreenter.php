<?php

namespace App\Services\Facturacion;

use Closure;
use Greenter\Model\DocumentInterface;
use Greenter\Api;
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

    public function enviarGuia(string $xml, string $nombre, array $credenciales, array $api): RespuestaSunat
    {
        return $this->conApiGre($credenciales, $api, function (Api $cliente) use ($xml, $nombre) {
            $resultado = $cliente->sendXml($nombre, $xml);

            if (! $resultado?->isSuccess()) {
                $error = $resultado?->getError();

                return RespuestaSunat::fallo($error?->getCode(), $error?->getMessage());
            }

            return RespuestaSunat::enProceso((string) $resultado->getTicket());
        });
    }

    public function consultarGuia(string $ticket, array $credenciales, array $api): RespuestaSunat
    {
        return $this->conApiGre($credenciales, $api, function (Api $cliente) use ($ticket) {
            $resultado = $cliente->getStatus($ticket);
            $estado = $resultado->getCode();

            if ($estado === '98') {
                return RespuestaSunat::enProceso($ticket);
            }

            if ($cdr = $resultado->getCdrResponse()) {
                return RespuestaSunat::conCdr(
                    (string) $cdr->getCode(),
                    $cdr->getDescription(),
                    $cdr->getNotes() ?? [],
                    (string) $resultado->getCdrZip(),
                    $cdr->getReference(),
                );
            }

            $error = $resultado->getError();

            return $estado === '99'
                ? new RespuestaSunat('rechazado', $error?->getCode() ?? $estado, $error?->getMessage() ?? 'SUNAT rechazó la guía.')
                : RespuestaSunat::fallo($error?->getCode(), $error?->getMessage());
        });
    }

    /** La API nueva de SUNAT (OAuth): la misma dirección sirve para todo. */
    private function conApiGre(array $credenciales, array $api, Closure $accion): RespuestaSunat
    {
        try {
            $cliente = new Api([
                'auth' => 'https://api-seguridad.sunat.gob.pe/v1',
                'cpe' => 'https://api-cpe.sunat.gob.pe/v1',
            ]);
            $cliente->setApiCredentials($api['client_id'], $api['client_secret']);
            $cliente->setClaveSOL($credenciales['ruc'], $credenciales['usuario'], $credenciales['clave']);

            return $accion($cliente);
        } catch (Throwable $e) {
            Log::error('Falló la comunicación con la API de guías de SUNAT', ['error' => $e->getMessage()]);

            return RespuestaSunat::fallo(null, 'No se pudo conectar con SUNAT: '.$e->getMessage());
        }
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
