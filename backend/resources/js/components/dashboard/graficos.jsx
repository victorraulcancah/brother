import { useId, useMemo } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Banknote, ChartArea, ChartPie, CreditCard, HandCoins, Wallet } from 'lucide-react';
import { Area, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Cambio, Marco, Vacio } from './tarjetas';
import { compacto, money, num } from './formato';
import Cifra from './Cifra';
import { useVisto } from './movimiento';
import { ESTILO_GLOBO, PRINCIPAL, RESTO, SERIES } from './colores';

const ANTERIOR = RESTO;

function Globo({ active, payload, label }) {
    if (!active || !payload?.length) return null;
    const { total, anterior } = payload[0].payload;

    return (
        <div className="rounded-xl border border-edge bg-white px-3 py-2 text-xs shadow-lg">
            <p className="mb-1 font-bold text-warm-900">{label}</p>
            {[
                ['Este periodo', total, PRINCIPAL],
                ['Periodo anterior', anterior, ANTERIOR],
            ].map(([nombre, valor, color]) => (
                <p key={nombre} className="flex items-center gap-2 text-warm-500">
                    <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
                    <span className="flex-1">{nombre}</span>
                    <span className="font-semibold tabular-nums text-warm-900">{money(valor)}</span>
                </p>
            ))}
        </div>
    );
}

/** Las ventas del periodo (área) sobre las del anterior (línea punteada). */
export function TendenciaVentas({ puntos, total, totalAnterior, className }) {
    const degradado = useId().replace(/[^a-zA-Z0-9]/g, '');
    const visto = useVisto();
    const hayDatos = puntos.some((p) => p.total > 0 || p.anterior > 0);

    return (
        <Marco
            titulo="Ventas"
            icono={ChartArea}
            className={className}
            derecha={
                <div className="flex flex-wrap items-center gap-3 text-xs text-warm-500">
                    <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true" className="h-0.5 w-4 rounded-full" style={{ backgroundColor: PRINCIPAL }} />
                        Este periodo
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true" className="w-4 border-t-2 border-dashed" style={{ borderColor: ANTERIOR }} />
                        Anterior
                    </span>
                </div>
            }
        >
            <p className="mb-2 flex items-center gap-2">
                <span className="text-2xl font-extrabold tracking-tight text-warm-900 tabular-nums">
                    <Cifra valor={total} formato={money} />
                </span>
                <Cambio actual={total} anterior={totalAnterior} />
            </p>
            {hayDatos ? (
                <div className="h-72">
                    {visto && (
                        <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart data={puntos} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                                <defs>
                                    <linearGradient id={degradado} x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor={PRINCIPAL} stopOpacity={0.28} />
                                        <stop offset="100%" stopColor={PRINCIPAL} stopOpacity={0} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid vertical={false} stroke="#eef2f7" />
                                <XAxis dataKey="etiqueta" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} minTickGap={24} />
                                <YAxis tickFormatter={compacto} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} width={52} />
                                <Tooltip content={<Globo />} cursor={{ stroke: '#cbd5e1', strokeDasharray: '4 4' }} />
                                <Line type="monotone" dataKey="anterior" stroke={ANTERIOR} strokeWidth={1.5} strokeDasharray="5 5" dot={false} animationDuration={1200} />
                                <Area
                                    type="monotone"
                                    dataKey="total"
                                    stroke={PRINCIPAL}
                                    strokeWidth={2.5}
                                    fill={`url(#${degradado})`}
                                    activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }}
                                    animationDuration={1200}
                                />
                            </ComposedChart>
                        </ResponsiveContainer>
                    )}
                </div>
            ) : (
                <Vacio icono={ChartArea} texto="Sin ventas en este periodo" className="h-72" />
            )}
        </Marco>
    );
}

/**
 * Un total repartido: anillo con la cifra al centro y debajo cada parte con su
 * nombre, su valor y su porcentaje.
 *
 *   partes — [{ nombre, valor, color }], con memoria para que no se vuelva a animar
 */
