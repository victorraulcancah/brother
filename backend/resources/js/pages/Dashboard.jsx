import { memo, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ArrowRight,
    Banknote,
    Coins,
    HandCoins,
    LayoutDashboard,
    PiggyBank,
    Receipt,
    ReceiptText,
    TrendingUp,
    TriangleAlert,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { gruposPara } from '../config/navigation';
import Layout from '../components/Layout';
import PageHeader from '../components/PageHeader';
import { Alert, cn } from '../components/ui';
import { TarjetaResumen } from '../components/ui/ConResumen';
import { TendenciaVentas, VentasPorCategoria } from '../components/dashboard/graficos';
import { Apartado, Esqueleto, Indicador } from '../components/dashboard/tarjetas';
import Aparece from '../components/dashboard/Aparece';
import Cifra from '../components/dashboard/Cifra';
import SelectorPeriodo from '../components/dashboard/SelectorPeriodo';
import useTablero from '../components/dashboard/useTablero';
import { money, num, serieDeVentas } from '../components/dashboard/formato';

/** El resumen general del negocio. El detalle vive en el tablero de cada módulo. */
export default function Dashboard() {
    const navigate = useNavigate();
    const { dias, setDias, data, loading, error, load } = useTablero('/dashboard');

    return (
        <Layout>
            <PageHeader
                title="Escritorio"
                actions={<SelectorPeriodo dias={dias} onCambiar={setDias} onActualizar={load} cargando={loading} />}
            />

            {error && <Alert variant="error" className="mb-4">{error}</Alert>}

            {data ? (
                // Al cambiar de periodo lo anterior queda a la vista, atenuado, hasta que llegue lo nuevo.
                <div className={cn('space-y-4 transition-opacity', loading && 'pointer-events-none opacity-60')}>
                    <Contenido data={data} ir={navigate} />
                </div>
            ) : (
                loading && <Esqueleto />
            )}
        </Layout>
    );
}

/** Con memoria: pedir datos nuevos no vuelve a dibujar lo que ya está. */
const Contenido = memo(function Contenido({ data, ir }) {
    const k = data.kpis;
    const antes = data.anterior;
    const puntos = useMemo(() => serieDeVentas(data.rango, data.ventas_por_dia ?? [], data.anterior), [data]);

    return (
        <>
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                {[
                    { label: 'Ventas', icono: Banknote, fondo: 'azul', actual: k.ventas_total, anterior: antes?.ventas_total },
                    { label: 'Ganancia estimada', icono: TrendingUp, fondo: 'verde', actual: k.margen_estimado, anterior: antes?.margen_estimado },
                    { label: 'Ticket promedio', icono: Receipt, fondo: 'violeta', actual: k.ticket_promedio, anterior: antes?.ticket_promedio },
                    { label: 'N° de ventas', icono: ReceiptText, fondo: 'naranja', actual: k.num_ventas, anterior: antes?.num_ventas, formato: num },
                ].map((indicador, i) => (
                    <Aparece key={indicador.label} retraso={i * 70}>
                        <Indicador {...indicador} />
                    </Aparece>
                ))}
            </div>

            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                {[
                    { label: 'Por cobrar', valor: k.por_cobrar, formato: money, icono: HandCoins, tono: 'ambar', vista: '/cuentas-por-cobrar' },
                    { label: 'Por pagar', valor: k.por_pagar, formato: money, icono: Coins, tono: 'rojo', vista: '/cuentas-por-pagar' },
                    { label: 'Capital en stock', valor: k.capital_inmovilizado, formato: money, icono: PiggyBank, tono: 'modulo', vista: '/existencias' },
                    { label: 'Alertas de stock', valor: k.productos_alerta, formato: num, icono: TriangleAlert, tono: 'rojo', vista: '/existencias' },
                ].map(({ vista, valor, formato, ...tarjeta }, i) => (
                    <Aparece key={tarjeta.label} retraso={280 + i * 60}>
                        <TarjetaResumen
                            {...tarjeta}
                            valor={<Cifra valor={valor} formato={formato} />}
                            ayuda={`Abrir ${tarjeta.label.toLowerCase()}`}
                            onClick={() => ir(vista)}
                        />
                    </Aparece>
                ))}
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <Aparece className="xl:col-span-2">
                    <TendenciaVentas puntos={puntos} total={k.ventas_total} totalAnterior={antes?.ventas_total} />
                </Aparece>
                <Aparece retraso={90}>
                    <VentasPorCategoria categorias={data.ventas_por_categoria} />
                </Aparece>
            </div>

            <Tableros ir={ir} />
        </>
    );
});

/** La entrada al tablero de cada módulo, con su color. */
function Tableros({ ir }) {
    const { user } = useAuth();

    return (
        <>
            <Apartado titulo="Tableros por módulo" icono={LayoutDashboard} />
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4 2xl:grid-cols-7">
                {gruposPara(user).map(({ id, sys, label, icon: Icono }, i) => (
                    <Aparece key={id} retraso={i * 50}>
                        <button
                            type="button"
                            data-sys={sys}
                            onClick={() => ir(`/${sys}/tablero`)}
                            className="group flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-edge bg-white p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-600"
                        >
                            <span className="sys-gradient grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white shadow-sm transition-transform motion-safe:group-hover:scale-110">
                                <Icono aria-hidden="true" className="h-5 w-5" />
                            </span>
                            <span className="min-w-0 flex-1 truncate text-sm font-bold text-warm-900">{label}</span>
                            <ArrowRight
                                aria-hidden="true"
                                className="h-4 w-4 shrink-0 text-primary-600 transition-transform motion-safe:group-hover:translate-x-1"
                            />
                        </button>
                    </Aparece>
                ))}
            </div>
        </>
    );
}
