import { useMemo } from 'react';
import { ArrowLeftRight, CalendarClock, ChartColumn, Clock3, PiggyBank } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useVisto } from './movimiento';
import { Anillo } from './graficos';
import { Marco, Vacio } from './tarjetas';
import { ESTILO_GLOBO, SERIES } from './colores';
import { compacto, money, num, serieDeVentasYCompras } from './formato';

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
/** De pocas a muchas ventas: un solo azul, de claro a oscuro. */
const INTENSIDAD = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#1c5cab'];

const Leyenda = ({ series }) => (
    <div className="flex flex-wrap items-center gap-3 text-xs text-warm-500">
        {series.map(([nombre, color, valor]) => (
            <span key={nombre} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
                {nombre}
                {valor !== undefined && <span className="font-semibold tabular-nums text-warm-900">{money(valor)}</span>}
            </span>
        ))}
    </div>
);

/** En qué día de la semana y a qué hora se registran las ventas. */
export function CuandoSeVende({ celdas }) {
    const { horas, porCelda, mayor, mejor } = useMemo(() => {
        const con = celdas.map((c) => c.hora);
        // Siempre al menos el horario de atención, para que la forma no salte.
        const desde = Math.min(8, ...con);
        const hasta = Math.max(19, ...con);
        return {
            horas: Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i),
            porCelda: new Map(celdas.map((c) => [`${c.dia}-${c.hora}`, c])),
            mayor: Math.max(1, ...celdas.map((c) => c.ventas)),
            mejor: celdas.reduce((m, c) => (!m || c.ventas > m.ventas ? c : m), null),
        };
    }, [celdas]);

    const color = (ventas) => INTENSIDAD[Math.ceil((ventas / mayor) * INTENSIDAD.length) - 1];

    return (
        <Marco
            titulo="Cuándo se vende"
            icono={Clock3}
            derecha={
                mejor && (
                    <span className="rounded-full bg-primary-600/10 px-2.5 py-1 text-[11px] font-bold text-primary-700">
                        Hora fuerte: {DIAS[mejor.dia - 1]} {mejor.hora}:00
                    </span>
                )
            }
        >
            {celdas.length ? (
                <div className="flex flex-1 flex-col justify-between gap-3">
                    <div className="overflow-x-auto">
                        <div
                            role="table"
                            aria-label="Ventas por día y hora"
                            className="grid min-w-[34rem] gap-1"
                            style={{ gridTemplateColumns: `2.5rem repeat(${horas.length}, minmax(0, 1fr))` }}
                        >
                            {DIAS.map((dia, d) => (
                                <div key={dia} role="row" className="contents">
                                    <span role="rowheader" className="self-center text-[11px] font-medium text-warm-500">
                                        {dia}
                                    </span>
                                    {horas.map((hora, h) => {
                                        const celda = porCelda.get(`${d + 1}-${hora}`);
                                        const texto = celda
                                            ? `${dia} ${hora}:00 · ${num(celda.ventas)} ${celda.ventas === 1 ? 'venta' : 'ventas'} · ${money(celda.total)}`
                                            : `${dia} ${hora}:00 · sin ventas`;
                                        return (
                                            <span
                                                key={hora}
                                                role="cell"
                                                aria-label={texto}
                                                title={texto}
                                                className="h-8 rounded-md transition hover:ring-2 hover:ring-slate-900/40 motion-safe:animate-[fade-in_0.5s_ease-out_backwards]"
                                                style={{
                                                    backgroundColor: celda ? color(celda.ventas) : '#f1f5f9',
                                                    animationDelay: `${(h + d) * 30}ms`,
                                                }}
                                            />
                                        );
                                    })}
                                </div>
                            ))}
                            <span aria-hidden="true" />
                            {horas.map((hora) => (
                                <span key={hora} aria-hidden="true" className="text-center text-[10px] tabular-nums text-warm-500">
                                    {hora}
                                </span>
                            ))}
                        </div>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 text-[11px] text-warm-500">
                        Menos
                        {INTENSIDAD.map((c) => (
                            <span key={c} aria-hidden="true" className="h-3 w-5 rounded-[3px]" style={{ backgroundColor: c }} />
                        ))}
                        Más
                    </div>
                </div>
            ) : (
                <Vacio icono={Clock3} texto="Sin ventas en este periodo" />
            )}
        </Marco>
    );
}