export function Anillo({ partes, formato = money, centro = 'Total' }) {
    const visto = useVisto();
    const total = partes.reduce((suma, p) => suma + p.valor, 0);
    const conValor = useMemo(() => partes.filter((p) => p.valor > 0), [partes]);

    return (
        <>
            <div className="relative mx-auto h-48 w-full max-w-56">
                {visto && (
                    <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                            <Pie
                                data={conValor}
                                dataKey="valor"
                                nameKey="nombre"
                                innerRadius="72%"
                                outerRadius="100%"
                                paddingAngle={conValor.length > 1 ? 2 : 0}
                                cornerRadius={4}
                                stroke="none"
                                startAngle={90}
                                endAngle={-270}
                                animationDuration={1000}
                            >
                                {conValor.map((p) => (
                                    <Cell key={p.nombre} fill={p.color} />
                                ))}
                            </Pie>
                            <Tooltip formatter={(v) => formato(v)} contentStyle={ESTILO_GLOBO} wrapperStyle={{ zIndex: 10 }} />
                        </PieChart>
                    </ResponsiveContainer>
                )}
                <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
                    <span className="text-[11px] text-warm-500">{centro}</span>
                    <span className="text-lg font-extrabold text-warm-900 tabular-nums">
                        <Cifra valor={total} formato={formato} />
                    </span>
                </div>
            </div>
            <ul className="mt-4 space-y-2">
                {partes.map((p) => (
                    <li key={p.nombre} className="flex items-center gap-2 text-xs">
                        <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: p.color }} />
                        <span className="min-w-0 flex-1 truncate text-warm-500">{p.nombre}</span>
                        <span className="font-semibold tabular-nums text-warm-900">{formato(p.valor)}</span>
                        <span className="w-10 text-right tabular-nums text-warm-500">
                            {total > 0 ? Math.round((p.valor / total) * 100) : 0}%
                        </span>
                    </li>
                ))}
            </ul>
        </>
    );
}

/** En qué categorías se vendió; lo que no entra en los colores se junta en "Otros". */
export function VentasPorCategoria({ categorias }) {
    const partes = useMemo(() => {
        const ordenadas = [...(categorias ?? [])].sort((a, b) => b.total - a.total);
        const primeras = ordenadas.slice(0, SERIES.length).map((c, i) => ({ nombre: c.categoria, valor: c.total, color: SERIES[i] }));
        const resto = ordenadas.slice(SERIES.length).reduce((suma, c) => suma + c.total, 0);
        return resto > 0 ? [...primeras, { nombre: 'Otros', valor: resto, color: RESTO }] : primeras;
    }, [categorias]);

    return (
        <Marco titulo="Ventas por categoría" icono={ChartPie}>
            {partes.some((p) => p.valor > 0) ? <Anillo partes={partes} /> : <Vacio icono={ChartPie} texto="Sin ventas en este periodo" />}
        </Marco>
    );
}

/**
 * Los primeros de una lista, de mayor a menor, cada uno con su barra. Los valores
 * negativos (se vendió perdiendo) salen en rojo.
 *
 *   nombre  — el campo que nombra cada fila
 *   detalle — una nota corta junto a la cifra
 */
