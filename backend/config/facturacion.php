<?php

return [

    /*
    | Certificados raíz con los que se verifica la conexión TLS con SUNAT. En
    | Linux no hace falta; en Windows suele ser necesario indicar un cacert.pem.
    */
    'cafile' => env('SUNAT_CAFILE') ?: ini_get('openssl.cafile') ?: ini_get('curl.cainfo') ?: null,

    /* Segundos que se espera a SUNAT antes de dar el envío por fallido. */
    'tiempo_espera' => (int) env('SUNAT_TIEMPO_ESPERA', 20),

];
