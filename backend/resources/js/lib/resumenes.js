/**
 * Lo que acompaña a cada listado: sus tarjetas y el gráfico de reparto. Cada
 * función recibe lo que su vista ya cargó y devuelve { tarjetas, reparto }.
 */
import {
    ArrowDownLeft,
    ArrowUpRight,
    Ban,
    Banknote,
    BadgeCheck,
    Building2,
    CalendarCheck,
    CalendarDays,
    CircleCheck,
    CircleDashed,
    CircleMinus,
    CirclePlus,
    CircleX,
    ClipboardCheck,
    ClipboardList,
    Clock,
    Coins,
    CreditCard,
    FileCheck,
    FileText,
    HandCoins,
    Handshake,
    History,
    IdCard,
    Landmark,
    ListChecks,
    Lock,
    Package,
    PackageCheck,
    PackageOpen,
    PackageX,
    PhoneOff,
    PiggyBank,
    Repeat,
    Ruler,
    Scale,
    Send,
    Shield,
    ShieldCheck,
    ShoppingBag,
    Smartphone,
    Store,
    Tag,
    Tags,
    TrendingUp,
    TriangleAlert,
    Truck,
    Undo2,
    User,
    UserCheck,
    Users,
    UserX,
    Wallet,
    Warehouse,
} from 'lucide-react';
import { estaAceptado, sePuedeEnviar } from './comprobantes';
import { diaDe, esDeEsteMes, esHoy, hoy } from './fechas';

const money = (n) =>
    new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(Number(n) || 0);

/**
 * Colores del gráfico. Los de estado (bien, atención, mal) dicen cómo está algo;
 * las series distinguen partes que no son ni buenas ni malas, siempre en este orden.
 */
const BIEN = '#0ca30c';
const ATENCION = '#fab219';
const MAL = '#d03b3b';
const SERIES = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100'];
const RESTO = '#94a3b8';

/** `parte` es qué fracción del total representa la cifra: se dibuja como barra. */
const cifra = (label, valor, icono, tono = 'neutro', parte) => ({ label, valor, icono, tono, parte });
const parteDe = (n, total) => (total > 0 ? n / total : 0);
const cuantos = (lista, condicion) => lista.filter(condicion).length;
const suma = (lista, campo) => lista.reduce((total, fila) => total + (Number(fila[campo]) || 0), 0);
const activos = (lista) => cuantos(lista, (x) => Boolean(x.activo));

const reparto = (titulo, partes, { dinero = false } = {}) => ({
    titulo,
    partes: partes.map(([nombre, valor, color]) => ({ nombre, valor, color })),
    formato: dinero ? money : String,
});

/** Las categorías con más filas, cada una con su color; las demás se juntan en "Otros". */
const porGrupo = (titulo, lista, nombreDe) => {
    const conteo = new Map();
    lista.forEach((fila) => {
        const nombre = nombreDe(fila) || 'Sin asignar';
        conteo.set(nombre, (conteo.get(nombre) ?? 0) + 1);
    });
    const ordenados = [...conteo].sort((a, b) => b[1] - a[1]);
    const caben = ordenados.length > SERIES.length ? SERIES.length - 1 : SERIES.length;
    const partes = ordenados.slice(0, caben).map(([nombre, n], i) => [nombre, n, SERIES[i]]);
    const otros = ordenados.slice(caben).reduce((total, [, n]) => total + n, 0);
    if (otros > 0) partes.push(['Otros', otros, RESTO]);

    return reparto(titulo, partes);
};

/** Total, activos e inactivos: lo que cuentan los catálogos. */
const catalogo = (nombre, icono, lista) => {
    const si = activos(lista);

    return [
        cifra(nombre, lista.length, icono, 'modulo'),
        cifra('Activos', si, CircleCheck, 'verde', parteDe(si, lista.length)),
        cifra('Inactivos', lista.length - si, CircleX, 'rojo', parteDe(lista.length - si, lista.length)),
    ];
};

