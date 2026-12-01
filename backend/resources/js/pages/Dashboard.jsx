import { memo, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Banknote,
    Boxes,
    Coins,
    HandCoins,
    Hourglass,
    PackageOpen,
    PiggyBank,
    Receipt,
    ReceiptText,
    ShoppingBag,
    TrendingDown,
    TrendingUp,
    TriangleAlert,
    Trophy,
    Users,
    Wallet,
} from 'lucide-react';
import Layout from '../components/Layout';
import PageHeader from '../components/PageHeader';
import { Alert, Badge, cn } from '../components/ui';
import { TarjetaResumen } from '../components/ui/ConResumen';
import {
    ContadoYCredito,
    FlujoDeCaja,
    Ranking,
    TendenciaVentas,
    VentasPorCategoria,
} from '../components/dashboard/graficos';
import { Apartado, Esqueleto, Indicador, ListaAviso, ProductoEstrella } from '../components/dashboard/tarjetas';
import SelectorPeriodo from '../components/dashboard/SelectorPeriodo';
import useTablero from '../components/dashboard/useTablero';
import { AntiguedadDeDeudas, CuandoSeVende, IngresosPorMetodo, VentasYCompras } from '../components/dashboard/negocio';
import FacturacionElectronica from '../components/dashboard/facturacion';
import Aparece from '../components/dashboard/Aparece';
import Cifra from '../components/dashboard/Cifra';
import { money, num, serieDeVentas } from '../components/dashboard/formato';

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
    const negocio = data.negocio;
    const insights = data.insights ?? {};
    const pago = (tipo) => data.pago_tipo?.find((p) => p.tipo === tipo)?.total ?? 0;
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

            <Apartado titulo="Ventas" icono={TrendingUp} />

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <Aparece className="xl:col-span-2">
                    <TendenciaVentas puntos={puntos} total={k.ventas_total} totalAnterior={antes?.ventas_total} />
                </Aparece>
                <Aparece retraso={90}>
                    <VentasPorCategoria categorias={data.ventas_por_categoria} />
                </Aparece>
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <Aparece className="xl:col-span-2">
                    <CuandoSeVende celdas={negocio.horas} />
                </Aparece>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-1">
                    <Aparece retraso={90}>
                        <ProductoEstrella producto={insights.producto_estrella} />
                    </Aparece>
                    <Aparece retraso={180}>
                        <ContadoYCredito contado={pago('contado')} credito={pago('credito')} />
                    </Aparece>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <Aparece>
                    <Ranking titulo="Más vendidos (unidades)" icono={Trophy} filas={data.top_vendidos} campo="unidades" />
                </Aparece>
                <Aparece retraso={90}>
                    <Ranking titulo="Los que más ganancia dejan" icono={TrendingUp} filas={data.top_ganancia} campo="ganancia" formato={money} barra="bg-emerald-500" />
                </Aparece>
                <Aparece retraso={180}>
                    <Ranking
                        titulo="Mejores clientes"
                        icono={Users}
                        filas={negocio.top_clientes}
                        nombre="cliente"
                        campo="total"
                        formato={money}
                        detalle={(c) => `${num(c.ventas)} ${c.ventas === 1 ? 'venta' : 'ventas'}`}
                        barra="bg-violet-500"
                    />
                </Aparece>
            </div>

            <FacturacionElectronica datos={data.facturacion} rango={data.rango} ir={ir} />

            <Apartado titulo="Compras, caja y deudas" icono={Wallet} />

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <Aparece className="xl:col-span-2">
                    <VentasYCompras rango={data.rango} ventas={data.ventas_por_dia} compras={negocio.compras_por_dia} />
                </Aparece>
                <Aparece retraso={90}>
                    <FlujoDeCaja caja={data.caja} />
                </Aparece>
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <Aparece className="xl:col-span-2">
                    <AntiguedadDeDeudas tramos={negocio.antiguedad} />
                </Aparece>
                <Aparece retraso={90}>
                    <IngresosPorMetodo metodos={negocio.ingresos_por_metodo} />
                </Aparece>
            </div>

            <Apartado titulo="Inventario" icono={Boxes} />

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-4">
                <Aparece retraso={0}>
                    <ListaAviso
                        titulo="Reposición urgente"
                        icono={ShoppingBag}
                        filas={insights.reposicion_urgente}
                        vacio="Los más vendidos tienen stock suficiente"
                        detalle={(r) => (
                            <>
                                <span className="text-xs text-warm-500">vendió {num(r.unidades)}</span>
                                <Badge variant={r.stock <= 0 ? 'red' : 'amber'}>{num(r.stock)}</Badge>
                            </>
                        )}
                    />
                </Aparece>
                <Aparece retraso={80}>
                    <ListaAviso
                        titulo="Margen bajo"
                        icono={TrendingDown}
                        filas={insights.margen_bajo}
                        vacio="Sin datos suficientes"
                        detalle={(r) => (
                            <>
                                <span className="text-xs text-warm-500">{num(r.unidades)} u</span>
                                <Badge variant={r.margen_unitario < 0 ? 'red' : 'amber'}>{money(r.margen_unitario)}/u</Badge>
                            </>
                        )}
                    />
                </Aparece>
                <Aparece retraso={160}>
                    <ListaAviso
                        titulo="Sin rotación"
                        icono={Hourglass}
                        filas={insights.sin_rotacion}
                        vacio="Todo lo que hay en stock se ha vendido"
                        detalle={(r) => <Badge variant="gray">{num(r.stock)} en stock</Badge>}
                    />
                </Aparece>
                <Aparece retraso={240}>
                    <ListaAviso
                        titulo="Bajo stock"
                        icono={PackageOpen}
                        filas={data.bajo_stock}
                        vacio="Ningún producto bajo el mínimo"
                        detalle={(r) => (
                            <>
                                <span className="text-xs text-warm-500">mín. {num(r.minimo)}</span>
                                <Badge variant={r.stock <= 0 ? 'red' : 'amber'}>{num(r.stock)}</Badge>
                            </>
                        )}
                    />
                </Aparece>
            </div>
        </>
    );
});
