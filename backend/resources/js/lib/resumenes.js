/**
 * Lo que acompaña a cada listado: sus tarjetas y el gráfico de reparto. Cada
 * función recibe lo que su vista ya cargó y devuelve { tarjetas, reparto }.
 *
 * Una tarjeta puede llevar:
 *   filtro — (fila) => boolean: al tocarla, la tabla muestra solo esas filas
 *   todas  — es el total: tocarla quita el filtro
 *   accion — hace otra cosa al tocarla (cambiar de pestaña)
 *   aviso  — aclaración que acompaña al filtro aplicado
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

const cifra = (label, valor, icono, tono = 'neutro', extra = {}) => ({ label, valor, icono, tono, ...extra });
/** `parte` es qué fracción del total representa una cifra: se dibuja como barra. */
const parteDe = (n, total) => (total > 0 ? n / total : 0);
const cuantos = (lista, condicion) => lista.filter(condicion).length;
const suma = (lista, campo) => lista.reduce((total, fila) => total + (Number(fila[campo]) || 0), 0);

/** La tarjeta de un grupo de filas: cuenta las que cumplen `filtro` y, al tocarla, las deja en la tabla. */
const grupo = (label, filas, filtro, icono, tono, { conParte = true, base = filas.length } = {}) => {
    const n = cuantos(filas, filtro);
    return cifra(label, n, icono, tono, { filtro, parte: conParte ? parteDe(n, base) : undefined });
};
/** La tarjeta del total. */
const todas = (label, valor, icono, tono = 'modulo') => cifra(label, valor, icono, tono, { todas: true });

const activa = (x) => Boolean(x.activo);
const inactiva = (x) => !x.activo;
const conEstado = (estado) => (fila) => fila.estado === estado;
const conTipo = (tipo) => (fila) => fila.tipo === tipo;
const activos = (lista) => cuantos(lista, activa);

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
const catalogo = (nombre, icono, lista) => [
    todas(nombre, lista.length, icono),
    grupo('Activos', lista, activa, CircleCheck, 'verde'),
    grupo('Inactivos', lista, inactiva, CircleX, 'rojo'),
];

const repartoActivos = (lista) =>
    reparto('Activos e inactivos', [
        ['Activos', activos(lista), BIEN],
        ['Inactivos', lista.length - activos(lista), MAL],
    ]);

const repartoMotivos = (lista) =>
    reparto('Motivos por tipo', [
        ['Egreso', cuantos(lista, conTipo('salida')), SERIES[1]],
        ['Ingreso', cuantos(lista, conTipo('entrada')), SERIES[0]],
    ]);

const fijo = (m) => Boolean(m.es_sistema);

