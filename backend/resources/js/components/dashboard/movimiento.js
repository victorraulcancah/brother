import { createContext, useContext, useEffect, useRef, useState } from 'react';

/** Quien pidió menos movimiento al sistema no ve animaciones. */
export const sinMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Si la parte del tablero donde se está ya entró en pantalla. */
export const VistoContexto = createContext(true);
export const useVisto = () => useContext(VistoContexto);

/** Una cifra que sube (o baja) hasta su valor. */
export function useConteo(valor, duracion = 900) {
    const destino = Number(valor) || 0;
    const [mostrado, setMostrado] = useState(() => (sinMovimiento() ? destino : 0));
    const actual = useRef(mostrado);

    useEffect(() => {
        const desde = actual.current;
        if (desde === destino) return undefined;
        const poner = (v) => {
            actual.current = v;
            setMostrado(v);
        };

        let cuadro;
        const inicio = performance.now();
        const paso = (ahora) => {
            const t = sinMovimiento() ? 1 : Math.min(1, Math.max(0, (ahora - inicio) / duracion));
            const v = desde + (destino - desde) * (1 - (1 - t) ** 3);
            // Un conteo de cosas no pasa por decimales.
            poner(t < 1 && Number.isInteger(destino) ? Math.round(v) : t < 1 ? v : destino);
            if (t < 1) cuadro = requestAnimationFrame(paso);
        };
        cuadro = requestAnimationFrame(paso);
        // Con la pestaña oculta no hay cuadros: la cifra final llega igual.
        const fin = setTimeout(() => poner(destino), duracion + 100);

        return () => {
            cancelAnimationFrame(cuadro);
            clearTimeout(fin);
        };
    }, [destino, duracion]);

    return mostrado;
}
