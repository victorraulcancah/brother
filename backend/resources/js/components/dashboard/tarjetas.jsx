import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '../ui';
import { money, num, variacion } from './formato';
import Cifra from './Cifra';

/** Los degradados de los indicadores. */
const FONDOS = {
    azul: 'from-blue-600 to-indigo-500',
    verde: 'from-emerald-600 to-teal-500',
    violeta: 'from-violet-600 to-fuchsia-500',
    naranja: 'from-orange-500 to-amber-500',
};

/** La píldora "+12 %" frente al periodo anterior. */
export function Cambio({ actual, anterior }) {
    const pct = variacion(actual, anterior);
    const plano = pct === null || Math.abs(pct) < 0.5;
    const Icono = plano ? Minus : pct > 0 ? TrendingUp : TrendingDown;
    const texto =
        pct === null ? 'Sin base' : `${pct > 0 && !plano ? '+' : ''}${num(Math.round(plano ? 0 : pct))} %`;

    return (
        <span
            title={pct === null ? 'El periodo anterior no tiene datos' : 'Frente al periodo anterior'}
            className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                plano ? 'bg-slate-100 text-slate-600' : pct > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700',
            )}
        >
            <Icono aria-hidden="true" className="h-3 w-3" />
            {texto}
        </span>
    );
}

/**
 * Una cifra principal; con `anterior` se compara con el periodo de antes y con
 * `onClick` abre la vista de la que sale.
 */
export function Indicador({ label, icono: Icono, fondo = 'azul', actual, anterior, formato = money, onClick }) {
    const compara = anterior !== undefined && anterior !== null;
    const Caja = onClick ? 'button' : 'div';

    return (
        <Caja
            {...(onClick && { type: 'button', onClick, title: `Abrir: ${label}` })}
            className={cn(
                'group relative block w-full overflow-hidden rounded-2xl border border-edge bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md',
                onClick && 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-600',
            )}
        >
            {/* El mismo icono, grande y tenue, como marca de fondo. */}
            <Icono
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-4 -right-3 h-24 w-24 text-slate-900/[0.04] transition-transform duration-500 motion-safe:group-hover:-rotate-12 motion-safe:group-hover:scale-110"
            />

            <div className="flex items-start justify-between gap-2">
                <span
                    className={cn(
                        'grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br text-white shadow-sm transition-transform motion-safe:group-hover:scale-110',
                        FONDOS[fondo],
                    )}
                >
                    <Icono aria-hidden="true" className="h-5 w-5" />
                </span>
                {compara && <Cambio actual={actual} anterior={anterior} />}
            </div>

            <p className="mt-3 text-xs font-medium text-warm-500">{label}</p>
            <p className="truncate text-2xl font-extrabold tracking-tight text-warm-900 tabular-nums" title={formato(actual)}>
                <Cifra valor={actual} formato={formato} />
            </p>
            <p className="mt-0.5 text-xs text-warm-500">
                {compara ? (
                    <>
                        Antes: <span className="font-semibold tabular-nums">{formato(anterior)}</span>
                    </>
                ) : (
                    'A hoy'
                )}
            </p>
        </Caja>
    );
}

/** La forma de un tablero mientras llegan los primeros datos. */
export function Esqueleto() {
    return (
        <div aria-busy="true" className="animate-pulse space-y-4">
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-36 rounded-2xl bg-white" />
                ))}
            </div>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <div className="h-96 rounded-2xl bg-white xl:col-span-2" />
                <div className="h-96 rounded-2xl bg-white" />
            </div>
        </div>
    );
}

/** La tarjeta de un gráfico o de una lista. */
export function Marco({ titulo, icono: Icono, derecha, className, children }) {
    return (
        <section className={cn('flex min-w-0 flex-col rounded-2xl border border-edge bg-white p-4 shadow-sm', className)}>
            <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="inline-flex min-w-0 items-center gap-2 text-sm font-bold text-warm-900">
                    {Icono && (
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary-600/10 text-primary-700">
                            <Icono aria-hidden="true" className="h-4 w-4" />
                        </span>
                    )}
                    <span className="truncate">{titulo}</span>
                </h3>
                {derecha}
            </header>
            {children}
        </section>
    );
}

export function Vacio({ icono: Icono, texto, className }) {
    return (
        <div className={cn('flex min-h-32 flex-1 flex-col items-center justify-center gap-2 rounded-xl bg-slate-50 px-4 text-center', className)}>
            {Icono && <Icono aria-hidden="true" className="h-6 w-6 text-slate-300" />}
            <p className="text-xs text-warm-500">{texto}</p>
        </div>
    );
}

/** El título de una parte del tablero, con lo que se puede hacer desde ahí. */
export function Apartado({ titulo, icono: Icono, derecha }) {
    return (
        <header className="flex flex-wrap items-center gap-3 pt-2">
            <span className="sys-gradient grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white shadow-sm">
                <Icono aria-hidden="true" className="h-4 w-4" />
            </span>
            <h2 className="text-base font-extrabold tracking-tight text-warm-900">{titulo}</h2>
            <span aria-hidden="true" className="h-px min-w-6 flex-1 bg-edge" />
            {derecha}
        </header>
    );
}
