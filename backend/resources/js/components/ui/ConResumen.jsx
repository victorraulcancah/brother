import { cn } from './cn';

/**
 * Una tabla (o un reporte) con sus tarjetas informativas en una columna al
 * costado. En pantallas angostas las tarjetas pasan arriba, repartidas en filas.
 *
 *   cifras   — [{ label, valor, tono }], una tarjeta por cada una
 *   cargando — mientras llegan los datos las cifras se muestran como "—"
 *   tarjetas — tarjetas propias, en vez de `cifras`
 *   ancho    — el de la columna, para tarjetas más cargadas
 */
export default function ConResumen({ cifras = [], cargando = false, tarjetas, ancho = 'xl:w-56', className, children }) {
    return (
        <div className={cn('flex flex-col gap-4 xl:flex-row', className)}>
            <aside aria-label="Resumen" className={cn('xl:relative xl:order-last xl:shrink-0', ancho)}>
                {/* Suelta del flujo en pantallas anchas: el alto lo marca la tabla, no las tarjetas. */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] xl:absolute xl:inset-0 xl:flex xl:flex-col xl:overflow-y-auto xl:[&>*]:shrink-0">
                    {tarjetas ??
                        cifras.map((c) => <TarjetaResumen key={c.label} {...c} valor={cargando ? '—' : c.valor} />)}
                </div>
            </aside>
            <div className="min-w-0 flex-1">{children}</div>
        </div>
    );
}

/** Una cifra con su nombre. `tono` es el color de la cifra. */
export function TarjetaResumen({ label, valor, tono = 'text-warm-900' }) {
    return (
        <div className="rounded-xl border border-edge bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-warm-500">{label}</p>
            <p className={cn('mt-1 truncate text-xl font-bold', tono)}>{valor}</p>
        </div>
    );
}
