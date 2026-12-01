import { useMemo } from 'react';
import { ArrowRight, ChartArea, ChartColumn, ChartPie, ListChecks, Trophy } from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Button } from '../ui';
import { useVisto } from './movimiento';
import { Anillo, Ranking } from './graficos';
import { AntiguedadDeDeudas, CuandoSeVende } from './negocio';
import { Marco, Vacio } from './tarjetas';
import { ESTADOS, ESTILO_GLOBO, RESTO, SERIES } from './colores';
import { compacto, formatos, serieDeCampos } from './formato';

const TONOS = { rojo: 'red', ambar: 'amber', verde: 'green', gris: 'gray' };
const SIN_DATOS = 'Sin datos en este periodo';

/** Dibuja un gráfico del tablero de un módulo según su `tipo`. */
export default function GraficoModulo({ grafico, rango, ir }) {
    switch (grafico.tipo) {
        case 'tendencia':
            return <Tendencia grafico={grafico} rango={rango} />;
        case 'anillo':
            return <Reparto grafico={grafico} />;
        case 'ranking':
            return (
                <Ranking
                    titulo={grafico.titulo}
                    icono={Trophy}
                    filas={grafico.filas}
                    nombre="nombre"
                    campo="valor"
                    formato={formatos[grafico.formato]}
                    detalle={grafico.filas.some((f) => f.detalle) ? (f) => f.detalle : undefined}
                    vacio={SIN_DATOS}
                />
            );
        case 'lista':
            return <Lista grafico={grafico} ir={ir} />;
        case 'horas':
            return <CuandoSeVende celdas={grafico.celdas} />;
        case 'antiguedad':
            return <AntiguedadDeDeudas tramos={grafico.tramos} />;
        default:
            return null;
    }
}

function Tendencia({ grafico, rango }) {
    const visto = useVisto();
    const { series, filas, forma, formato, titulo } = grafico;
    const puntos = useMemo(
        () => serieDeCampos(rango, filas, series.map((s) => s.campo)),
        [rango, filas, series],
    );
    const escribir = formatos[formato];
    const Grafico = forma === 'area' ? AreaChart : BarChart;
    const icono = forma === 'area' ? ChartArea : ChartColumn;

    return (
        <Marco
            titulo={titulo}
            icono={icono}
            derecha={
                <div className="flex flex-wrap items-center gap-3 text-xs text-warm-500">
                    {series.map((s, i) => (
                        <span key={s.campo} className="inline-flex items-center gap-1.5">
                            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: SERIES[i] }} />
                            {s.nombre}
                            <span className="font-semibold tabular-nums text-warm-900">
                                {escribir(puntos.reduce((total, p) => total + p[s.campo], 0))}
                            </span>
                        </span>
                    ))}
                </div>
            }
        >
            {filas.length ? (
                <div className="h-64">
                    {visto && (
                        <ResponsiveContainer width="100%" height="100%">
                            <Grafico data={puntos} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
                                <CartesianGrid vertical={false} stroke="#eef2f7" />
                                <XAxis dataKey="etiqueta" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} minTickGap={24} />
                                <YAxis tickFormatter={compacto} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} width={52} />
                                <Tooltip formatter={(v) => escribir(v)} contentStyle={ESTILO_GLOBO} cursor={{ fill: '#f1f5f9' }} />
                                {series.map((s, i) =>
                                    forma === 'area' ? (
                                        <Area
                                            key={s.campo}
                                            type="monotone"
                                            dataKey={s.campo}
                                            name={s.nombre}
                                            stroke={SERIES[i]}
                                            strokeWidth={2.5}
                                            fill={SERIES[i]}
                                            fillOpacity={0.12}
                                            animationDuration={1100}
                                        />
                                    ) : (
                                        <Bar
                                            key={s.campo}
                                            dataKey={s.campo}
                                            name={s.nombre}
                                            fill={SERIES[i]}
                                            radius={[4, 4, 0, 0]}
                                            maxBarSize={24}
                                            animationDuration={900}
                                        />
                                    ),
                                )}
                            </Grafico>
                        </ResponsiveContainer>
                    )}
                </div>
            ) : (
                <Vacio icono={icono} texto={SIN_DATOS} className="h-64" />
            )}
        </Marco>
    );
}

function Reparto({ grafico }) {
    // Los estados llevan su color; lo demás, el de su puesto, y lo que sobra va en "Otros".
    const partes = useMemo(() => {
        const conColor = grafico.partes.map((p, i) => ({
            nombre: p.nombre,
            valor: p.valor,
            color: p.estado ? ESTADOS[p.estado] : SERIES[i],
        }));
        if (conColor.length <= SERIES.length) return conColor;
        const resto = conColor.slice(SERIES.length).reduce((suma, p) => suma + p.valor, 0);
        return [...conColor.slice(0, SERIES.length), { nombre: 'Otros', valor: resto, color: RESTO }];
    }, [grafico.partes]);

    return (
        <Marco titulo={grafico.titulo} icono={ChartPie}>
            {partes.some((p) => p.valor > 0) ? (
                <Anillo partes={partes} formato={formatos[grafico.formato]} centro={grafico.centro} />
            ) : (
                <Vacio icono={ChartPie} texto={SIN_DATOS} />
            )}
        </Marco>
    );
}

function Lista({ grafico, ir }) {
    return (
        <Marco
            titulo={grafico.titulo}
            icono={ListChecks}
            derecha={
                <Button size="sm" variant="ghost" onClick={() => ir(grafico.vista)} aria-label={`Abrir: ${grafico.titulo}`}>
                    Ver <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Button>
            }
        >
            {grafico.filas.length ? (
                <ul className="space-y-1.5">
                    {grafico.filas.map((f, i) => (
                        <li key={`${f.nombre}-${i}`} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2">
                            <span className="min-w-0">
                                <span className="block truncate text-sm font-medium text-warm-900" title={f.nombre}>
                                    {f.nombre}
                                </span>
                                {f.detalle && <span className="block truncate text-xs text-warm-500">{f.detalle}</span>}
                            </span>
                            {f.nota && <Badge variant={TONOS[f.tono] ?? 'gray'}>{f.nota}</Badge>}
                        </li>
                    ))}
                </ul>
            ) : (
                <Vacio icono={ListChecks} texto={grafico.vacio} />
            )}
        </Marco>
    );
}
