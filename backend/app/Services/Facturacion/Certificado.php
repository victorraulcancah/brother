<?php

namespace App\Services\Facturacion;

use InvalidArgumentException;

/**
 * Lee el certificado digital: un .pem (clave privada y certificado) o un
 * .pfx/.p12 con su contraseña, que se convierte a .pem.
 */
class Certificado
{
    private const TAMANO_MAXIMO = 512 * 1024;

    /**
     * @return array{pem: string, titular: ?string, rucs: string[], vence: string}
     *
     * @throws InvalidArgumentException si el contenido no sirve para firmar.
     */
    public function leer(string $contenido, ?string $clave = null): array
    {
        if ($contenido === '' || strlen($contenido) > self::TAMANO_MAXIMO) {
            throw new InvalidArgumentException('El certificado está vacío o pesa más de 512 KB.');
        }

        $pem = str_contains($contenido, '-----BEGIN') ? trim($contenido)."\n" : $this->desdePfx($contenido, $clave);

        $privada = openssl_pkey_get_private($pem);
        if ($privada === false) {
            throw new InvalidArgumentException('El archivo no trae una clave privada legible. El .pem debe ir sin contraseña.');
        }

        preg_match_all('/-----BEGIN CERTIFICATE-----.+?-----END CERTIFICATE-----/s', $pem, $bloques);

        foreach ($bloques[0] as $bloque) {
            if (! openssl_x509_check_private_key($bloque, $privada)) {
                continue; // certificados intermedios o raíz de la cadena
            }

            $datos = openssl_x509_parse($bloque) ?: [];
            $sujeto = array_map(
                fn ($valor) => is_array($valor) ? implode(' ', $valor) : (string) $valor,
                $datos['subject'] ?? [],
            );
            $vence = (int) ($datos['validTo_time_t'] ?? 0);

            if ($vence < now()->getTimestamp()) {
                throw new InvalidArgumentException('El certificado venció el '.date('d/m/Y', $vence).'.');
            }

            // Cada emisor pone el RUC en un campo distinto del sujeto.
            preg_match_all('/(?<!\d)(?:10|15|16|17|20)\d{9}(?!\d)/', implode(' ', $sujeto), $rucs);

            return [
                'pem' => $pem,
                'titular' => $sujeto['O'] ?? $sujeto['CN'] ?? null,
                'rucs' => array_values(array_unique($rucs[0])),
                'vence' => date('Y-m-d', $vence),
            ];
        }

        throw new InvalidArgumentException('Falta el certificado que corresponde a la clave privada.');
    }

    private function desdePfx(string $contenido, ?string $clave): string
    {
        if (! openssl_pkcs12_read($contenido, $partes, (string) $clave)) {
            throw new InvalidArgumentException(
                'No se pudo abrir el .pfx/.p12: revisa la contraseña. Si es correcta, el archivo usa un cifrado antiguo: '
                .'conviértalo con "openssl pkcs12 -legacy -in certificado.pfx -out certificado.pem -nodes" y suba el .pem.'
            );
        }

        return $partes['pkey'].$partes['cert'].implode('', $partes['extracerts'] ?? []);
    }
}
