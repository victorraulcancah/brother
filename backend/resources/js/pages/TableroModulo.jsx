import { memo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ArrowDownCircle,
    ArrowUpCircle,
    BadgeDollarSign,
    Banknote,
    ClipboardList,
    HandCoins,
    Package,
    PackageOpen,
    Percent,
    PiggyBank,
    ReceiptText,
    Ruler,
    Shield,
    ShoppingCart,
    Tags,
    TrendingUp,
    TriangleAlert,
    Truck,
    Users,
    Wallet,
    Warehouse,
} from 'lucide-react';
import Layout from '../components/Layout';
import PageHeader from '../components/PageHeader';
import { Alert, cn } from '../components/ui';
import Aparece from '../components/dashboard/Aparece';
import GraficoModulo from '../components/dashboard/graficoModulo';
import FacturacionElectronica from '../components/dashboard/facturacion';
import SelectorPeriodo from '../components/dashboard/SelectorPeriodo';
import useTablero from '../components/dashboard/useTablero';
import { Esqueleto, Indicador } from '../components/dashboard/tarjetas';
import { formatos } from '../components/dashboard/formato';

const TITULOS = {
    ventas: 'Tablero de ventas',
    catalogo: 'Tablero del catálogo',
    compras: 'Tablero de compras',
    inventario: 'Tablero de inventario',
    tesoreria: 'Tablero de tesorería',
    reportes: 'Tablero de reportes',
    gestion: 'Tablero de configuración',
};

/** El servidor nombra el icono de cada cifra. */
const ICONOS = {
    dinero: Banknote,
    recibo: ReceiptText,
    personas: Users,
    pedido: ClipboardList,
    producto: Package,
    etiqueta: Tags,
    marca: BadgeDollarSign,
    unidad: Ruler,
    carrito: ShoppingCart,
    camion: Truck,
    ahorro: PiggyBank,
    alerta: TriangleAlert,
    vacio: PackageOpen,
    entra: ArrowDownCircle,
    sale: ArrowUpCircle,
    caja: Wallet,
    cobrar: HandCoins,
    sube: TrendingUp,
    porcentaje: Percent,
    escudo: Shield,
    almacen: Warehouse,
};

const FONDOS = ['azul', 'verde', 'violeta', 'naranja'];

export default function TableroModulo({ modulo }) {
    const navigate = useNavigate();
    const { dias, setDias, data, loading, error, load } = useTablero(`/tableros/${modulo}`);

    return (
        <Layout>
            <PageHeader
                title={TITULOS[modulo]}
                actions={<SelectorPeriodo dias={dias} onCambiar={setDias} onActualizar={load} cargando={loading} />}
            />

            {error && <Alert variant="error" className="mb-4">{error}</Alert>}

            {data ? (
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
    return (
        <>
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                {data.indicadores.map((i, n) => (
                    <Aparece key={i.label} retraso={n * 70}>
                        <Indicador
                            label={i.label}
                            icono={ICONOS[i.icono] ?? Banknote}
                            fondo={FONDOS[n % FONDOS.length]}
                            actual={i.valor}
                            anterior={i.anterior}
                            formato={formatos[i.formato]}
                            onClick={i.vista ? () => ir(i.vista) : undefined}
                        />
                    </Aparece>
                ))}
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                {data.graficos.map((g, n) => (
                    <Aparece key={g.titulo ?? g.tipo} className={g.ancho === 2 ? 'xl:col-span-2' : undefined} retraso={(n % 3) * 90}>
                        <GraficoModulo grafico={g} rango={data.rango} ir={ir} />
                    </Aparece>
                ))}
            </div>

            {data.facturacion && <FacturacionElectronica datos={data.facturacion} rango={data.rango} ir={ir} />}
        </>
    );
});
