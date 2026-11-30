import { cn } from './cn';
import Reparto from './Reparto';

/**
 * Una tabla (o un reporte) con sus tarjetas informativas en una columna al
 * costado. En pantallas angostas las tarjetas pasan arriba, repartidas en filas.
 *
 *   cifras   — { tarjetas, reparto }, lo que devuelven las funciones de lib/resumenes
 *   cargando — mientras llegan los datos las cifras se muestran como "—"
 *   tarjetas — tarjetas propias, en vez de `cifras`
 *   ancho    — el de la columna, para tarjetas más cargadas
 */
export default function ConResumen({ cifras, cargando = false, tarjetas, ancho = 'xl:w-64', className, children }) {
    return (
        <div className={cn('flex flex-col gap-4 xl:flex-row', className)}>
            <aside aria-label="Resumen" className={cn('xl:relative xl:order-last xl:shrink-0', ancho)}>
                {/* Suelta del flujo en pantallas anchas: el alto lo marca la tabla, no las tarjetas. */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] xl:absolute xl:inset-0 xl:flex xl:flex-col xl:overflow-y-auto xl:pb-1 xl:[&>*]:shrink-0">
                    {tarjetas ?? (
                        <>
                            {cifras?.tarjetas.map((c) => (
                                <TarjetaResumen key={c.label} {...c} cargando={cargando} />
                            ))}
                            {cifras?.reparto && <Reparto {...cifras.reparto} cargando={cargando} />}
                        </>
                    )}
                </div>
            </aside>
            <div className="min-w-0 flex-1">{children}</div>
        </div>
    );
}

/** El color de una tarjeta según lo que cuenta. */
const TONOS = {
    neutro: { franja: 'bg-slate-400', chip: 'bg-slate-100 text-slate-600' },
    modulo: { franja: 'bg-primary-600', chip: 'bg-primary-600/10 text-primary-700' },
    verde: { franja: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-700' },
    ambar: { franja: 'bg-amber-500', chip: 'bg-amber-50 text-amber-700' },
    rojo: { franja: 'bg-rose-500', chip: 'bg-rose-50 text-rose-700' },
};

/**
 * Una cifra con su icono. Con `parte` (de 0 a 1) dice además qué porcentaje del
 * total es, con una barra al pie.
 */
export function TarjetaResumen({ label, valor, icono: Icono, tono = 'neutro', parte, cargando = false }) {
    const estilo = TONOS[tono] ?? TONOS.neutro;
    const pct = parte === undefined || cargando ? null : Math.round(Math.min(1, Math.max(0, parte)) * 100);

    return (
        <div className="group relative overflow-hidden rounded-xl border border-edge bg-white shadow-sm transition-shadow hover:shadow-md">
            <span aria-hidden="true" className={cn('absolute inset-y-0 left-0 w-1', estilo.franja)} />

            <div className="flex items-center gap-3 py-2.5 pl-4 pr-3">
                {Icono && (
                    <span
                        className={cn(
                            'grid h-10 w-10 shrink-0 place-items-center rounded-xl transition-transform group-hover:scale-105',
                            estilo.chip,
                        )}
                    >
                        <Icono aria-hidden="true" className="h-5 w-5" />
                    </span>
                )}
                <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-warm-500" title={label}>
                        {label}
                    </p>
                    {/* Si la cifra no deja sitio, el porcentaje baja: nunca se recorta. */}
                    <div className="flex flex-wrap items-center justify-between gap-x-2">
                        <p className="truncate text-lg font-extrabold leading-tight tracking-tight text-warm-900 tabular-nums">
                            {cargando ? '—' : valor}
                        </p>
                        {pct !== null && (
                            <span className={cn('shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold', estilo.chip)}>
                                {pct}%
                            </span>
                        )}
                    </div>
                </div>
            </div>

            {pct !== null && (
                <div aria-hidden="true" className="h-1 bg-slate-100">
                    <span
                        className={cn('block h-full transition-[width] duration-500', estilo.franja)}
                        style={{ width: `${pct}%` }}
                    />
                </div>
            )}
        </div>
    );
}
