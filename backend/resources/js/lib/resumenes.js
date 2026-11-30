/**
 * Las cifras de las tarjetas que acompañan a cada listado: { label, valor, tono }.
 * Cada función recibe lo que su vista ya cargó.
 */
import { estaAceptado, sePuedeEnviar } from './comprobantes';
import { diaDe, esDeEsteMes, esHoy, hoy } from './fechas';

const money = (n) =>
    new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(Number(n) || 0);

const NEUTRO = 'text-warm-900';
const VERDE = 'text-green-600';
const AMBAR = 'text-amber-600';
const ROJO = 'text-red-600';
const MODULO = 'text-primary-600';

const cifra = (label, valor, tono = NEUTRO) => ({ label, valor, tono });
const cuantos = (lista, condicion) => lista.filter(condicion).length;
const suma = (lista, campo) => lista.reduce((total, fila) => total + (Number(fila[campo]) || 0), 0);
const activos = (lista) => cuantos(lista, (x) => Boolean(x.activo));
const inactivos = (lista) => cuantos(lista, (x) => !x.activo);

/** Total, activos e inactivos: lo que cuentan los catálogos. */
const catalogo = (nombre, lista) => [
    cifra(nombre, lista.length),
    cifra('Activos', activos(lista), VERDE),
    cifra('Inactivos', inactivos(lista), ROJO),
];

const motivosDeCaja = (motivos) => [
    cifra('De egreso', cuantos(motivos, (m) => m.tipo === 'salida'), ROJO),
    cifra('De ingreso', cuantos(motivos, (m) => m.tipo === 'entrada'), VERDE),
    cifra('Del sistema', cuantos(motivos, (m) => m.es_sistema), MODULO),
    cifra('Inactivos', inactivos(motivos), AMBAR),
];

/** Saldos por cobrar o por pagar; las anuladas no cuentan. */
const cuentas = (lista, titulo) => {
    const vigentes = lista.filter((c) => c.estado !== 'anulado');
    const abiertas = vigentes.filter((c) => Number(c.saldo) > 0);
    const vencidas = abiertas.filter((c) => c.fecha_vencimiento && diaDe(c.fecha_vencimiento) < hoy());

    return [
        cifra(titulo, money(suma(abiertas, 'saldo')), MODULO),
        cifra('Vencido', money(suma(vencidas, 'saldo')), ROJO),
        cifra('Cuentas abiertas', abiertas.length, AMBAR),
        cifra('Pagadas', vigentes.length - abiertas.length, VERDE),
    ];
};

