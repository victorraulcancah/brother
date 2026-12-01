import { useMemo } from 'react';
import {
    ArrowRight,
    BadgeCheck,
    ChartColumnStacked,
    CircleCheck,
    CircleX,
    Clock,
    FileCheck2,
    FileText,
    FlaskConical,
    Landmark,
    Percent,
    Send,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Button, cn } from '../ui';
import { TarjetaResumen } from '../ui/ConResumen';
import Aparece from './Aparece';
import Cifra from './Cifra';
import { useVisto } from './movimiento';
import { Anillo } from './graficos';
import { Apartado, Marco, Vacio } from './tarjetas';
import { ESTADOS, ESTILO_GLOBO, SERIES } from './colores';
import { compacto, money, num, serieDeComprobantes } from './formato';

const ESTADO_FILA = {
    pendiente: { texto: 'Por enviar', color: 'amber' },
    enviando: { texto: 'Enviando', color: 'amber' },
    error: { texto: 'Con error', color: 'red' },
    rechazado: { texto: 'Rechazado', color: 'red' },
};

/** La parte del Escritorio sobre boletas, facturas y notas ante SUNAT. */
export default function FacturacionElectronica({ datos, rango, ir }) {
    const { ventas, sin_resolver: pendientes } = datos;
    const pruebas = datos.entorno !== 'produccion';
    const sinNada = datos.emitidos === 0 && pendientes.lista.length === 0;

    const tarjetas = [
        { label: 'Facturado', valor: datos.facturado, formato: money, icono: FileCheck2, tono: 'modulo' },
        { label: 'IGV', valor: datos.igv, formato: money, icono: Percent, tono: 'neutro' },
        { label: 'Por enviar', valor: pendientes.por_enviar, icono: Send, tono: 'ambar' },
        { label: 'Rechazados', valor: pendientes.rechazados, icono: CircleX, tono: 'rojo' },
        {
            label: 'Ventas con comprobante',
            valor: ventas.con_comprobante,
            parte: ventas.total > 0 ? ventas.con_comprobante / ventas.total : 0,
            icono: BadgeCheck,
            tono: 'verde',
            vista: '/notas-venta',
        },
    ];

    return (
        <>
            <Apartado
                titulo="Facturación electrónica"
                icono={FileCheck2}
                derecha={
                    <div className="flex items-center gap-2">
                        <span
                            title={pruebas ? 'Los comprobantes van al servidor de pruebas de SUNAT' : 'Los comprobantes son reales'}
                            className={cn(
                                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold',
                                pruebas ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800',
                            )}
                        >
                            {pruebas ? (
                                <FlaskConical aria-hidden="true" className="h-3.5 w-3.5" />
                            ) : (
                                <Landmark aria-hidden="true" className="h-3.5 w-3.5" />
                            )}
                            {pruebas ? 'Modo pruebas' : 'Producción'}
                        </span>
                        <Button size="sm" variant="secondary" onClick={() => ir('/comprobantes')}>
                            Comprobantes <ArrowRight aria-hidden="true" className="h-4 w-4" />
                        </Button>
                    </div>
                }
            />

            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-5">
                {tarjetas.map(({ valor, formato = num, vista = '/comprobantes', ...tarjeta }, i) => (
                    <Aparece key={tarjeta.label} retraso={i * 60}>
                        <TarjetaResumen
                            {...tarjeta}
                            valor={<Cifra valor={valor} formato={formato} />}
                            ayuda={vista === '/comprobantes' ? 'Abrir comprobantes' : 'Abrir notas de venta'}
                            onClick={() => ir(vista)}
                        />
                    </Aparece>
                ))}
            </div>

            {sinNada ? (
                <Aparece>
                    <Marco titulo="Comprobantes del periodo" icono={ChartColumnStacked}>
                        <Vacio icono={FileText} texto="Todavía no hay boletas ni facturas en este periodo" />
                    </Marco>
                </Aparece>
            ) : (
                <>
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                        <Aparece className="xl:col-span-2">
                            <PorDia rango={rango} filas={datos.por_dia} />
                        </Aparece>
                        <Aparece retraso={90}>
                            <RespuestaDeSunat estados={datos.estados} />
                        </Aparece>
                    </div>

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                        <Aparece>
                            <PorTipo tipos={datos.tipos} />
                        </Aparece>
                        <Aparece retraso={90}>
                            <BaseEImpuesto datos={datos} />
                        </Aparece>
                        <Aparece retraso={180}>
                            <Pendientes pendientes={pendientes} ir={ir} />
                        </Aparece>
                    </div>
                </>
            )}
        </>
    );
}

function PorDia({ rango, filas }) {
    const visto = useVisto();
    const puntos = useMemo(() => serieDeComprobantes(rango, filas), [rango, filas]);

    return (
        <Marco
            titulo="Boletas y facturas emitidas"
            icono={ChartColumnStacked}
            derecha={
                <div className="flex items-center gap-3 text-xs text-warm-500">
                    {[
                        ['Boletas', SERIES[0]],
                        ['Facturas', SERIES[1]],
                    ].map(([nombre, color]) => (
                        <span key={nombre} className="inline-flex items-center gap-1.5">
                            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
                            {nombre}
                        </span>
                    ))}
                </div>
            }
        >
            {filas.length ? (
                <div className="h-72">
                    {visto && (
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={puntos} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                                <CartesianGrid vertical={false} stroke="#eef2f7" />
                                <XAxis dataKey="etiqueta" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} minTickGap={24} />
                                <YAxis tickFormatter={compacto} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} width={52} />
                                <Tooltip formatter={(v) => money(v)} contentStyle={ESTILO_GLOBO} cursor={{ fill: '#f1f5f9' }} />
                                <Bar dataKey="boletas" name="Boletas" stackId="a" fill={SERIES[0]} maxBarSize={34} stroke="#fff" animationDuration={900} />
                                <Bar
                                    dataKey="facturas"
                                    name="Facturas"
                                    stackId="a"
                                    fill={SERIES[1]}
                                    maxBarSize={34}
                                    stroke="#fff"
                                    radius={[4, 4, 0, 0]}
                                    animationDuration={900}
                                />
                            </BarChart>
                        </ResponsiveContainer>
                    )}
                </div>
            ) : (
                <Vacio icono={ChartColumnStacked} texto="Sin boletas ni facturas en este periodo" className="h-72" />
            )}
        </Marco>
    );
}

