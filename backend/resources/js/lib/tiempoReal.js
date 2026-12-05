import { useEffect, useRef, useState } from 'react';
import Echo from 'laravel-echo';
import Pusher from 'pusher-js';
import api from './api';

/**
 * Tiempo real con Laravel Reverb: el servidor avisa qué áreas cambiaron
 * (ventas, stock, comprobantes…) y cada pantalla vuelve a pedir lo suyo.
 * Sin servidor de tiempo real todo sigue igual, solo que sin actualizarse solo.
 */

let eco = null;
let conectado = false;
const oyentes = new Set();
const observadores = new Set();

const avisarEstado = (valor) => {
    conectado = valor;
    observadores.forEach((observador) => observador(valor));
};

function conectar() {
    if (eco) return eco;

    const clave = import.meta.env.VITE_REVERB_APP_KEY;
    if (!clave) return null;

    const puerto = Number(import.meta.env.VITE_REVERB_PORT) || 8080;
    const seguro = import.meta.env.VITE_REVERB_SCHEME === 'https';
    window.Pusher = Pusher;

    eco = new Echo({
        broadcaster: 'reverb',
        key: clave,
        wsHost: import.meta.env.VITE_REVERB_HOST || window.location.hostname,
        wsPort: puerto,
        wssPort: puerto,
        forceTLS: seguro,
        enabledTransports: seguro ? ['wss'] : ['ws'],
        // El token se lee en cada autorización: puede cambiar al renovar la sesión.
        authorizer: (canal) => ({
            authorize: (socketId, devolver) => {
                api.post('/broadcasting/auth', { socket_id: socketId, channel_name: canal.name })
                    .then((respuesta) => devolver(null, respuesta.data))
                    .catch((error) => devolver(error, null));
            },
        }),
    });

    let habiaCaido = false;
    eco.connector.pusher.connection.bind('state_change', ({ current }) => {
        avisarEstado(current === 'connected');
        if (current === 'connected' && habiaCaido) {
            // Lo ocurrido mientras no había conexión no llegó: se pide todo de nuevo.
            oyentes.forEach((oyente) => oyente(['*']));
        }
        if (current === 'unavailable' || current === 'disconnected' || current === 'failed') habiaCaido = true;
    });

    eco.private('negocio').listen('.actualizado', ({ areas }) => oyentes.forEach((oyente) => oyente(areas ?? [])));

    return eco;
}

/** Cierra la conexión (al cerrar sesión): la siguiente persona abre la suya. */
export function desconectarTiempoReal() {
    eco?.disconnect();
    eco = null;
    avisarEstado(false);
}

/**
 * Cuando cambia alguna de las `areas`, llama a `accion({ silencioso: true })`
 * (con una pausa por si llegan varios avisos seguidos).
 */
export function useTiempoReal(areas, accion, espera = 600) {
    const ultima = useRef(accion);
    const clave = areas.join(',');

    useEffect(() => {
        ultima.current = accion;
    });

    useEffect(() => {
        if (!conectar()) return undefined;

        const interesan = clave.split(',');
        let pausa;
        const oyente = (cambiadas) => {
            if (!cambiadas.includes('*') && !cambiadas.some((area) => interesan.includes(area))) return;
            clearTimeout(pausa);
            pausa = setTimeout(() => ultima.current({ silencioso: true }), espera);
        };

        oyentes.add(oyente);
        return () => {
            oyentes.delete(oyente);
            clearTimeout(pausa);
        };
    }, [clave, espera]);
}

/** Si ahora mismo hay conexión en vivo con el servidor. */
export function useEnVivo() {
    const [valor, setValor] = useState(conectado);

    useEffect(() => {
        conectar();
        observadores.add(setValor);
        setValor(conectado);
        return () => observadores.delete(setValor);
    }, []);

    return valor;
}
