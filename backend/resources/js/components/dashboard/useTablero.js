import { useCallback, useEffect, useState } from 'react';
import api from '../../lib/api';

/** Las cifras de un tablero para el periodo elegido. */
export default function useTablero(ruta) {
    const [dias, setDias] = useState(30);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await api.get(`${ruta}?dias=${dias}`);
            setData(res.data);
        } catch {
            setError('No se pudo cargar el tablero.');
        } finally {
            setLoading(false);
        }
    }, [ruta, dias]);

    useEffect(() => {
        load();
    }, [load]);

    return { dias, setDias, data, loading, error, load };
}