const repartoActivos = (lista) =>
    reparto('Activos e inactivos', [
        ['Activos', activos(lista), BIEN],
        ['Inactivos', lista.length - activos(lista), MAL],
    ]);

const motivos = (lista) => {
    const egreso = cuantos(lista, (m) => m.tipo === 'salida');
    const ingreso = cuantos(lista, (m) => m.tipo === 'entrada');
    const fijos = cuantos(lista, (m) => m.es_sistema);

    return {
        tarjetas: [
            cifra('De egreso', egreso, CircleMinus, 'rojo', parteDe(egreso, lista.length)),
            cifra('De ingreso', ingreso, CirclePlus, 'verde', parteDe(ingreso, lista.length)),
            cifra('Del sistema', fijos, Lock, 'modulo', parteDe(fijos, lista.length)),
            cifra('Inactivos', lista.length - activos(lista), CircleX, 'ambar'),
        ],
        reparto: reparto('Motivos por tipo', [
            ['Egreso', egreso, SERIES[1]],
            ['Ingreso', ingreso, SERIES[0]],
        ]),
    };
};

/** Saldos por cobrar o por pagar; las anuladas no cuentan. */
const cuentas = (lista, titulo, icono) => {
    const vigentes = lista.filter((c) => c.estado !== 'anulado');
    const abiertas = vigentes.filter((c) => Number(c.saldo) > 0);
    const vencidas = abiertas.filter((c) => c.fecha_vencimiento && diaDe(c.fecha_vencimiento) < hoy());
    const total = suma(abiertas, 'saldo');
    const vencido = suma(vencidas, 'saldo');
    const pagadas = vigentes.length - abiertas.length;

    return {
        tarjetas: [
            cifra(titulo, money(total), icono, 'modulo'),
            cifra('Vencido', money(vencido), TriangleAlert, 'rojo', parteDe(vencido, total)),
            cifra('Cuentas abiertas', abiertas.length, Clock, 'ambar', parteDe(abiertas.length, vigentes.length)),
            cifra('Pagadas', pagadas, CircleCheck, 'verde', parteDe(pagadas, vigentes.length)),
        ],
        reparto: reparto(
            'Saldo por vencimiento',
            [
                ['Al día', total - vencido, BIEN],
                ['Vencido', vencido, MAL],
            ],
            { dinero: true },
        ),
    };
};

const contadoYCredito = (titulo, total, credito) =>
    reparto(
        titulo,
        [
            ['Contado', Math.max(0, total - credito), SERIES[0]],
            ['Crédito', credito, SERIES[1]],
        ],
        { dinero: true },
    );

const entradasYSalidas = (titulo, entradas, salidas) =>
    reparto(titulo, [
        ['Entradas', entradas, SERIES[0]],
        ['Salidas', salidas, SERIES[1]],
    ]);

const esAdmin = (rol) => rol.name === 'admin' || rol.name === 'super-admin';