export function VentasYCompras({ rango, ventas, compras }) {
    const visto = useVisto();
    const puntos = useMemo(() => serieDeVentasYCompras(rango, ventas, compras), [rango, ventas, compras]);
    const suma = (campo) => puntos.reduce((total, p) => total + p[campo], 0);
    const vendido = suma('ventas');
    const comprado = suma('compras');

    return (
        <Marco
            titulo="Ventas frente a compras"
            icono={ArrowLeftRight}
            derecha={
                <Leyenda
                    series={[
                        ['Ventas', SERIES[0], vendido],
                        ['Compras', SERIES[1], comprado],
                    ]}
                />
            }
        >
            {vendido > 0 || comprado > 0 ? (
                <div className="h-64">
                    {visto && (
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={puntos} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
                                <CartesianGrid vertical={false} stroke="#eef2f7" />
                                <XAxis dataKey="etiqueta" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} minTickGap={24} />
                                <YAxis tickFormatter={compacto} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} width={52} />
                                <Tooltip formatter={(v) => money(v)} contentStyle={ESTILO_GLOBO} cursor={{ fill: '#f1f5f9' }} />
                                <Bar dataKey="ventas" name="Ventas" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={22} animationDuration={900} />
                                <Bar dataKey="compras" name="Compras" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={22} animationDuration={900} />
                            </BarChart>
                        </ResponsiveContainer>
                    )}
                </div>
            ) : (
                <Vacio icono={ChartColumn} texto="Sin ventas ni compras en este periodo" className="h-64" />
            )}
        </Marco>
    );
}

/** Lo que nos deben y lo que debemos, según cuánto lleva vencido. Es a hoy. */
export function AntiguedadDeDeudas({ tramos }) {
    const mayor = Math.max(1, ...tramos.flatMap((t) => [t.por_cobrar, t.por_pagar]));
    const hay = tramos.some((t) => t.por_cobrar > 0 || t.por_pagar > 0);
    const lados = [
        ['por_cobrar', 'Por cobrar', SERIES[0]],
        ['por_pagar', 'Por pagar', SERIES[1]],
    ];

    return (
        <Marco
            titulo="Deudas por antigüedad (a hoy)"
            icono={CalendarClock}
            derecha={<Leyenda series={lados.map(([, nombre, color]) => [nombre, color])} />}
        >
            {hay ? (
                <div className="flex flex-1 flex-col justify-around gap-3">
                    {tramos.map((tramo, i) => (
                        <div key={tramo.tramo} className="grid grid-cols-[6.5rem_1fr] items-center gap-3">
                            <span className="text-xs font-semibold text-warm-900">{tramo.tramo}</span>
                            <div className="space-y-1">
                                {lados.map(([campo, nombre, color]) => (
                                    <div key={campo} className="flex items-center gap-2" title={`${nombre} · ${tramo.tramo}: ${money(tramo[campo])}`}>
                                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                                            <div
                                                className="h-full origin-left rounded-full transition-[width] duration-500 motion-safe:animate-crecer"
                                                style={{
                                                    width: `${(tramo[campo] / mayor) * 100}%`,
                                                    backgroundColor: color,
                                                    animationDelay: `${150 + i * 90}ms`,
                                                }}
                                            />
                                        </div>
                                        <span className="w-24 shrink-0 text-right text-xs font-semibold tabular-nums text-warm-900">
                                            <span className="sr-only">{nombre}: </span>
                                            {money(tramo[campo])}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <Vacio icono={CalendarClock} texto="No hay deudas pendientes" />
            )}
        </Marco>
    );
}

const METODOS = { efectivo: 'Efectivo', transferencia: 'Transferencia', billetera: 'Billetera digital' };

export function IngresosPorMetodo({ metodos }) {
    const partes = useMemo(
        () => metodos.map((m, i) => ({ nombre: METODOS[m.metodo] ?? m.metodo, valor: m.total, color: SERIES[i] })),
        [metodos],
    );

    return (
        <Marco titulo="Cómo entra el dinero" icono={PiggyBank}>
            {partes.some((p) => p.valor > 0) ? (
                <Anillo partes={partes} centro="Ingresos" />
            ) : (
                <Vacio icono={PiggyBank} texto="Sin ingresos en este periodo" />
            )}
        </Marco>
    );
}