export const cifrasDe = {
    /** El servidor las calcula sobre todas las ventas: la tabla solo trae las últimas. */
    notasVenta: (resumen) => [
        cifra('Vendido hoy', money(resumen?.vendido_hoy), MODULO),
        cifra('Vendido este mes', money(resumen?.vendido_mes), VERDE),
        cifra('Al crédito este mes', money(resumen?.credito_mes), AMBAR),
        cifra('Anuladas', resumen?.anuladas ?? 0, ROJO),
    ],

    compras: (compras) => {
        const vigentes = compras.filter((c) => c.estado !== 'anulada');
        const delMes = vigentes.filter((c) => esDeEsteMes(c.fecha));
        const porRecibir = (c) => !c.finalizado && (c.detalles ?? []).some((d) => Number(d.pendiente) > 0);

        return [
            cifra('Comprado este mes', money(suma(delMes, 'total')), MODULO),
            cifra('Al crédito este mes', money(suma(delMes.filter((c) => c.forma_pago === 'credito'), 'total')), AMBAR),
            cifra('Por recibir', cuantos(vigentes, porRecibir), AMBAR),
            cifra('Anuladas', compras.length - vigentes.length, ROJO),
        ];
    },

    ordenesCompra: (ordenes) => {
        const vigentes = ordenes.filter((o) => o.estado !== 'anulada');

        return [
            cifra('Órdenes', ordenes.length),
            cifra('Emitidas este mes', cuantos(vigentes, (o) => esDeEsteMes(o.fecha_emision)), MODULO),
            cifra('Sin compra', cuantos(vigentes, (o) => !o.compras_count), AMBAR),
            cifra('Con compra', cuantos(vigentes, (o) => o.compras_count > 0), VERDE),
        ];
    },

    recepciones: (recepciones) => {
        const vigentes = recepciones.filter((r) => r.activo !== false);

        return [
            cifra('Recibidas este mes', cuantos(vigentes, (r) => esDeEsteMes(r.fecha_recepcion)), MODULO),
            cifra('Completas', cuantos(vigentes, (r) => r.estado === 'completa'), VERDE),
            cifra('Parciales', cuantos(vigentes, (r) => r.estado === 'parcial'), AMBAR),
            cifra('Deshechas', recepciones.length - vigentes.length, ROJO),
        ];
    },

    comprobantes: (comprobantes) => [
        cifra('Emitidos este mes', cuantos(comprobantes, (c) => esDeEsteMes(c.fecha_emision)), MODULO),
        cifra('Por enviar', cuantos(comprobantes, sePuedeEnviar), AMBAR),
        cifra('Aceptados', cuantos(comprobantes, estaAceptado), VERDE),
        cifra('Rechazados', cuantos(comprobantes, (c) => c.estado === 'rechazado'), ROJO),
    ],

    clientes: (clientes) => [
        cifra('Clientes', clientes.length),
        cifra('Con RUC', cuantos(clientes, (c) => c.tipo_documento === 'RUC'), MODULO),
        cifra('Con DNI', cuantos(clientes, (c) => c.tipo_documento === 'DNI'), VERDE),
        cifra('Sin teléfono', cuantos(clientes, (c) => !c.telefono), AMBAR),
    ],

    proveedores: (proveedores) => [
        ...catalogo('Proveedores', proveedores),
        cifra('Sin RUC', cuantos(proveedores, (p) => !p.ruc), AMBAR),
    ],

    /** `total` es el del servidor: puede haber más productos que los cargados. */
    productos: (productos, total) => [
        cifra('Productos', total ?? productos.length),
        cifra('Activos', activos(productos), VERDE),
        cifra('Inactivos', inactivos(productos), ROJO),
        cifra('Sin unidades de venta', cuantos(productos, (p) => !p.presentaciones?.length), AMBAR),
    ],

    categorias: (categorias) => [
        cifra('Categorías', cuantos(categorias, (c) => !c.categoria_padre_id)),
        cifra('Sub-categorías', cuantos(categorias, (c) => c.categoria_padre_id), MODULO),
        cifra('Activas', activos(categorias), VERDE),
        cifra('Inactivas', inactivos(categorias), ROJO),
    ],

    marcas: (marcas, subMarcas) => {
        const conSubMarcas = new Set(subMarcas.map((s) => s.marca_id));

        return [
            cifra('Marcas', marcas.length),
            cifra('Activas', activos(marcas), VERDE),
            cifra('Inactivas', inactivos(marcas), ROJO),
            cifra('Sin sub-marcas', cuantos(marcas, (m) => !conSubMarcas.has(m.id)), AMBAR),
        ];
    },

    subMarcas: (subMarcas) => [
        cifra('Sub-marcas', subMarcas.length),
        cifra('Activas', activos(subMarcas), VERDE),
        cifra('Inactivas', inactivos(subMarcas), ROJO),
        cifra('Marcas con sub-marcas', new Set(subMarcas.map((s) => s.marca_id)).size, MODULO),
    ],

    unidades: (unidades) => [
        cifra('Unidades', unidades.length),
        cifra('Base', cuantos(unidades, (u) => Number(u.factor_base) === 1), MODULO),
        cifra('Derivadas', cuantos(unidades, (u) => Number(u.factor_base) !== 1), AMBAR),
    ],

    almacenes: (almacenes) => [
        ...catalogo('Almacenes', almacenes),
        cifra('Tiendas', cuantos(almacenes, (a) => a.tipo === 'tienda'), MODULO),
    ],

    ajustes: (ajustes) => [
        cifra('Ajustes este mes', cuantos(ajustes, (a) => esDeEsteMes(a.fecha)), MODULO),
        cifra('Entradas', cuantos(ajustes, (a) => a.tipo === 'entrada'), VERDE),
        cifra('Salidas', cuantos(ajustes, (a) => a.tipo === 'salida'), ROJO),
        cifra('Pendientes', cuantos(ajustes, (a) => a.estado === 'pendiente'), AMBAR),
    ],

    motivosInventario: (motivos) => motivosDeCaja(motivos),
    motivosCaja: motivosDeCaja,

    transferencias: (guias) => [
        cifra('Pendientes', cuantos(guias, (g) => g.estado === 'pendiente'), AMBAR),
        cifra('En tránsito', cuantos(guias, (g) => g.estado === 'en_transito'), MODULO),
        cifra('Recibidas', cuantos(guias, (g) => g.estado === 'recibida'), VERDE),
        cifra('Canceladas', cuantos(guias, (g) => g.estado === 'cancelada'), ROJO),
    ],

    motivosTraslado: (motivos) => [
        ...catalogo('Motivos', motivos),
        cifra('Del sistema', cuantos(motivos, (m) => m.es_sistema), MODULO),
    ],

    /** Los de la pestaña abierta: lo que presté o lo que me prestaron. */
    prestamos: (prestamos) => {
        const abiertos = prestamos.filter((p) => p.estado !== 'devuelto');
        const vencido = (p) => p.fecha_devolucion_esperada && diaDe(p.fecha_devolucion_esperada) < hoy();

        return [
            cifra('Préstamos', prestamos.length),
            cifra('Por devolver', abiertos.length, AMBAR),
            cifra('Vencidos', cuantos(abiertos, vencido), ROJO),
            cifra('Devueltos', prestamos.length - abiertos.length, VERDE),
        ];
    },

    tomas: (tomas) => [
        cifra('Tomas', tomas.length),
        cifra('Este mes', cuantos(tomas, (t) => esDeEsteMes(t.fecha)), MODULO),
        cifra('En proceso', cuantos(tomas, (t) => t.estado === 'en_proceso'), AMBAR),
        cifra('Cerradas', cuantos(tomas, (t) => t.estado === 'cerrado'), VERDE),
    ],

    /** El servidor entrega los últimos 1000: con ese tope las cifras son de ellos. */
    kardex: (movimientos) => [
        cifra(movimientos.length >= 1000 ? 'Últimos movimientos' : 'Movimientos', movimientos.length),
        cifra('Hoy', cuantos(movimientos, (m) => esHoy(m.fecha)), MODULO),
        cifra('Entradas', cuantos(movimientos, (m) => m.tipo_movimiento === 'entrada'), VERDE),
        cifra('Salidas', cuantos(movimientos, (m) => m.tipo_movimiento === 'salida'), ROJO),
    ],

    cajas: (cajas) => [
        cifra('Cajas', cajas.length),
        cifra('Activas', activos(cajas), VERDE),
        cifra('Con responsable', cuantos(cajas, (c) => c.usuario), MODULO),
        cifra('Sin responsable', cuantos(cajas, (c) => !c.usuario), AMBAR),
    ],

    cierres: (cierres) => {
        const diferencias = cierres.map((c) => Number(c.diferencia) || 0);
        const faltan = diferencias.filter((d) => d < -0.001);
        const sobran = diferencias.filter((d) => d > 0.001);
        const total = (lista) => lista.reduce((acc, d) => acc + Math.abs(d), 0);

        return [
            cifra('Cierres', cierres.length),
            cifra('Cuadrados', cierres.length - faltan.length - sobran.length, VERDE),
            cifra('Faltante acumulado', money(total(faltan)), ROJO),
            cifra('Sobrante acumulado', money(total(sobran)), AMBAR),
        ];
    },

    /** Solo las de hoy: el servidor entrega los últimos movimientos, no todos. */
    movimientosCaja: (movimientos) => {
        const deHoy = movimientos.filter((m) => esHoy(m.fecha));
        const ingresos = suma(deHoy.filter((m) => m.tipo === 'ingreso'), 'monto');
        const egresos = suma(deHoy.filter((m) => m.tipo === 'egreso'), 'monto');

        return [
            cifra('Ingresos de hoy', money(ingresos), VERDE),
            cifra('Egresos de hoy', money(egresos), ROJO),
            cifra('Saldo de hoy', money(ingresos - egresos), MODULO),
            cifra('Movimientos de hoy', deHoy.length),
        ];
    },

    porCobrar: (lista) => cuentas(lista, 'Por cobrar'),
    porPagar: (lista) => cuentas(lista, 'Por pagar'),

    /** Cuentas y medios de pago: una pestaña por cada tipo. */
    medios: (pestana, filas) => {
        if (pestana === 'cuentas') {
            return [
                ...catalogo('Cuentas', filas),
                cifra('En dólares', cuantos(filas, (c) => c.moneda === 'USD'), MODULO),
            ];
        }
        if (pestana === 'tarjetas') {
            const vigentes = cuantos(filas, (t) => t.estado === 'activa');
            return [
                cifra('Tarjetas', filas.length),
                cifra('Activas', vigentes, VERDE),
                cifra('No activas', filas.length - vigentes, ROJO),
            ];
        }
        return catalogo(pestana === 'bancos' ? 'Bancos' : 'Billeteras', filas);
    },

    roles: (roles) => {
        const delSistema = cuantos(roles, (r) => r.name === 'admin' || r.name === 'super-admin');

        return [
            cifra('Roles', roles.length),
            cifra('Del sistema', delSistema, MODULO),
            cifra('Propios', roles.length - delSistema, VERDE),
        ];
    },

    usuarios: (usuarios) => {
        const esAdmin = (u) => u.roles?.some((r) => r.name === 'admin' || r.name === 'super-admin');

        return [
            cifra('Usuarios', usuarios.length),
            cifra('Administradores', cuantos(usuarios, esAdmin), MODULO),
            cifra('Con caja', cuantos(usuarios, (u) => u.caja), VERDE),
            cifra('Sin rol', cuantos(usuarios, (u) => !u.roles?.length), AMBAR),
        ];
    },
};