export const cifrasDe = {
    /** El servidor las calcula sobre todas las ventas: la tabla solo trae las últimas. */
    notasVenta: (resumen) => {
        const mes = Number(resumen?.vendido_mes) || 0;
        const credito = Number(resumen?.credito_mes) || 0;

        return {
            tarjetas: [
                cifra('Vendido hoy', money(resumen?.vendido_hoy), CalendarCheck, 'modulo'),
                cifra('Vendido este mes', money(mes), TrendingUp, 'verde'),
                cifra('Al crédito este mes', money(credito), HandCoins, 'ambar', parteDe(credito, mes)),
                cifra('Anuladas', resumen?.anuladas ?? 0, Ban, 'rojo'),
            ],
            reparto: contadoYCredito('Ventas del mes', mes, credito),
        };
    },

    pedidos: (pedidos) => {
        const en = (estado) => pedidos.filter((p) => p.estado === estado);
        const pendientes = en('pendiente');
        const convertidos = en('convertido').length;

        return {
            tarjetas: [
                cifra('Pedidos', pedidos.length, ClipboardList, 'modulo'),
                cifra('Pendientes', pendientes.length, Clock, 'ambar', parteDe(pendientes.length, pedidos.length)),
                cifra('Por vender', money(suma(pendientes, 'total')), Banknote, 'modulo'),
                cifra('Convertidos', convertidos, CircleCheck, 'verde', parteDe(convertidos, pedidos.length)),
            ],
            reparto: reparto('Pedidos por estado', [
                ['Convertidos', convertidos, BIEN],
                ['Pendientes', pendientes.length, ATENCION],
                ['Cancelados', en('cancelado').length, MAL],
            ]),
        };
    },

    compras: (compras) => {
        const vigentes = compras.filter((c) => c.estado !== 'anulada');
        const delMes = vigentes.filter((c) => esDeEsteMes(c.fecha));
        const total = suma(delMes, 'total');
        const credito = suma(delMes.filter((c) => c.forma_pago === 'credito'), 'total');
        const porRecibir = cuantos(
            vigentes,
            (c) => !c.finalizado && (c.detalles ?? []).some((d) => Number(d.pendiente) > 0),
        );
        const anuladas = compras.length - vigentes.length;

        return {
            tarjetas: [
                cifra('Comprado este mes', money(total), ShoppingBag, 'modulo'),
                cifra('Al crédito este mes', money(credito), HandCoins, 'ambar', parteDe(credito, total)),
                cifra('Por recibir', porRecibir, PackageOpen, 'ambar', parteDe(porRecibir, vigentes.length)),
                cifra('Anuladas', anuladas, Ban, 'rojo', parteDe(anuladas, compras.length)),
            ],
            reparto: contadoYCredito('Compras del mes', total, credito),
        };
    },

    ordenesCompra: (ordenes) => {
        const vigentes = ordenes.filter((o) => o.estado !== 'anulada');
        const conCompra = cuantos(vigentes, (o) => o.compras_count > 0);
        const sinCompra = vigentes.length - conCompra;

        return {
            tarjetas: [
                cifra('Órdenes', ordenes.length, FileText, 'modulo'),
                cifra('Emitidas este mes', cuantos(vigentes, (o) => esDeEsteMes(o.fecha_emision)), CalendarDays),
                cifra('Sin compra', sinCompra, Clock, 'ambar', parteDe(sinCompra, vigentes.length)),
                cifra('Con compra', conCompra, CircleCheck, 'verde', parteDe(conCompra, vigentes.length)),
            ],
            reparto: reparto('Órdenes por situación', [
                ['Con compra', conCompra, BIEN],
                ['Sin compra', sinCompra, ATENCION],
                ['Anuladas', ordenes.length - vigentes.length, MAL],
            ]),
        };
    },

    recepciones: (recepciones) => {
        const vigentes = recepciones.filter((r) => r.activo !== false);
        const completas = cuantos(vigentes, (r) => r.estado === 'completa');
        const parciales = cuantos(vigentes, (r) => r.estado === 'parcial');
        const deshechas = recepciones.length - vigentes.length;

        return {
            tarjetas: [
                cifra(
                    'Recibidas este mes',
                    cuantos(vigentes, (r) => esDeEsteMes(r.fecha_recepcion)),
                    CalendarCheck,
                    'modulo',
                ),
                cifra('Completas', completas, PackageCheck, 'verde', parteDe(completas, recepciones.length)),
                cifra('Parciales', parciales, PackageOpen, 'ambar', parteDe(parciales, recepciones.length)),
                cifra('Deshechas', deshechas, Undo2, 'rojo', parteDe(deshechas, recepciones.length)),
            ],
            reparto: reparto('Recepciones por estado', [
                ['Completas', completas, BIEN],
                ['Parciales', parciales, ATENCION],
                ['Deshechas', deshechas, MAL],
            ]),
        };
    },

    comprobantes: (comprobantes) => {
        const total = comprobantes.length;
        const porEnviar = cuantos(comprobantes, sePuedeEnviar);
        const aceptados = cuantos(comprobantes, estaAceptado);
        const rechazados = cuantos(comprobantes, (c) => c.estado === 'rechazado');

        return {
            tarjetas: [
                cifra(
                    'Emitidos este mes',
                    cuantos(comprobantes, (c) => esDeEsteMes(c.fecha_emision)),
                    FileCheck,
                    'modulo',
                ),
                cifra('Por enviar', porEnviar, Send, 'ambar', parteDe(porEnviar, total)),
                cifra('Aceptados', aceptados, CircleCheck, 'verde', parteDe(aceptados, total)),
                cifra('Rechazados', rechazados, CircleX, 'rojo', parteDe(rechazados, total)),
            ],
            reparto: reparto('Estado en SUNAT', [
                ['Aceptados', aceptados, BIEN],
                ['Por enviar', porEnviar, ATENCION],
                ['Rechazados', rechazados, MAL],
            ]),
        };
    },

    clientes: (clientes) => {
        const total = clientes.length;
        const ruc = cuantos(clientes, (c) => c.tipo_documento === 'RUC');
        const dni = cuantos(clientes, (c) => c.tipo_documento === 'DNI');
        const sinTelefono = cuantos(clientes, (c) => !c.telefono);

        return {
            tarjetas: [
                cifra('Clientes', total, Users, 'modulo'),
                cifra('Con RUC', ruc, Building2, 'modulo', parteDe(ruc, total)),
                cifra('Con DNI', dni, IdCard, 'verde', parteDe(dni, total)),
                cifra('Sin teléfono', sinTelefono, PhoneOff, 'ambar', parteDe(sinTelefono, total)),
            ],
            reparto: reparto('Clientes por documento', [
                ['RUC', ruc, SERIES[0]],
                ['DNI', dni, SERIES[1]],
                ['Otros', total - ruc - dni, RESTO],
            ]),
        };
    },

    proveedores: (proveedores) => {
        const sinRuc = cuantos(proveedores, (p) => !p.ruc);

        return {
            tarjetas: [
                ...catalogo('Proveedores', Truck, proveedores),
                cifra('Sin RUC', sinRuc, IdCard, 'ambar', parteDe(sinRuc, proveedores.length)),
            ],
            reparto: repartoActivos(proveedores),
        };
    },

    /** `total` es el del servidor: puede haber más productos que los cargados. */
    productos: (productos, total) => {
        const si = activos(productos);
        const sinUnidades = cuantos(productos, (p) => !p.presentaciones?.length);

        return {
            tarjetas: [
                cifra('Productos', total ?? productos.length, Package, 'modulo'),
                cifra('Activos', si, CircleCheck, 'verde', parteDe(si, productos.length)),
                cifra('Inactivos', productos.length - si, CircleX, 'rojo', parteDe(productos.length - si, productos.length)),
                cifra('Sin unidades de venta', sinUnidades, PackageX, 'ambar', parteDe(sinUnidades, productos.length)),
            ],
            reparto: porGrupo('Productos por categoría', productos, (p) => p.categoria?.nombre),
        };
    },

    /** Las cifras son de lo que se está viendo (almacén y filtro elegidos). */
    existencias: ({ items, sinStock, bajoMinimo, conReservas, valorizado }) => ({
        tarjetas: [
            cifra('Productos', items, Package, 'modulo'),
            cifra('Sin stock', sinStock, PackageX, 'rojo', parteDe(sinStock, items)),
            cifra('Bajo el mínimo', bajoMinimo, TriangleAlert, 'ambar', parteDe(bajoMinimo, items)),
            cifra('Con reservas', conReservas, ClipboardList, 'ambar', parteDe(conReservas, items)),
            cifra('Valorizado', money(valorizado), Banknote, 'verde'),
        ],
        reparto: reparto('Estado del stock', [
            ['Normal', items - sinStock - bajoMinimo, BIEN],
            ['Bajo el mínimo', bajoMinimo, ATENCION],
            ['Sin stock', sinStock, MAL],
        ]),
    }),

    categorias: (categorias) => {
        const hijas = cuantos(categorias, (c) => c.categoria_padre_id);
        const si = activos(categorias);

        return {
            tarjetas: [
                cifra('Categorías', categorias.length - hijas, Tags, 'modulo'),
                cifra('Sub-categorías', hijas, Tag, 'modulo'),
                cifra('Activas', si, CircleCheck, 'verde', parteDe(si, categorias.length)),
                cifra('Inactivas', categorias.length - si, CircleX, 'rojo', parteDe(categorias.length - si, categorias.length)),
            ],
            reparto: reparto('Por nivel', [
                ['Categorías', categorias.length - hijas, SERIES[0]],
                ['Sub-categorías', hijas, SERIES[1]],
            ]),
        };
    },

    marcas: (marcas, subMarcas) => {
        const conSubMarcas = new Set(subMarcas.map((s) => s.marca_id));
        const sin = cuantos(marcas, (m) => !conSubMarcas.has(m.id));
        const si = activos(marcas);

        return {
            tarjetas: [
                cifra('Marcas', marcas.length, BadgeCheck, 'modulo'),
                cifra('Activas', si, CircleCheck, 'verde', parteDe(si, marcas.length)),
                cifra('Inactivas', marcas.length - si, CircleX, 'rojo', parteDe(marcas.length - si, marcas.length)),
                cifra('Sin sub-marcas', sin, CircleDashed, 'ambar', parteDe(sin, marcas.length)),
            ],
            reparto: reparto('Marcas con sub-marcas', [
                ['Con sub-marcas', marcas.length - sin, SERIES[0]],
                ['Sin sub-marcas', sin, SERIES[1]],
            ]),
        };
    },

    subMarcas: (subMarcas) => {
        const si = activos(subMarcas);

        return {
            tarjetas: [
                cifra('Sub-marcas', subMarcas.length, Tags, 'modulo'),
                cifra('Activas', si, CircleCheck, 'verde', parteDe(si, subMarcas.length)),
                cifra('Inactivas', subMarcas.length - si, CircleX, 'rojo', parteDe(subMarcas.length - si, subMarcas.length)),
                cifra('Marcas con sub-marcas', new Set(subMarcas.map((s) => s.marca_id)).size, BadgeCheck, 'modulo'),
            ],
            reparto: porGrupo('Sub-marcas por marca', subMarcas, (s) => s.marca?.nombre),
        };
    },

    unidades: (unidades) => {
        const base = cuantos(unidades, (u) => Number(u.factor_base) === 1);
        const derivadas = unidades.length - base;

        return {
            tarjetas: [
                cifra('Unidades', unidades.length, Ruler, 'modulo'),
                cifra('Base', base, CircleCheck, 'verde', parteDe(base, unidades.length)),
                cifra('Derivadas', derivadas, Scale, 'ambar', parteDe(derivadas, unidades.length)),
            ],
            reparto: reparto('Por tipo de unidad', [
                ['Base', base, SERIES[0]],
                ['Derivadas', derivadas, SERIES[1]],
            ]),
        };
    },

    almacenes: (almacenes) => {
        const tiendas = cuantos(almacenes, (a) => a.tipo === 'tienda');
        const nombres = { principal: 'Principal', secundario: 'Secundario', tienda: 'Tienda' };

        return {
            tarjetas: [
                ...catalogo('Almacenes', Warehouse, almacenes),
                cifra('Tiendas', tiendas, Store, 'modulo', parteDe(tiendas, almacenes.length)),
            ],
            reparto: porGrupo('Almacenes por tipo', almacenes, (a) => nombres[a.tipo] ?? a.tipo),
        };
    },

    ajustes: (ajustes) => {
        const entradas = cuantos(ajustes, (a) => a.tipo === 'entrada');
        const salidas = cuantos(ajustes, (a) => a.tipo === 'salida');
        const pendientes = cuantos(ajustes, (a) => a.estado === 'pendiente');

        return {
            tarjetas: [
                cifra('Ajustes este mes', cuantos(ajustes, (a) => esDeEsteMes(a.fecha)), Scale, 'modulo'),
                cifra('Entradas', entradas, ArrowDownLeft, 'verde', parteDe(entradas, ajustes.length)),
                cifra('Salidas', salidas, ArrowUpRight, 'rojo', parteDe(salidas, ajustes.length)),
                cifra('Pendientes', pendientes, Clock, 'ambar', parteDe(pendientes, ajustes.length)),
            ],
            reparto: entradasYSalidas('Ajustes por tipo', entradas, salidas),
        };
    },

    motivosInventario: motivos,
    motivosCaja: motivos,

    transferencias: (guias) => {
        const en = (estado) => cuantos(guias, (g) => g.estado === estado);
        const [pendientes, viajando, recibidas, canceladas] = ['pendiente', 'en_transito', 'recibida', 'cancelada'].map(en);

        return {
            tarjetas: [
                cifra('Pendientes', pendientes, Clock, 'ambar', parteDe(pendientes, guias.length)),
                cifra('En tránsito', viajando, Truck, 'modulo', parteDe(viajando, guias.length)),
                cifra('Recibidas', recibidas, PackageCheck, 'verde', parteDe(recibidas, guias.length)),
                cifra('Canceladas', canceladas, Ban, 'rojo', parteDe(canceladas, guias.length)),
            ],
            reparto: reparto('Guías por estado', [
                ['Recibidas', recibidas, BIEN],
                ['En tránsito', viajando, SERIES[0]],
                ['Pendientes', pendientes, ATENCION],
                ['Canceladas', canceladas, MAL],
            ]),
        };
    },

    motivosTraslado: (lista) => {
        const fijos = cuantos(lista, (m) => m.es_sistema);

        return {
            tarjetas: [
                ...catalogo('Motivos', ListChecks, lista),
                cifra('Del sistema', fijos, Lock, 'modulo', parteDe(fijos, lista.length)),
            ],
            reparto: repartoActivos(lista),
        };
    },

    /** Los de la pestaña abierta: lo que presté o lo que me prestaron. */
    prestamos: (prestamos) => {
        const abiertos = prestamos.filter((p) => p.estado !== 'devuelto');
        const vencidos = cuantos(
            abiertos,
            (p) => p.fecha_devolucion_esperada && diaDe(p.fecha_devolucion_esperada) < hoy(),
        );
        const devueltos = prestamos.length - abiertos.length;

        return {
            tarjetas: [
                cifra('Préstamos', prestamos.length, Handshake, 'modulo'),
                cifra('Por devolver', abiertos.length, Clock, 'ambar', parteDe(abiertos.length, prestamos.length)),
                cifra('Vencidos', vencidos, TriangleAlert, 'rojo', parteDe(vencidos, prestamos.length)),
                cifra('Devueltos', devueltos, CircleCheck, 'verde', parteDe(devueltos, prestamos.length)),
            ],
            reparto: reparto('Situación de los préstamos', [
                ['Devueltos', devueltos, BIEN],
                ['Por devolver a tiempo', abiertos.length - vencidos, ATENCION],
                ['Vencidos', vencidos, MAL],
            ]),
        };
    },

    tomas: (tomas) => {
        const abiertas = cuantos(tomas, (t) => t.estado === 'en_proceso');
        const cerradas = cuantos(tomas, (t) => t.estado === 'cerrado');

        return {
            tarjetas: [
                cifra('Tomas', tomas.length, ClipboardCheck, 'modulo'),
                cifra('Este mes', cuantos(tomas, (t) => esDeEsteMes(t.fecha)), CalendarDays),
                cifra('En proceso', abiertas, Clock, 'ambar', parteDe(abiertas, tomas.length)),
                cifra('Cerradas', cerradas, CircleCheck, 'verde', parteDe(cerradas, tomas.length)),
            ],
            reparto: reparto('Tomas por estado', [
                ['Cerradas', cerradas, BIEN],
                ['En proceso', abiertas, ATENCION],
            ]),
        };
    },

    /** El servidor entrega los últimos 1000: con ese tope las cifras son de ellos. */
    kardex: (movimientos) => {
        const total = movimientos.length;
        const entradas = cuantos(movimientos, (m) => m.tipo_movimiento === 'entrada');
        const salidas = cuantos(movimientos, (m) => m.tipo_movimiento === 'salida');

        return {
            tarjetas: [
                cifra(total >= 1000 ? 'Últimos movimientos' : 'Movimientos', total, History, 'modulo'),
                cifra('Hoy', cuantos(movimientos, (m) => esHoy(m.fecha)), CalendarCheck),
                cifra('Entradas', entradas, ArrowDownLeft, 'verde', parteDe(entradas, total)),
                cifra('Salidas', salidas, ArrowUpRight, 'rojo', parteDe(salidas, total)),
            ],
            reparto: entradasYSalidas('Entradas y salidas', entradas, salidas),
        };
    },

    cajas: (cajas) => {
        const si = activos(cajas);
        const con = cuantos(cajas, (c) => c.usuario);

        return {
            tarjetas: [
                cifra('Cajas', cajas.length, Wallet, 'modulo'),
                cifra('Activas', si, CircleCheck, 'verde', parteDe(si, cajas.length)),
                cifra('Con responsable', con, UserCheck, 'modulo', parteDe(con, cajas.length)),
                cifra('Sin responsable', cajas.length - con, UserX, 'ambar', parteDe(cajas.length - con, cajas.length)),
            ],
            reparto: reparto('Responsables', [
                ['Con responsable', con, BIEN],
                ['Sin responsable', cajas.length - con, ATENCION],
            ]),
        };
    },

    cierres: (cierres) => {
        const diferencias = cierres.map((c) => Number(c.diferencia) || 0);
        const faltan = diferencias.filter((d) => d < -0.001);
        const sobran = diferencias.filter((d) => d > 0.001);
        const total = (lista) => lista.reduce((acc, d) => acc + Math.abs(d), 0);
        const cuadran = cierres.length - faltan.length - sobran.length;

        return {
            tarjetas: [
                cifra('Cierres', cierres.length, Lock, 'modulo'),
                cifra('Cuadrados', cuadran, CircleCheck, 'verde', parteDe(cuadran, cierres.length)),
                cifra('Faltante acumulado', money(total(faltan)), CircleMinus, 'rojo'),
                cifra('Sobrante acumulado', money(total(sobran)), CirclePlus, 'ambar'),
            ],
            reparto: reparto('Resultado de los cierres', [
                ['Cuadrados', cuadran, BIEN],
                ['Con sobrante', sobran.length, ATENCION],
                ['Con faltante', faltan.length, MAL],
            ]),
        };
    },

    /** Solo las de hoy: el servidor entrega los últimos movimientos, no todos. */
    movimientosCaja: (movimientos) => {
        const deHoy = movimientos.filter((m) => esHoy(m.fecha));
        const ingresos = suma(deHoy.filter((m) => m.tipo === 'ingreso'), 'monto');
        const egresos = suma(deHoy.filter((m) => m.tipo === 'egreso'), 'monto');

        return {
            tarjetas: [
                cifra('Ingresos de hoy', money(ingresos), CirclePlus, 'verde'),
                cifra('Egresos de hoy', money(egresos), CircleMinus, 'rojo'),
                cifra('Saldo de hoy', money(ingresos - egresos), Wallet, 'modulo'),
                cifra('Movimientos de hoy', deHoy.length, Repeat),
            ],
            reparto: reparto(
                'Dinero movido hoy',
                [
                    ['Ingresos', ingresos, SERIES[0]],
                    ['Egresos', egresos, SERIES[1]],
                ],
                { dinero: true },
            ),
        };
    },

    /** `resumen` es el de la apertura abierta en Mi Caja. */
    miCaja: (resumen, esperado) => ({
        tarjetas: [
            cifra('Monto inicial', money(resumen?.monto_inicial), PiggyBank),
            cifra('Ingresos', money(resumen?.ingresos), CirclePlus, 'verde'),
            cifra('Gastos', money(resumen?.egresos), CircleMinus, 'rojo'),
            cifra('Efectivo esperado', money(esperado), Wallet, 'modulo'),
        ],
        reparto: reparto(
            'Dinero de esta apertura',
            [
                ['Ingresos', Number(resumen?.ingresos) || 0, SERIES[0]],
                ['Gastos', Number(resumen?.egresos) || 0, SERIES[1]],
            ],
            { dinero: true },
        ),
    }),

    porCobrar: (lista) => cuentas(lista, 'Por cobrar', HandCoins),
    porPagar: (lista) => cuentas(lista, 'Por pagar', Coins),

    /** Cuentas y medios de pago: una pestaña por cada tipo. */
    medios: (pestana, filas) => {
        if (pestana === 'cuentas') {
            const dolares = cuantos(filas, (c) => c.moneda === 'USD');
            return {
                tarjetas: [
                    ...catalogo('Cuentas', CreditCard, filas),
                    cifra('En dólares', dolares, Coins, 'modulo', parteDe(dolares, filas.length)),
                ],
                reparto: reparto('Cuentas por moneda', [
                    ['Soles', filas.length - dolares, SERIES[0]],
                    ['Dólares', dolares, SERIES[1]],
                ]),
            };
        }
        if (pestana === 'tarjetas') {
            const si = cuantos(filas, (t) => t.estado === 'activa');
            return {
                tarjetas: [
                    cifra('Tarjetas', filas.length, CreditCard, 'modulo'),
                    cifra('Activas', si, CircleCheck, 'verde', parteDe(si, filas.length)),
                    cifra('No activas', filas.length - si, CircleX, 'rojo', parteDe(filas.length - si, filas.length)),
                ],
                reparto: reparto('Estado de las tarjetas', [
                    ['Activas', si, BIEN],
                    ['No activas', filas.length - si, MAL],
                ]),
            };
        }
        const banco = pestana === 'bancos';
        return {
            tarjetas: catalogo(banco ? 'Bancos' : 'Billeteras', banco ? Landmark : Smartphone, filas),
            reparto: repartoActivos(filas),
        };
    },

    roles: (roles) => {
        const fijos = cuantos(roles, esAdmin);

        return {
            tarjetas: [
                cifra('Roles', roles.length, Shield, 'modulo'),
                cifra('Del sistema', fijos, Lock, 'modulo', parteDe(fijos, roles.length)),
                cifra('Propios', roles.length - fijos, ShieldCheck, 'verde', parteDe(roles.length - fijos, roles.length)),
            ],
            reparto: reparto('Origen de los roles', [
                ['Del sistema', fijos, SERIES[0]],
                ['Propios', roles.length - fijos, SERIES[1]],
            ]),
        };
    },

    usuarios: (usuarios) => {
        const admins = cuantos(usuarios, (u) => u.roles?.some(esAdmin));
        const conCaja = cuantos(usuarios, (u) => u.caja);
        const sinRol = cuantos(usuarios, (u) => !u.roles?.length);

        return {
            tarjetas: [
                cifra('Usuarios', usuarios.length, User, 'modulo'),
                cifra('Administradores', admins, ShieldCheck, 'modulo', parteDe(admins, usuarios.length)),
                cifra('Con caja', conCaja, Wallet, 'verde', parteDe(conCaja, usuarios.length)),
                cifra('Sin rol', sinRol, UserX, 'ambar', parteDe(sinRol, usuarios.length)),
            ],
            reparto: porGrupo('Usuarios por rol', usuarios, (u) => u.roles?.[0]?.name),
        };
    },
};
