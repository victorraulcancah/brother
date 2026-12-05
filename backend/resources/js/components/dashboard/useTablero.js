import { useCallback, useEffect, useState } from 'react';
import api from '../../lib/api';
import { useTiempoReal } from '../../lib/tiempoReal';

/** Qué cambios le interesan a cada tablero para refrescarse solo. */
const AREAS = {
    '/dashboard': ['ventas', 'compras', 'caja', 'cuentas', 'stock', 'catalogo'],
    '/tableros/ventas': ['ventas', 'pedidos', 'comprobantes', 'clientes'],
    '/tableros/catalogo': ['catalogo', 'ventas'],
    '/tableros/compras': ['compras', 'cuentas', 'ventas'],
    '/tableros/inventario': ['stock', 'compras', 'ventas'],
    '/tableros/tesoreria': ['caja', 'cuentas', 'ventas'],
    '/tableros/reportes': ['ventas', 'stock'],
    '/tableros/gestion': ['usuarios', 'ventas', 'comprobantes'],
};

/** Las cifras de un tablero para el periodo elegido. */
export default function useTablero(ruta) {
    const [dias, setDias] = useState(30);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const load = useCallback(async ({ silencioso = false } = {}) => {
        // Al refrescarse solo, las cifras viejas siguen a la vista y no se atenúan.
        if (!silencioso) setLoading(true);
        setError(null);
        try {
            const res = await api.get(`${ruta}?dias=${dias}`);
            setData(res.data);
        } catch {
            if (!silencioso) setError('No se pudo cargar el tablero.');
        } finally {
            setLoading(false);
        }
    }, [ruta, dias]);

    useEffect(() => {
        load();
    }, [load]);

    useTiempoReal(AREAS[ruta] ?? [], load, 1500);

    return { dias, setDias, data, loading, error, load };
}