function RespuestaDeSunat({ estados }) {
    const partes = useMemo(
        () => [
            { nombre: 'Aceptados', valor: estados.aceptados, color: ESTADOS.bien },
            { nombre: 'Por enviar', valor: estados.por_enviar, color: ESTADOS.atencion },
            { nombre: 'Rechazados', valor: estados.rechazados, color: ESTADOS.mal },
        ],
        [estados],
    );

    return (
        <Marco titulo="Estado ante SUNAT" icono={CircleCheck}>
            {partes.some((p) => p.valor > 0) ? (
                <Anillo partes={partes} formato={num} centro="Emitidos" />
            ) : (
                <Vacio icono={CircleCheck} texto="Sin comprobantes en este periodo" />
            )}
        </Marco>
    );
}

function PorTipo({ tipos }) {
    const mayor = Math.max(1, ...tipos.map((t) => t.cantidad));

    return (
        <Marco titulo="Por tipo de comprobante" icono={FileText}>
            <ul className="space-y-3">
                {tipos.map((t, i) => (
                    <li key={t.tipo}>
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                            <span className="min-w-0 truncate font-medium text-warm-900">{t.nombre}</span>
                            <span className="shrink-0">
                                <span className="mr-2 text-xs text-warm-500 tabular-nums">{money(t.total)}</span>
                                <span className="font-bold tabular-nums text-warm-900">{num(t.cantidad)}</span>
                            </span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                            <div
                                className="h-full origin-left rounded-full bg-primary-600 transition-[width] duration-500 motion-safe:animate-crecer"
                                style={{ width: `${(t.cantidad / mayor) * 100}%`, animationDelay: `${150 + i * 80}ms` }}
                            />
                        </div>
                    </li>
                ))}
            </ul>
        </Marco>
    );
}

/** Cómo se compone lo facturado: la base según su afectación y el IGV. */
function BaseEImpuesto({ datos }) {
    const partes = [
        ['Gravado', datos.gravadas, SERIES[0]],
        ['IGV', datos.igv, SERIES[1]],
        ['Exonerado', datos.exoneradas, SERIES[2]],
        ['Inafecto', datos.inafectas, SERIES[3]],
    ];
    const total = partes.reduce((suma, [, valor]) => suma + Math.max(0, valor), 0);

    return (
        <Marco titulo="Base e impuesto" icono={Percent}>
            {total > 0 ? (
                <div className="flex flex-1 flex-col justify-between gap-4">
                    <div>
                        <p className="text-xs text-warm-500">Total facturado</p>
                        <p className="text-2xl font-extrabold tracking-tight text-warm-900 tabular-nums">
                            <Cifra valor={datos.facturado} formato={money} />
                        </p>
                    </div>
                    <div aria-hidden="true" className="flex h-3 origin-left gap-0.5 overflow-hidden rounded-full bg-slate-100 motion-safe:animate-crecer">
                        {partes
                            .filter(([, valor]) => valor > 0)
                            .map(([nombre, valor, color]) => (
                                <span key={nombre} title={`${nombre}: ${money(valor)}`} style={{ flex: `${valor} 0 0`, backgroundColor: color }} />
                            ))}
                    </div>
                    <ul className="space-y-2">
                        {partes.map(([nombre, valor, color]) => (
                            <li key={nombre} className="flex items-center gap-2 text-xs">
                                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
                                <span className="flex-1 text-warm-500">{nombre}</span>
                                <span className="font-semibold tabular-nums text-warm-900">{money(valor)}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            ) : (
                <Vacio icono={Percent} texto="Nada facturado en este periodo" />
            )}
        </Marco>
    );
}

/** Lo que SUNAT todavía no aceptó, sea del periodo que sea. */
function Pendientes({ pendientes, ir }) {
    const cuantos = pendientes.por_enviar + pendientes.rechazados;

    return (
        <Marco
            titulo="Pendientes con SUNAT"
            icono={Clock}
            derecha={cuantos > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">{cuantos}</span>}
        >
            {pendientes.lista.length ? (
                <ul className="space-y-1.5">
                    {pendientes.lista.map((c) => {
                        const estado = ESTADO_FILA[c.estado] ?? { texto: c.estado, color: 'gray' };
                        return (
                            <li key={c.id}>
                                <button
                                    type="button"
                                    onClick={() => ir('/comprobantes')}
                                    title={`Abrir comprobantes (${c.documento})`}
                                    className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-left transition hover:bg-primary-600/10"
                                >
                                    <span className="min-w-0">
                                        <span className="block truncate text-sm font-semibold text-warm-900">{c.documento}</span>
                                        <span className="block truncate text-xs text-warm-500">{c.cliente}</span>
                                    </span>
                                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                                        <span className="text-xs font-bold tabular-nums text-warm-900">{money(c.total)}</span>
                                        <Badge variant={estado.color}>{estado.texto}</Badge>
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <Vacio icono={CircleCheck} texto="Todo está aceptado por SUNAT" />
            )}
        </Marco>
    );
}
