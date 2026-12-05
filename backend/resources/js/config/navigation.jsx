import {
    LayoutDashboard,
    SlidersHorizontal,
    Shield,
    Users,
    Building2,
    BookOpen,
    Package,
    Tags,
    BadgeDollarSign,
    Ruler,
    ShoppingCart,
    Truck,
    FileText,
    PackageCheck,
    Warehouse,
    ArrowLeftRight,
    ClipboardCheck,
    ShoppingBag,
    Contact,
    ReceiptText,
    ClipboardList,
    Store,
    Repeat,
    Scale,
    Handshake,
    Wallet,
    CreditCard,
    Coins,
    ArrowRightLeft,
    HandCoins,
    Receipt,
    ListChecks,
    Lock,
    BarChart3,
    LineChart,
    TrendingUp,
    FileCheck2,
    Palette,
} from 'lucide-react';

export const navigation = [
    { label: 'Dashboard', icon: LayoutDashboard, to: '/dashboard' },
    {
        label: 'Ventas',
        sys: 'ventas',
        icon: ShoppingBag,
        children: [
            { label: 'Tablero', icon: LayoutDashboard, to: '/ventas/tablero' },
            { label: 'Clientes', icon: Contact, to: '/clientes' },
            { label: 'Pedidos', icon: ClipboardList, to: '/pedidos' },
            { label: 'Notas de Venta', icon: ReceiptText, to: '/notas-venta' },
            { label: 'Comprobantes electrónicos', icon: FileCheck2, to: '/comprobantes' },
            { label: 'Guías de remisión', icon: Truck, to: '/guias-remision' },
        ],
    },
    {
        label: 'Catálogo',
        sys: 'catalogo',
        icon: BookOpen,
        children: [
            { label: 'Tablero', icon: LayoutDashboard, to: '/catalogo/tablero' },
            { label: 'Productos', icon: Package, to: '/productos' },
            { label: 'Categorías', icon: Tags, to: '/categorias' },
            { label: 'Marcas', icon: BadgeDollarSign, to: '/marcas' },
            { label: 'Unidades de medida', icon: Ruler, to: '/unidades-medida' },
        ],
    },
    {
        label: 'Compras',
        sys: 'compras',
        icon: ShoppingCart,
        children: [
            { label: 'Tablero', icon: LayoutDashboard, to: '/compras/tablero' },
            { label: 'Proveedores', icon: Truck, to: '/proveedores' },
            { label: 'Órdenes de compra', icon: FileText, to: '/ordenes-compra' },
            { label: 'Compras', icon: ShoppingBag, to: '/compras' },
            { label: 'Recepciones de compra', icon: PackageCheck, to: '/recepciones-compra' },
        ],
    },
    {
        label: 'Inventario',
        sys: 'inventario',
        icon: Warehouse,
        children: [
            { label: 'Tablero', icon: LayoutDashboard, to: '/inventario/tablero' },
            { label: 'Almacenes', icon: Store, to: '/almacenes' },
            { label: 'Existencias', icon: Warehouse, to: '/existencias' },
            { label: 'Kardex', icon: ArrowLeftRight, to: '/kardex' },
            { label: 'Traslados', icon: Repeat, to: '/transferencias' },
            { label: 'Ajustes', icon: Scale, to: '/ajustes' },
            { label: 'Tomas de inventario', icon: ClipboardCheck, to: '/tomas-inventario' },
            { label: 'Préstamos', icon: Handshake, to: '/prestamos' },
        ],
    },
    {
        label: 'Tesorería',
        sys: 'tesoreria',
        icon: Wallet,
        children: [
            { label: 'Tablero', icon: LayoutDashboard, to: '/tesoreria/tablero' },
            { label: 'Mi Caja', icon: Wallet, to: '/mi-caja' },
            { label: 'Cuentas y Medios de Pago', icon: CreditCard, to: '/metodos-de-pago' },
            { label: 'Cajas', icon: Coins, to: '/cajas' },
            { label: 'Movimientos de Caja', icon: ArrowRightLeft, to: '/movimientos-caja' },
            { label: 'Cierres de Caja', icon: Lock, to: '/cierres-caja' },
            { label: 'Motivos de Movimiento', icon: ListChecks, to: '/motivos-movimiento' },
            { label: 'Cuentas por Cobrar', icon: HandCoins, to: '/cuentas-por-cobrar' },
            { label: 'Cuentas por Pagar', icon: Receipt, to: '/cuentas-por-pagar' },
        ],
    },
    {
        label: 'Reportes',
        sys: 'reportes',
        icon: BarChart3,
        children: [
            { label: 'Tablero', icon: LayoutDashboard, to: '/reportes/tablero' },
            { label: 'Ganancias', icon: TrendingUp, to: '/reportes/ganancias' },
            { label: 'Utilidades', icon: LineChart, to: '/reportes/utilidades' },
        ],
    },
    {
        label: 'Configuración',
        sys: 'gestion',
        soloAdmin: true,
        icon: SlidersHorizontal,
        children: [
            { label: 'Tablero', icon: LayoutDashboard, to: '/gestion/tablero' },
            { label: 'Roles', icon: Shield, to: '/roles' },
            { label: 'Usuarios', icon: Users, to: '/usuarios' },
            { label: 'Empresa', icon: Building2, to: '/empresa' },
            { label: 'Diseño de documentos', icon: Palette, to: '/diseno-documentos' },
        ],
    },
];

/** Una ruta está activa si es la suya o cuelga de ella (p. ej. /compras/nueva). */
export const coincideRuta = (pathname, to) => pathname === to || pathname.startsWith(`${to}/`);

/**
 * Los módulos del menú, sin el escritorio (que va aparte como "Inicio").
 * Cada uno con sus vistas; un módulo sin hijos se representa como una sola.
 */
export const navGroups = navigation
    .filter((item) => item.to !== '/dashboard')
    .map((item) => ({
        id: item.label,
        label: item.label,
        icon: item.icon,
        sys: item.sys,
        soloAdmin: Boolean(item.soloAdmin),
        items: item.children ?? [{ label: item.label, icon: item.icon, to: item.to }],
    }));

/** Quien puede manejar usuarios, roles y empresa (la API lo exige igual). */
export const esAdministrador = (user) =>
    Boolean(user?.roles?.some((rol) => rol.name === 'admin' || rol.name === 'super-admin'));

/** Los módulos que le corresponde ver a una persona. */
export const gruposPara = (user) => navGroups.filter((group) => !group.soloAdmin || esAdministrador(user));

/** Busca el módulo y la vista a la que pertenece una ruta. */
export function resolverRuta(pathname) {
    for (const group of navGroups) {
        for (const item of group.items) {
            if (coincideRuta(pathname, item.to)) return { group, item };
        }
    }
    return { group: null, item: null };
}

/** El color (data-sys) de la vista abierta. */
export const sistemaDeRuta = (pathname) => resolverRuta(pathname).group?.sys ?? 'brand';

/** La clave de pestaña de una ruta: la vista del menú a la que pertenece. */
export function claveDeRuta(pathname) {
    if (pathname === '/dashboard') return '/dashboard';
    return resolverRuta(pathname).item?.to ?? pathname;
}