export function Ranking({
    titulo,
    icono,
    filas,
    campo,
    nombre = 'producto',
    formato = num,
    detalle,
    barra = 'bg-primary-600',
    vacio = 'Sin ventas en este periodo',
}) {
    const mayor = Math.max(1, ...(filas ?? []).map((f) => Math.abs(f[campo])));

    return (
        <Marco titulo={titulo} icono={icono}>
            {filas?.length ? (
                <ol className="space-y-2.5">
                    {filas.map((fila, i) => {
                        const valor = fila[campo];
                        return (
                            <li key={fila.id ?? fila[nombre]} className="flex items-center gap-3">
                                <span
                                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                                        i < 3 ? 'sys-gradient text-white' : 'bg-slate-100 text-slate-500'
                                    }`}
                                >
                                    {i + 1}
                                </span>
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-baseline justify-between gap-3 text-sm">
                                        <span className="min-w-0 truncate font-medium text-warm-900" title={fila[nombre]}>
                                            {fila[nombre]}
                                        </span>
                                        <span className="shrink-0">
                                            {detalle && <span className="mr-2 text-xs text-warm-500">{detalle(fila)}</span>}
                                            <span className={`font-bold tabular-nums ${valor < 0 ? 'text-rose-700' : 'text-warm-900'}`}>
                                                {formato(valor)}
                                            </span>
                                        </span>
                                    </div>
                                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                                        <div
                                            className={`h-full origin-left rounded-full transition-[width] duration-500 motion-safe:animate-crecer ${
                                                valor < 0 ? 'bg-rose-500' : barra
                                            }`}
                                            style={{ width: `${Math.max(2, (Math.abs(valor) / mayor) * 100)}%`, animationDelay: `${150 + i * 70}ms` }}
                                        />
                                    </div>
                                </div>
                            </li>
                        );
                    })}
                </ol>
            ) : (
                <Vacio icono={icono} texto={vacio} />
            )}
        </Marco>
    );
}

/** Cuánto de lo vendido se cobró al momento y cuánto quedó por cobrar. */
export function ContadoYCredito({ contado, credito }) {
    const total = contado + credito;
    const partes = [
        ['Contado', contado, Banknote, SERIES[0]],
        ['Crédito', credito, CreditCard, SERIES[1]],
    ];
    const porcentaje = (valor) => (total > 0 ? Math.round((valor / total) * 100) : 0);

    return (
        <Marco titulo="Contado y crédito" icono={HandCoins}>
            {total > 0 ? (
                <div className="flex flex-1 flex-col justify-between gap-3">
                    <div className="grid grid-cols-2 gap-3">
                        {partes.map(([nombre, valor, Icono, color]) => (
                            <div key={nombre} className="rounded-xl bg-slate-50 px-3 py-2.5">
                                <p className="flex items-center gap-1.5 text-xs text-warm-500">
                                    <Icono aria-hidden="true" className="h-4 w-4" style={{ color }} />
                                    {nombre}
                                </p>
                                <p className="mt-1 truncate text-lg font-extrabold tabular-nums text-warm-900" title={money(valor)}>
                                    {money(valor)}
                                </p>
                                <p className="text-xs font-semibold tabular-nums text-warm-500">{porcentaje(valor)}%</p>
                            </div>
                        ))}
                    </div>
                    <div
                        role="img"
                        aria-label={partes.map(([nombre, valor]) => `${nombre}: ${porcentaje(valor)}%`).join(', ')}
                        className="flex h-3 origin-left gap-0.5 overflow-hidden rounded-full bg-slate-100 motion-safe:animate-crecer"
                    >
                        {partes
                            .filter(([, valor]) => valor > 0)
                            .map(([nombre, valor, , color]) => (
                                <span key={nombre} title={`${nombre}: ${money(valor)}`} style={{ flex: `${valor} 0 0`, backgroundColor: color }} />
                            ))}
                    </div>
                </div>
            ) : (
                <Vacio icono={HandCoins} texto="Sin ventas en este periodo" />
            )}
        </Marco>
    );
}

/** Lo que entró y salió de caja, y lo que quedó. */
export function FlujoDeCaja({ caja }) {
    const de = (tipo) => caja?.find((c) => c.tipo === tipo)?.total ?? 0;
    const ingresos = de('ingreso');
    const egresos = de('egreso');
    const mayor = Math.max(1, ingresos, egresos);
    const saldo = ingresos - egresos;

    return (
        <Marco titulo="Caja del periodo" icono={Wallet}>
            {ingresos > 0 || egresos > 0 ? (
                <div className="flex flex-1 flex-col justify-between gap-3">
                    {[
                        ['Ingresos', ingresos, ArrowUpCircle, 'text-emerald-600', 'bg-emerald-500'],
                        ['Egresos', egresos, ArrowDownCircle, 'text-rose-600', 'bg-rose-500'],
                    ].map(([nombre, valor, Icono, texto, fondo]) => (
                        <div key={nombre}>
                            <div className="flex items-center gap-2 text-sm">
                                <Icono aria-hidden="true" className={`h-4 w-4 ${texto}`} />
                                <span className="flex-1 text-warm-500">{nombre}</span>
                                <span className="font-bold tabular-nums text-warm-900">{money(valor)}</span>
                            </div>
                            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
                                <div
                                    className={`h-full origin-left rounded-full transition-[width] duration-500 motion-safe:animate-crecer ${fondo}`}
                                    style={{ width: `${(valor / mayor) * 100}%` }}
                                />
                            </div>
                        </div>
                    ))}
                    <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
                        <span className="text-xs font-medium text-warm-500">Saldo</span>
                        <span className={`text-lg font-extrabold tabular-nums ${saldo < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                            {money(saldo)}
                        </span>
                    </div>
                </div>
            ) : (
                <Vacio icono={Wallet} texto="Sin movimientos de caja en este periodo" />
            )}
        </Marco>
    );
}
