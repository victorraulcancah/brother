import { useEffect, useRef, useState } from 'react';
import { cn } from '../ui';
import { sinMovimiento, VistoContexto } from './movimiento';

/**
 * Lo de dentro entra deslizándose cuando se llega a él con el scroll; recién
 * entonces arrancan sus barras, cifras y gráficos.
 */
export default function Aparece({ children, className, retraso = 0 }) {
    const caja = useRef(null);
    const [visto, setVisto] = useState(() => sinMovimiento() || !('IntersectionObserver' in window));

    useEffect(() => {
        if (visto) return undefined;
        const ojo = new IntersectionObserver(
            (entradas) => {
                if (entradas.some((e) => e.isIntersecting)) setVisto(true);
            },
            { rootMargin: '0px 0px -32px 0px' },
        );
        ojo.observe(caja.current);
        return () => ojo.disconnect();
    }, [visto]);

    return (
        <VistoContexto.Provider value={visto}>
            <div
                ref={caja}
                className={cn('flex min-w-0 flex-col [&>*]:flex-1', visto ? 'motion-safe:animate-subir' : 'por-ver', className)}
                style={{ animationDelay: `${retraso}ms` }}
            >
                {children}
            </div>
        </VistoContexto.Provider>
    );
}