/** Saldos por cobrar o por pagar; las anuladas no cuentan. */
const cuentas = (lista, titulo, icono) => {
    const vigente = (c) => c.estado !== 'anulado';
    const abierta = (c) => vigente(c) && Number(c.saldo) > 0;
    const vencida = (c) => abierta(c) && Boolean(c.fecha_vencimiento) && diaDe(c.fecha_vencimiento) < hoy();
    const pagada = (c) => vigente(c) && !abierta(c);
    const vigentes = cuantos(lista, vigente);
    const total = suma(lista.filter(abierta), 'saldo');
    const vencido = suma(lista.filter(vencida), 'saldo');

    return {
        tarjetas: [
            cifra(titulo, money(total), icono, 'modulo', { filtro: abierta }),
            cifra('Vencido', money(vencido), TriangleAlert, 'rojo', { filtro: vencida, parte: parteDe(vencido, total) }),
            grupo('Cuentas abiertas', lista, abierta, Clock, 'ambar', { base: vigentes }),
            grupo('Pagadas', lista, pagada, CircleCheck, 'verde', { base: vigentes }),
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
    notasVenta: (resumen, notas) => {
        const mes = Number(resumen?.vendido_mes) || 0;
        const credito = Number(resumen?.credito_mes) || 0;
        const vigente = (n) => n.estado !== 'anulada';
        const deHoy = (n) => vigente(n) && esHoy(n.fecha_emision);
        const delMes = (n) => vigente(n) && esDeEsteMes(n.fecha_emision);
        // Con la tabla al tope, filtrar puede dejar fuera ventas que la tarjeta sí suma.
        const aviso = notas.length >= 200 ? 'entre las últimas 200' : undefined;

        return {
            tarjetas: [
                cifra('Vendido hoy', money(resumen?.vendido_hoy), CalendarCheck, 'modulo', { filtro: deHoy, aviso }),
                cifra('Vendido este mes', money(mes), TrendingUp, 'verde', { filtro: delMes, aviso }),
                cifra('Al crédito este mes', money(credito), HandCoins, 'ambar', {
                    filtro: (n) => delMes(n) && n.tipo_pago === 'credito',
                    parte: parteDe(credito, mes),
                    aviso,
                }),
                cifra('Anuladas', resumen?.anuladas ?? 0, Ban, 'rojo', { filtro: conEstado('anulada'), aviso }),
            ],
            reparto: contadoYCredito('Ventas del mes', mes, credito),
        };
    },

    pedidos: (pedidos) => {
        const pendiente = conEstado('pendiente');

        return {
            tarjetas: [
                todas('Pedidos', pedidos.length, ClipboardList),
                grupo('Pendientes', pedidos, pendiente, Clock, 'ambar'),
                cifra('Por vender', money(suma(pedidos.filter(pendiente), 'total')), Banknote, 'modulo', {
                    filtro: pendiente,
                }),
                grupo('Convertidos', pedidos, conEstado('convertido'), CircleCheck, 'verde'),
            ],
            reparto: reparto('Pedidos por estado', [
                ['Convertidos', cuantos(pedidos, conEstado('convertido')), BIEN],
                ['Pendientes', cuantos(pedidos, pendiente), ATENCION],
                ['Cancelados', cuantos(pedidos, conEstado('cancelado')), MAL],
            ]),
        };
    },

    compras: (compras) => {
        const vigente = (c) => c.estado !== 'anulada';
        const delMes = (c) => vigente(c) && esDeEsteMes(c.fecha);
        const aCredito = (c) => delMes(c) && c.forma_pago === 'credito';
        const porRecibir = (c) =>
            vigente(c) && !c.finalizado && (c.detalles ?? []).some((d) => Number(d.pendiente) > 0);
        const total = suma(compras.filter(delMes), 'total');
        const credito = suma(compras.filter(aCredito), 'total');

        return {
            tarjetas: [
                cifra('Comprado este mes', money(total), ShoppingBag, 'modulo', { filtro: delMes }),
                cifra('Al crédito este mes', money(credito), HandCoins, 'ambar', {
                    filtro: aCredito,
                    parte: parteDe(credito, total),
                }),
                grupo('Por recibir', compras, porRecibir, PackageOpen, 'ambar', { base: cuantos(compras, vigente) }),
                grupo('Anuladas', compras, (c) => !vigente(c), Ban, 'rojo'),
            ],
            reparto: contadoYCredito('Compras del mes', total, credito),
        };
    },

    ordenesCompra: (ordenes) => {
        const vigente = (o) => o.estado !== 'anulada';
        const vigentes = cuantos(ordenes, vigente);
        const conCompra = (o) => vigente(o) && o.compras_count > 0;
        const sinCompra = (o) => vigente(o) && !o.compras_count;

        return {
            tarjetas: [
                todas('Órdenes', ordenes.length, FileText),
                grupo(
                    'Emitidas este mes',
                    ordenes,
                    (o) => vigente(o) && esDeEsteMes(o.fecha_emision),
                    CalendarDays,
                    'neutro',
                    { conParte: false },
                ),
                grupo('Sin compra', ordenes, sinCompra, Clock, 'ambar', { base: vigentes }),
                grupo('Con compra', ordenes, conCompra, CircleCheck, 'verde', { base: vigentes }),
            ],
            reparto: reparto('Órdenes por situación', [
                ['Con compra', cuantos(ordenes, conCompra), BIEN],
                ['Sin compra', cuantos(ordenes, sinCompra), ATENCION],
                ['Anuladas', ordenes.length - vigentes, MAL],
            ]),
        };
    },

    recepciones: (recepciones) => {
        const vigente = (r) => r.activo !== false;
        const completa = (r) => vigente(r) && r.estado === 'completa';
        const parcial = (r) => vigente(r) && r.estado === 'parcial';
        const deshecha = (r) => !vigente(r);

        return {
            tarjetas: [
                grupo(
                    'Recibidas este mes',
                    recepciones,
                    (r) => vigente(r) && esDeEsteMes(r.fecha_recepcion),
                    CalendarCheck,
                    'modulo',
                    { conParte: false },
                ),
                grupo('Completas', recepciones, completa, PackageCheck, 'verde'),
                grupo('Parciales', recepciones, parcial, PackageOpen, 'ambar'),
                grupo('Deshechas', recepciones, deshecha, Undo2, 'rojo'),
            ],
            reparto: reparto('Recepciones por estado', [
                ['Completas', cuantos(recepciones, completa), BIEN],
                ['Parciales', cuantos(recepciones, parcial), ATENCION],
                ['Deshechas', cuantos(recepciones, deshecha), MAL],
            ]),
        };
    },

    comprobantes: (comprobantes) => {
        const rechazado = conEstado('rechazado');

        return {
            tarjetas: [
                grupo(
                    'Emitidos este mes',
                    comprobantes,
                    (c) => esDeEsteMes(c.fecha_emision),
                    FileCheck,
                    'modulo',
                    { conParte: false },
                ),
                grupo('Por enviar', comprobantes, sePuedeEnviar, Send, 'ambar'),
                grupo('Aceptados', comprobantes, estaAceptado, CircleCheck, 'verde'),
                grupo('Rechazados', comprobantes, rechazado, CircleX, 'rojo'),
            ],
            reparto: reparto('Estado en SUNAT', [
                ['Aceptados', cuantos(comprobantes, estaAceptado), BIEN],
                ['Por enviar', cuantos(comprobantes, sePuedeEnviar), ATENCION],
                ['Rechazados', cuantos(comprobantes, rechazado), MAL],
            ]),
        };
    },

    guias: (guias) => {
        const enviable = (g) => g.estado === 'pendiente' || g.estado === 'error';
        const aceptada = (g) => g.estado === 'aceptado' || g.estado === 'observado';
        const enProceso = (g) => g.estado === 'en_proceso' || g.estado === 'enviando';
        const rechazada = conEstado('rechazado');

        return {
            tarjetas: [
                grupo('Emitidas este mes', guias, (g) => esDeEsteMes(g.fecha_emision), FileCheck, 'modulo', { conParte: false }),
                grupo('Por enviar', guias, enviable, Send, 'ambar'),
                grupo('Aceptadas', guias, aceptada, CircleCheck, 'verde'),
                grupo('Rechazadas', guias, rechazada, CircleX, 'rojo'),
            ],
            reparto: reparto('Estado en SUNAT', [
                ['Aceptadas', cuantos(guias, aceptada), BIEN],
                ['Por enviar o en proceso', cuantos(guias, (g) => enviable(g) || enProceso(g)), ATENCION],
                ['Rechazadas', cuantos(guias, rechazada), MAL],
            ]),
        };
    },

    clientes: (clientes) => {
        const conRuc = (c) => c.tipo_documento === 'RUC';
        const conDni = (c) => c.tipo_documento === 'DNI';
        const ruc = cuantos(clientes, conRuc);
        const dni = cuantos(clientes, conDni);

        return {
            tarjetas: [
                todas('Clientes', clientes.length, Users),
                grupo('Con RUC', clientes, conRuc, Building2, 'modulo'),
                grupo('Con DNI', clientes, conDni, IdCard, 'verde'),
                grupo('Sin teléfono', clientes, (c) => !c.telefono, PhoneOff, 'ambar'),
            ],
            reparto: reparto('Clientes por documento', [
                ['RUC', ruc, SERIES[0]],
                ['DNI', dni, SERIES[1]],
                ['Otros', clientes.length - ruc - dni, RESTO],
            ]),
        };
    },

    proveedores: (proveedores) => ({
        tarjetas: [
            ...catalogo('Proveedores', Truck, proveedores),
            grupo('Sin RUC', proveedores, (p) => !p.ruc, IdCard, 'ambar'),
        ],
        reparto: repartoActivos(proveedores),
    }),

    /** `total` es el del servidor: puede haber más productos que los cargados. */
    productos: (productos, total) => ({
        tarjetas: [
            todas('Productos', total ?? productos.length, Package),
            grupo('Activos', productos, activa, CircleCheck, 'verde'),
            grupo('Inactivos', productos, inactiva, CircleX, 'rojo'),
            grupo('Sin unidades de venta', productos, (p) => !p.presentaciones?.length, PackageX, 'ambar'),
        ],
        reparto: porGrupo('Productos por categoría', productos, (p) => p.categoria?.nombre),
    }),

    /**
     * Las cifras son de lo que se está viendo (almacén y filtro elegidos).
     * `coincide` es el filtro de stock de la vista: (fila, 'sin' | 'bajo' | 'reservado').
     */
    existencias: ({ items, sinStock, bajoMinimo, conReservas, valorizado }, coincide) => {
        const deStock = (label, n, valor, icono, tono) =>
            cifra(label, n, icono, tono, { filtro: (fila) => coincide(fila, valor), parte: parteDe(n, items) });

        return {
            tarjetas: [
                todas('Productos', items, Package),
                deStock('Sin stock', sinStock, 'sin', PackageX, 'rojo'),
                deStock('Bajo el mínimo', bajoMinimo, 'bajo', TriangleAlert, 'ambar'),
                deStock('Con reservas', conReservas, 'reservado', ClipboardList, 'ambar'),
                cifra('Valorizado', money(valorizado), Banknote, 'verde'),
            ],
            reparto: reparto('Estado del stock', [
                ['Normal', items - sinStock - bajoMinimo, BIEN],
                ['Bajo el mínimo', bajoMinimo, ATENCION],
                ['Sin stock', sinStock, MAL],
            ]),
        };
    },

    /** `visibles` son las de la pestaña abierta; las dos primeras tarjetas cambian de pestaña. */
    categorias: (categorias, visibles, irA) => {
        const hijas = cuantos(categorias, (c) => c.categoria_padre_id);

        return {
            tarjetas: [
                cifra('Categorías', categorias.length - hijas, Tags, 'modulo', { accion: () => irA('categorias') }),
                cifra('Sub-categorías', hijas, Tag, 'modulo', { accion: () => irA('subcategorias') }),
                grupo('Activas', visibles, activa, CircleCheck, 'verde'),
                grupo('Inactivas', visibles, inactiva, CircleX, 'rojo'),
            ],
            reparto: reparto('Por nivel', [
                ['Categorías', categorias.length - hijas, SERIES[0]],
                ['Sub-categorías', hijas, SERIES[1]],
            ]),
        };
    },

    marcas: (marcas, subMarcas) => {
        const conSubMarcas = new Set(subMarcas.map((s) => s.marca_id));
        const sinSubMarcas = (m) => !conSubMarcas.has(m.id);
        const sin = cuantos(marcas, sinSubMarcas);

        return {
            tarjetas: [
                todas('Marcas', marcas.length, BadgeCheck),
                grupo('Activas', marcas, activa, CircleCheck, 'verde'),
                grupo('Inactivas', marcas, inactiva, CircleX, 'rojo'),
                grupo('Sin sub-marcas', marcas, sinSubMarcas, CircleDashed, 'ambar'),
            ],
            reparto: reparto('Marcas con sub-marcas', [
                ['Con sub-marcas', marcas.length - sin, SERIES[0]],
                ['Sin sub-marcas', sin, SERIES[1]],
            ]),
        };
    },

    subMarcas: (subMarcas) => ({
        tarjetas: [
            todas('Sub-marcas', subMarcas.length, Tags),
            grupo('Activas', subMarcas, activa, CircleCheck, 'verde'),
            grupo('Inactivas', subMarcas, inactiva, CircleX, 'rojo'),
            cifra('Marcas con sub-marcas', new Set(subMarcas.map((s) => s.marca_id)).size, BadgeCheck, 'modulo'),
        ],
        reparto: porGrupo('Sub-marcas por marca', subMarcas, (s) => s.marca?.nombre),
    }),

    unidades: (unidades) => {
        const esBase = (u) => Number(u.factor_base) === 1;
        const base = cuantos(unidades, esBase);

        return {
            tarjetas: [
                todas('Unidades', unidades.length, Ruler),
                grupo('Base', unidades, esBase, CircleCheck, 'verde'),
                grupo('Derivadas', unidades, (u) => !esBase(u), Scale, 'ambar'),
            ],
            reparto: reparto('Por tipo de unidad', [
                ['Base', base, SERIES[0]],
                ['Derivadas', unidades.length - base, SERIES[1]],
            ]),
        };
    },

    almacenes: (almacenes) => {
        const nombres = { principal: 'Principal', secundario: 'Secundario', tienda: 'Tienda' };

        return {
            tarjetas: [
                ...catalogo('Almacenes', Warehouse, almacenes),
                grupo('Tiendas', almacenes, conTipo('tienda'), Store, 'modulo'),
            ],
            reparto: porGrupo('Almacenes por tipo', almacenes, (a) => nombres[a.tipo] ?? a.tipo),
        };
    },

    ajustes: (ajustes) => ({
        tarjetas: [
            grupo('Ajustes este mes', ajustes, (a) => esDeEsteMes(a.fecha), Scale, 'modulo', { conParte: false }),
            grupo('Entradas', ajustes, conTipo('entrada'), ArrowDownLeft, 'verde'),
            grupo('Salidas', ajustes, conTipo('salida'), ArrowUpRight, 'rojo'),
            grupo('Pendientes', ajustes, conEstado('pendiente'), Clock, 'ambar'),
        ],
        reparto: entradasYSalidas(
            'Ajustes por tipo',
            cuantos(ajustes, conTipo('entrada')),
            cuantos(ajustes, conTipo('salida')),
        ),
    }),

    motivosInventario: (motivos) => ({
        tarjetas: [
            grupo('De egreso', motivos, conTipo('salida'), CircleMinus, 'rojo'),
            grupo('De ingreso', motivos, conTipo('entrada'), CirclePlus, 'verde'),
            grupo('Del sistema', motivos, fijo, Lock, 'modulo'),
            grupo('Inactivos', motivos, inactiva, CircleX, 'ambar', { conParte: false }),
        ],
        reparto: repartoMotivos(motivos),
    }),

    /** `visibles` son los de la pestaña abierta; egreso e ingreso son las pestañas. */
    motivosCaja: (motivos, visibles, irA) => {
        const pestana = (label, tipo, icono, tono) => {
            const n = cuantos(motivos, conTipo(tipo));
            return cifra(label, n, icono, tono, { accion: () => irA(tipo), parte: parteDe(n, motivos.length) });
        };

        return {
            tarjetas: [
                pestana('De egreso', 'salida', CircleMinus, 'rojo'),
                pestana('De ingreso', 'entrada', CirclePlus, 'verde'),
                grupo('Del sistema', visibles, fijo, Lock, 'modulo'),
                grupo('Inactivos', visibles, inactiva, CircleX, 'ambar', { conParte: false }),
            ],
            reparto: repartoMotivos(motivos),
        };
    },

    transferencias: (guias) => {
        const en = (estado) => cuantos(guias, conEstado(estado));

        return {
            tarjetas: [
                grupo('Pendientes', guias, conEstado('pendiente'), Clock, 'ambar'),
                grupo('En tránsito', guias, conEstado('en_transito'), Truck, 'modulo'),
                grupo('Recibidas', guias, conEstado('recibida'), PackageCheck, 'verde'),
                grupo('Canceladas', guias, conEstado('cancelada'), Ban, 'rojo'),
            ],
            reparto: reparto('Guías por estado', [
                ['Recibidas', en('recibida'), BIEN],
                ['En tránsito', en('en_transito'), SERIES[0]],
                ['Pendientes', en('pendiente'), ATENCION],
                ['Canceladas', en('cancelada'), MAL],
            ]),
        };
    },

    motivosTraslado: (lista) => ({
        tarjetas: [...catalogo('Motivos', ListChecks, lista), grupo('Del sistema', lista, fijo, Lock, 'modulo')],
        reparto: repartoActivos(lista),
    }),

    /** Los de la pestaña abierta: lo que presté o lo que me prestaron. */
    prestamos: (prestamos) => {
        const abierto = (p) => p.estado !== 'devuelto';
        const vencido = (p) =>
            abierto(p) && Boolean(p.fecha_devolucion_esperada) && diaDe(p.fecha_devolucion_esperada) < hoy();
        const abiertos = cuantos(prestamos, abierto);
        const vencidos = cuantos(prestamos, vencido);

        return {
            tarjetas: [
                todas('Préstamos', prestamos.length, Handshake),
                grupo('Por devolver', prestamos, abierto, Clock, 'ambar'),
                grupo('Vencidos', prestamos, vencido, TriangleAlert, 'rojo'),
                grupo('Devueltos', prestamos, conEstado('devuelto'), CircleCheck, 'verde'),
            ],
            reparto: reparto('Situación de los préstamos', [
                ['Devueltos', prestamos.length - abiertos, BIEN],
                ['Por devolver a tiempo', abiertos - vencidos, ATENCION],
                ['Vencidos', vencidos, MAL],
            ]),
        };
    },

    tomas: (tomas) => ({
        tarjetas: [
            todas('Tomas', tomas.length, ClipboardCheck),
            grupo('Este mes', tomas, (t) => esDeEsteMes(t.fecha), CalendarDays, 'neutro', { conParte: false }),
            grupo('En proceso', tomas, conEstado('en_proceso'), Clock, 'ambar'),
            grupo('Cerradas', tomas, conEstado('cerrado'), CircleCheck, 'verde'),
        ],
        reparto: reparto('Tomas por estado', [
            ['Cerradas', cuantos(tomas, conEstado('cerrado')), BIEN],
            ['En proceso', cuantos(tomas, conEstado('en_proceso')), ATENCION],
        ]),
    }),

    /** El servidor entrega los últimos 1000: con ese tope las cifras son de ellos. */
    kardex: (movimientos) => {
        const total = movimientos.length;
        const entrada = (m) => m.tipo_movimiento === 'entrada';
        const salida = (m) => m.tipo_movimiento === 'salida';

        return {
            tarjetas: [
                todas(total >= 1000 ? 'Últimos movimientos' : 'Movimientos', total, History),
                grupo('Hoy', movimientos, (m) => esHoy(m.fecha), CalendarCheck, 'neutro', { conParte: false }),
                grupo('Entradas', movimientos, entrada, ArrowDownLeft, 'verde'),
                grupo('Salidas', movimientos, salida, ArrowUpRight, 'rojo'),
            ],
            reparto: entradasYSalidas(
                'Entradas y salidas',
                cuantos(movimientos, entrada),
                cuantos(movimientos, salida),
            ),
        };
    },

    cajas: (cajas) => {
        const conResponsable = (c) => Boolean(c.usuario);
        const con = cuantos(cajas, conResponsable);

        return {
            tarjetas: [
                todas('Cajas', cajas.length, Wallet),
                grupo('Activas', cajas, activa, CircleCheck, 'verde'),
                grupo('Con responsable', cajas, conResponsable, UserCheck, 'modulo'),
                grupo('Sin responsable', cajas, (c) => !conResponsable(c), UserX, 'ambar'),
            ],
            reparto: reparto('Responsables', [
                ['Con responsable', con, BIEN],
                ['Sin responsable', cajas.length - con, ATENCION],
            ]),
        };
    },

    cierres: (cierres) => {
        const diferencia = (c) => Number(c.diferencia) || 0;
        const falta = (c) => diferencia(c) < -0.001;
        const sobra = (c) => diferencia(c) > 0.001;
        const cuadra = (c) => !falta(c) && !sobra(c);
        const total = (lista) => lista.reduce((acc, c) => acc + Math.abs(diferencia(c)), 0);

        return {
            tarjetas: [
                todas('Cierres', cierres.length, Lock),
                grupo('Cuadrados', cierres, cuadra, CircleCheck, 'verde'),
                cifra('Faltante acumulado', money(total(cierres.filter(falta))), CircleMinus, 'rojo', {
                    filtro: falta,
                }),
                cifra('Sobrante acumulado', money(total(cierres.filter(sobra))), CirclePlus, 'ambar', {
                    filtro: sobra,
                }),
            ],
            reparto: reparto('Resultado de los cierres', [
                ['Cuadrados', cuantos(cierres, cuadra), BIEN],
                ['Con sobrante', cuantos(cierres, sobra), ATENCION],
                ['Con faltante', cuantos(cierres, falta), MAL],
            ]),
        };
    },

    /** Solo las de hoy: el servidor entrega los últimos movimientos, no todos. */
    movimientosCaja: (movimientos) => {
        const deHoy = (m) => esHoy(m.fecha);
        const ingreso = (m) => deHoy(m) && m.tipo === 'ingreso';
        const egreso = (m) => deHoy(m) && m.tipo === 'egreso';
        const ingresos = suma(movimientos.filter(ingreso), 'monto');
        const egresos = suma(movimientos.filter(egreso), 'monto');

        return {
            tarjetas: [
                cifra('Ingresos de hoy', money(ingresos), CirclePlus, 'verde', { filtro: ingreso }),
                cifra('Egresos de hoy', money(egresos), CircleMinus, 'rojo', { filtro: egreso }),
                cifra('Saldo de hoy', money(ingresos - egresos), Wallet, 'modulo', { filtro: deHoy }),
                grupo('Movimientos de hoy', movimientos, deHoy, Repeat, 'neutro', { conParte: false }),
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
            cifra('Ingresos', money(resumen?.ingresos), CirclePlus, 'verde', { filtro: conTipo('ingreso') }),
            cifra('Gastos', money(resumen?.egresos), CircleMinus, 'rojo', { filtro: conTipo('egreso') }),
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
            const enDolares = (c) => c.moneda === 'USD';
            const dolares = cuantos(filas, enDolares);
            return {
                tarjetas: [
                    ...catalogo('Cuentas', CreditCard, filas),
                    grupo('En dólares', filas, enDolares, Coins, 'modulo'),
                ],
                reparto: reparto('Cuentas por moneda', [
                    ['Soles', filas.length - dolares, SERIES[0]],
                    ['Dólares', dolares, SERIES[1]],
                ]),
            };
        }
        if (pestana === 'tarjetas') {
            const vigente = conEstado('activa');
            const si = cuantos(filas, vigente);
            return {
                tarjetas: [
                    todas('Tarjetas', filas.length, CreditCard),
                    grupo('Activas', filas, vigente, CircleCheck, 'verde'),
                    grupo('No activas', filas, (t) => !vigente(t), CircleX, 'rojo'),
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
        const del = cuantos(roles, esAdmin);

        return {
            tarjetas: [
                todas('Roles', roles.length, Shield),
                grupo('Del sistema', roles, esAdmin, Lock, 'modulo'),
                grupo('Propios', roles, (r) => !esAdmin(r), ShieldCheck, 'verde'),
            ],
            reparto: reparto('Origen de los roles', [
                ['Del sistema', del, SERIES[0]],
                ['Propios', roles.length - del, SERIES[1]],
            ]),
        };
    },

    usuarios: (usuarios) => ({
        tarjetas: [
            todas('Usuarios', usuarios.length, User),
            grupo('Administradores', usuarios, (u) => Boolean(u.roles?.some(esAdmin)), ShieldCheck, 'modulo'),
            grupo('Con caja', usuarios, (u) => Boolean(u.caja), Wallet, 'verde'),
            grupo('Sin rol', usuarios, (u) => !u.roles?.length, UserX, 'ambar'),
        ],
        reparto: porGrupo('Usuarios por rol', usuarios, (u) => u.roles?.[0]?.name),
    }),
};
