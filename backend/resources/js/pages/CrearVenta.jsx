import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api, { asList } from '../lib/api';
import { opcionesAlmacen } from '../lib/almacenes';
import { useToast } from '../lib/toast';
import { useAuth } from '../lib/auth';
import { hoy } from '../lib/fechas';
import Layout from '../components/Layout';
import AgregarProductoPanel from '../components/productos/AgregarProductoPanel';
import CajaPagos from '../components/productos/CajaPagos';
import FormularioDocumento, { Observaciones, Total } from '../components/productos/FormularioDocumento';
import TablaLineas from '../components/productos/TablaLineas';
import { PRECIO_VENTA, num, sumarLineas } from '../components/productos/lineas';
import { Alert, Badge, Input, SearchSelect, Seccion, Select, Spinner } from '../components/ui';
import { ESTADOS_SUNAT } from '../lib/comprobantes';

/** Venta al paso: no se identifica al comprador. */
const CLIENTE_GENERICO = 'Clientes varios';

const emptyPago = () => ({ tipo: 'efectivo', cuentaId: '', billeteraId: '', monto: '' });

/** Cantidades de unas líneas, sumadas por producto y en su unidad base. */
const enUnidadBase = (detalles) =>
    (detalles ?? []).reduce((acc, d) => {
        const productoId = String(d.presentacion?.producto?.id ?? '');
        const factor = Number(d.presentacion?.factor_conversion) || 1;
        acc[productoId] = (acc[productoId] ?? 0) + (Number(d.cantidad) || 0) * factor;
        return acc;
    }, {});

export default function CrearVenta() {
    const toast = useToast();
    const navigate = useNavigate();
    const { user } = useAuth();
    /** Con id en la URL se edita una venta existente; sin id, se crea una nueva. */
    const { id: ventaId } = useParams();
    const editando = Boolean(ventaId);
    /** Con ?pedido=ID la venta nace de un pedido: se precarga y, al guardar, lo convierte. */
    const [searchParams] = useSearchParams();
    const pedidoId = searchParams.get('pedido');
    const desdePedido = Boolean(pedidoId) && !editando;
    /** Se llega desde Comprobantes a corregir uno: al terminar se vuelve allí. */
    const volverAComprobantes = editando && searchParams.get('volver') === 'comprobantes';

    const [clientes, setClientes] = useState([]);
    const [almacenes, setAlmacenes] = useState([]);
    const [productos, setProductos] = useState([]);
    const [existencias, setExistencias] = useState([]);
    const [cuentas, setCuentas] = useState([]);
    const [billeteras, setBilleteras] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    /** La boleta o factura de la venta que se edita, si tiene. */
    const [comprobante, setComprobante] = useState(null);

    const [form, setForm] = useState({
        cliente_id: '',
        almacen_id: '',
        fecha_emision: hoy(),
        tipo_pago: 'contado',
        comprobante: 'nota_venta',
        fecha_vencimiento: '',
        observaciones: '',
    });

    /** Productos ya agregados a la venta. */
    const [items, setItems] = useState([]);
    /**
     * Lo que ya es de este documento (en unidad base, por producto): la reserva
     * del pedido que se convierte, o lo vendido en la venta que se edita. Al
     * guardar se libera, así que cuenta como disponible.
     */
    const [reservaPropia, setReservaPropia] = useState({ almacenId: null, porProducto: {} });

    const [pagos, setPagos] = useState([emptyPago()]);
    /** Off = un solo método de pago (el caso normal). On = varios métodos. */
    const [mixto, setMixto] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [cliRes, almRes, prodRes, existRes, cuentasRes, billeterasRes] = await Promise.all([
                api.get('/clientes'),
                api.get('/almacenes'),
                api.get('/productos', { params: { per_page: 500 } }),
                api.get('/existencias'),
                api.get('/cuentas-bancarias'),
                api.get('/billeteras-digitales'),
            ]);
            setClientes(asList(cliRes));
            const listaAlmacenes = asList(almRes);
            setAlmacenes(listaAlmacenes);
            setProductos(asList(prodRes));
            setExistencias(asList(existRes));
            setCuentas(asList(cuentasRes));
            setBilleteras(asList(billeterasRes));

            // Con un solo almacén no tiene sentido hacer elegir.
            if (listaAlmacenes.length === 1) {
                setForm((prev) => ({ ...prev, almacen_id: String(listaAlmacenes[0].id) }));
            }

            // Modo edición: la venta se vuelca al formulario, los ítems y los pagos.
            if (ventaId) {
                const res = await api.get(`/notas-venta/${ventaId}`);
                const venta = res.data?.data ?? res.data;

                setForm({
                    cliente_id: venta.cliente_id ? String(venta.cliente_id) : '',
                    almacen_id: venta.almacen_id ? String(venta.almacen_id) : '',
                    fecha_emision: String(venta.fecha_emision ?? '').slice(0, 10) || hoy(),
                    tipo_pago: venta.tipo_pago ?? 'contado',
                    observaciones: venta.observaciones ?? '',
                    fecha_vencimiento: String(venta.comprobante?.fecha_vencimiento ?? '').slice(0, 10),
                });
                setComprobante(venta.comprobante ?? null);
                setReservaPropia({ almacenId: String(venta.almacen_id), porProducto: enUnidadBase(venta.detalles) });

                setItems(
                    (venta.detalles ?? []).map((d) => ({
                        producto_id: String(d.presentacion?.producto?.id ?? ''),
                        producto_presentacion_id: String(d.producto_presentacion_id),
                        cantidad: String(Number(d.cantidad) || 0),
                        precio_unitario: String(Number(d.precio_unitario) || 0),
                    })),
                );

                // Al crédito el pago es un apunte automático, no un cobro real.
                const cobros = (venta.pagos ?? []).filter((p) => p.forma_pago !== 'credito');
                if (cobros.length) {
                    setPagos(
                        cobros.map((p) => ({
                            tipo: p.forma_pago ?? 'efectivo',
                            cuentaId: p.cuenta_bancaria_id ? String(p.cuenta_bancaria_id) : '',
                            billeteraId: p.billetera_id ? String(p.billetera_id) : '',
                            monto: String(Number(p.monto) || 0),
                        })),
                    );
                    setMixto(cobros.length > 1);
                }
            }

            // Conversión de pedido: el pedido se vuelca al formulario como venta nueva.
            if (desdePedido) {
                const res = await api.get(`/pedidos/${pedidoId}`);
                const pedido = res.data?.data ?? res.data;

                if (pedido.estado !== 'pendiente') {
                    toast.error('Este pedido ya no está pendiente.');
                    navigate('/pedidos');
                    return;
                }

                setForm((prev) => ({
                    ...prev,
                    cliente_id: pedido.cliente_id ? String(pedido.cliente_id) : '',
                    almacen_id: String(pedido.almacen_id),
                    observaciones: pedido.observaciones ?? '',
                }));

                const detalles = pedido.detalles ?? [];
                setItems(
                    detalles.map((d) => ({
                        producto_id: String(d.presentacion?.producto?.id ?? ''),
                        producto_presentacion_id: String(d.producto_presentacion_id),
                        cantidad: String(Number(d.cantidad) || 0),
                        precio_unitario: String(Number(d.precio_unitario) || 0),
                    })),
                );

                setReservaPropia({ almacenId: String(pedido.almacen_id), porProducto: enUnidadBase(detalles) });
            }
        } catch {
            toast.error('No se pudieron cargar los datos.');
        } finally {
            setLoading(false);
        }
    }, [toast, ventaId, pedidoId, desdePedido, navigate]);

    useEffect(() => {
        load();
    }, [load]);

    const productoDe = useCallback(
        (productoId) => productos.find((p) => String(p.id) === String(productoId)) ?? null,
        [productos],
    );

    const presentacionDe = useCallback(
        (productoId, presentacionId) =>
            (productoDe(productoId)?.presentaciones ?? []).find(
                (pres) => String(pres.id) === String(presentacionId),
            ) ?? null,
        [productoDe],
    );

    /**
     * Stock DISPONIBLE (en unidad base) de cada producto en el almacén elegido:
     * lo físico menos lo reservado por pedidos pendientes. Vender lo reservado
     * dejaría a esos pedidos sin mercadería.
     */
    const stockDelAlmacen = useMemo(() => {
        if (!form.almacen_id) return {};
        const propia =
            reservaPropia.almacenId === String(form.almacen_id) ? reservaPropia.porProducto : {};

        return existencias
            .filter((e) => String(e.almacen_id ?? e.almacen?.id) === String(form.almacen_id))
            .reduce((acc, e) => {
                const productoId = String(e.producto_id);
                const disponible = Number(e.stock_disponible ?? e.stock_actual) || 0;
                acc[productoId] = disponible + (propia[productoId] ?? 0);
                return acc;
            }, {});
    }, [existencias, form.almacen_id, reservaPropia]);

    /** Se vende lo que hay: solo productos con stock en el almacén elegido. */
    const productosDisponibles = useMemo(
        () => productos.filter((p) => (stockDelAlmacen[String(p.id)] ?? 0) > 0),
        [productos, stockDelAlmacen],
    );

    /** Unidades del producto con el disponible ya convertido a esa unidad. */
    const unidadesDe = useCallback(
        (productoId) => {
            const p = productoDe(productoId);
            if (!p) return [];

            const stockBase = stockDelAlmacen[String(p.id)] ?? 0;
            const abrev = p.unidad_medida?.abreviatura ?? '';

            return (p.presentaciones ?? [])
                .filter((pres) => pres.activo !== false)
                .map((pres) => {
                    const factor = Number(pres.factor_conversion) || 1;
                    return {
                        value: String(pres.id),
                        label: pres.nombre,
                        factor,
                        abrev,
                        stockBase,
                        disponible: Math.floor((stockBase / factor) * 100) / 100,
                    };
                });
        },
        [productoDe, stockDelAlmacen],
    );

    const disponibleDe = (productoId, presentacionId) =>
        unidadesDe(productoId).find((u) => String(u.value) === String(presentacionId)) ?? null;

    const setField = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));
    const agregarLineas = (elegidas) => setItems((prev) => sumarLineas(prev, elegidas, PRECIO_VENTA));

    const setItem = (i, patch) =>
        setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));

    /** Cambiar la unidad de una fila trae el precio de venta de esa presentación. */
    const cambiarUnidadItem = (i, presentacionId) =>
        setItem(i, {
            producto_presentacion_id: presentacionId,
            precio_unitario: String(
                Number(presentacionDe(items[i].producto_id, presentacionId)?.precio_venta) || 0,
            ),
        });

    const quitarItem = (i) => setItems((prev) => prev.filter((_, idx) => idx !== i));

    const setPago = (i, patch) => setPagos((prev) => prev.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
    const addPago = () => setPagos((prev) => [...prev, emptyPago()]);
    const removePago = (i) => setPagos((prev) => (prev.length === 1 ? prev : prev.filter((_, idx) => idx !== i)));

    const total = items.reduce(
        (acc, it) => acc + (Number(it.cantidad) || 0) * (Number(it.precio_unitario) || 0),
        0,
    );
    const esContado = form.tipo_pago === 'contado';
    const esFactura = editando ? comprobante?.tipo === '01' : form.comprobante === 'factura';
    const pideVencimiento = esFactura && !esContado;

    /** En modo simple hay un solo pago que cubre el total. */
    const pagosEfectivos = mixto ? pagos : [{ ...pagos[0], monto: String(total) }];
    const pagado = pagosEfectivos.reduce((acc, p) => acc + (Number(p.monto) || 0), 0);
    const saldo = total - pagado;

    const alternarMixto = () => {
        setMixto((prev) => {
            if (!prev && !Number(pagos[0].monto)) {
                setPagos((ps) => ps.map((p, i) => (i === 0 ? { ...p, monto: String(total) } : p)));
            }
            if (prev) setPagos((ps) => ps.slice(0, 1));
            return !prev;
        });
    };

    const volver = () =>
        navigate(desdePedido ? '/pedidos' : volverAComprobantes ? '/comprobantes' : '/notas-venta');

    const guardar = async () => {
        if (items.length === 0) return toast.error('Agrega al menos un producto.');
        if (!form.almacen_id) return toast.error('Selecciona el almacén.');
        if (form.tipo_pago === 'credito' && !form.cliente_id) {
            return toast.error('Para una venta al crédito debes seleccionar un cliente.');
        }
        const cliente = clientes.find((c) => String(c.id) === String(form.cliente_id));
        if (esFactura) {
            if (cliente?.tipo_documento !== 'RUC') return toast.error('La factura necesita un cliente con RUC.');
            if (pideVencimiento && !form.fecha_vencimiento) return toast.error('Indica cuándo vence la factura.');
        }

        // El stock se descuenta al vender: se avisa aquí antes de que falle el backend.
        const sinStock = items.find((it) => {
            const u = disponibleDe(it.producto_id, it.producto_presentacion_id);
            return u && Number(it.cantidad) > u.disponible;
        });
        if (sinStock) {
            const u = disponibleDe(sinStock.producto_id, sinStock.producto_presentacion_id);
            const nombre = productoDe(sinStock.producto_id)?.nombre ?? 'El producto';
            return toast.error(`"${nombre}" solo tiene ${num(u.disponible)} disponibles.`);
        }

        setSaving(true);

        const detalles = items.map((it) => {
            const cantidad = Number(it.cantidad) || 0;
            const precio = Number(it.precio_unitario) || 0;
            return {
                producto_presentacion_id: it.producto_presentacion_id,
                cantidad,
                precio_unitario: precio,
                descuento: 0,
                subtotal: Math.round(cantidad * precio * 100) / 100,
            };
        });

        const pagosPayload = esContado
            ? pagosEfectivos
                  .filter((p) => p.tipo && Number(p.monto) > 0)
                  .map((p) => ({
                      metodo_pago_id: null,
                      forma_pago: p.tipo,
                      cuenta_bancaria_id: p.tipo === 'transferencia' ? p.cuentaId || null : null,
                      billetera_id: p.tipo === 'billetera' ? p.billeteraId || null : null,
                      monto: Number(p.monto),
                      fecha: form.fecha_emision,
                      referencia: null,
                  }))
            : [{ metodo_pago_id: null, forma_pago: 'credito', monto: total, fecha: form.fecha_emision, referencia: null }];

        if (pagosPayload.length === 0) {
            toast.error('Indica el método de pago.');
            setSaving(false);
            return;
        }

        try {
            const cuerpo = {
                cliente_id: form.cliente_id || null,
                almacen_id: form.almacen_id,
                vendedor_id: user?.id,
                fecha_emision: form.fecha_emision,
                moneda: 'PEN',
                tipo_pago: form.tipo_pago,
                subtotal: total,
                descuento_total: 0,
                total,
                observaciones: form.observaciones,
                serie: 'NV01',
                ...(editando ? {} : { comprobante: form.comprobante }),
                fecha_vencimiento: pideVencimiento ? form.fecha_vencimiento : null,
                detalles,
                pagos: pagosPayload,
            };

            if (editando) {
                await api.put(`/notas-venta/${ventaId}`, cuerpo);
            } else if (desdePedido) {
                await api.post(`/pedidos/${pedidoId}/convertir`, cuerpo);
            } else {
                await api.post('/notas-venta', cuerpo);
            }

            toast.success(
                editando
                    ? comprobante
                        ? `Venta actualizada y XML de la ${comprobante.tipo_nombre.toLowerCase()} ${comprobante.documento} generado de nuevo.`
                        : 'Venta actualizada. Stock y caja recalculados.'
                    : desdePedido
                      ? 'Pedido convertido en venta. Reserva liberada y stock descontado.'
                      : 'Venta registrada. Stock descontado del almacén.',
            );
            if (!editando && form.comprobante !== 'nota_venta') {
                toast.success('Comprobante generado: envíalo a SUNAT desde Comprobantes electrónicos.');
            }
            volver();
        } catch (err) {
            const msg = err.response?.data?.message;
            const firstErr = err.response?.data?.errors
                ? Object.values(err.response.data.errors)[0]?.[0]
                : null;
            toast.error(firstErr ?? msg ?? 'No se pudo registrar la venta.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <Layout>
                <div className="flex items-center justify-center py-24">
                    <Spinner size="lg" className="text-primary-600" />
                </div>
            </Layout>
        );
    }

    return (
        <Layout>
            <FormularioDocumento
                titulo={
                    comprobante
                        ? `Editar ${comprobante.tipo_nombre.toLowerCase()} ${comprobante.documento}`
                        : editando
                          ? 'Editar venta'
                          : desdePedido
                            ? 'Convertir pedido en venta'
                            : 'Nueva venta'
                }
                cantidad={items.length}
                onVolver={volver}
                onGuardar={guardar}
                guardando={saving}
                textoGuardar={comprobante ? 'Guardar y generar XML' : editando ? 'Guardar cambios' : 'Registrar venta'}
                productos={
                    <>
                        {!form.almacen_id ? (
                            <Alert variant="info">Elige un almacén para ver los productos con stock.</Alert>
                        ) : (
                            <AgregarProductoPanel
                                key={form.almacen_id}
                                productos={productosDisponibles}
                                stock={stockDelAlmacen}
                                stockLabel="Disponible"
                                precio={PRECIO_VENTA}
                                lineas={items}
                                vacio="Sin productos con stock en este almacén"
                                onAgregar={agregarLineas}
                            />
                        )}
                        <TablaLineas
                            items={items}
                            productoDe={productoDe}
                            onUnidad={cambiarUnidadItem}
                            onCantidad={(i, cantidad) => setItem(i, { cantidad })}
                            precio={PRECIO_VENTA}
                            onPrecio={(i, precio_unitario) => setItem(i, { precio_unitario })}
                            disponible={(it) =>
                                disponibleDe(it.producto_id, it.producto_presentacion_id)?.disponible
                            }
                            errorDe={(it) => {
                                const u = disponibleDe(it.producto_id, it.producto_presentacion_id);
                                return u && Number(it.cantidad) > u.disponible ? 'Sin stock' : undefined;
                            }}
                            onQuitar={quitarItem}
                        />
                    </>
                }
            >
                <Seccion title="Venta">
                    <div className="flex flex-col gap-3">
                        <div>
                            <SearchSelect
                                label={esContado ? 'Cliente (opcional)' : 'Cliente'}
                                value={form.cliente_id}
                                onChange={(v) => setField('cliente_id', v)}
                                options={clientes.map((c) => ({
                                    value: String(c.id),
                                    label: c.nombre ?? c.razon_social ?? `#${c.id}`,
                                    detalle: c.numero_documento ?? '',
                                    keywords: c.numero_documento ?? '',
                                }))}
                                placeholder={CLIENTE_GENERICO}
                                emptyText="Sin coincidencias"
                            />
                            {!esContado && !form.cliente_id && (
                                <p className="mt-1 text-xs text-red-600">
                                    Una venta al crédito necesita un cliente identificado.
                                </p>
                            )}
                        </div>
                        <Select
                            label="Almacén"
                            value={form.almacen_id}
                            // Cambiar de almacén invalida los productos ya elegidos.
                            onChange={(e) => {
                                setField('almacen_id', e.target.value);
                                setItems([]);
                            }}
                            options={[
                                { value: '', label: 'Selecciona…' },
                                ...opcionesAlmacen(almacenes, form.almacen_id),
                            ]}
                        />
                        <div className="grid grid-cols-2 gap-3">
                            <Input
                                label="Fecha"
                                type="date"
                                value={form.fecha_emision}
                                onChange={(e) => setField('fecha_emision', e.target.value)}
                            />
                            <Select
                                label="Tipo de pago"
                                value={form.tipo_pago}
                                onChange={(e) => setField('tipo_pago', e.target.value)}
                                options={[
                                    { value: 'contado', label: 'Contado' },
                                    { value: 'credito', label: 'Crédito' },
                                ]}
                            />
                        </div>
                        {esContado ? (
                            <CajaPagos
                                cuentas={cuentas}
                                billeteras={billeteras}
                                pagos={pagos}
                                mixto={mixto}
                                onAlternarMixto={alternarMixto}
                                onCambiar={setPago}
                                onAgregar={addPago}
                                onQuitar={removePago}
                                pagado={pagado}
                                saldo={saldo}
                                textos={{ pagado: 'Cobrado', falta: 'Falta cobrar', exceso: 'Vuelto' }}
                            />
                        ) : (
                            <Alert variant="info">
                                Venta al crédito: queda como cuenta por cobrar del cliente, sin cobro ahora.
                            </Alert>
                        )}
                        <Observaciones
                            value={form.observaciones}
                            onChange={(v) => setField('observaciones', v)}
                            placeholder="Notas de esta venta…"
                        />
                    </div>
                </Seccion>

                {!editando && (
                    <Seccion title="Comprobante">
                        <div className="flex flex-col gap-3">
                            <Select
                                label="Emitir"
                                value={form.comprobante}
                                onChange={(e) => setField('comprobante', e.target.value)}
                                options={[
                                    { value: 'nota_venta', label: 'Nota de venta' },
                                    { value: 'boleta', label: 'Boleta electrónica' },
                                    { value: 'factura', label: 'Factura electrónica' },
                                ]}
                            />
                            {pideVencimiento && (
                                <Input
                                    label="Vence el"
                                    type="date"
                                    value={form.fecha_vencimiento}
                                    onChange={(e) => setField('fecha_vencimiento', e.target.value)}
                                />
                            )}
                        </div>
                    </Seccion>
                )}

                {editando && comprobante && (
                    <Seccion title="Comprobante">
                        <div className="flex flex-col gap-3">
                            <p className="flex items-center justify-between gap-3 text-sm">
                                <span className="font-semibold text-warm-900">
                                    {comprobante.tipo_nombre} {comprobante.documento}
                                </span>
                                <Badge variant={ESTADOS_SUNAT[comprobante.estado]?.variant ?? 'gray'}>
                                    {ESTADOS_SUNAT[comprobante.estado]?.label ?? comprobante.estado}
                                </Badge>
                            </p>
                            {!comprobante.editable && (
                                <Alert variant="warning">
                                    Ya salió a SUNAT: esta venta se corrige con una nota de crédito.
                                </Alert>
                            )}
                            {pideVencimiento && (
                                <Input
                                    label="Vence el"
                                    type="date"
                                    value={form.fecha_vencimiento}
                                    onChange={(e) => setField('fecha_vencimiento', e.target.value)}
                                />
                            )}
                        </div>
                    </Seccion>
                )}

                <Seccion title="Resumen">
                    <Total label="Total de la venta" valor={total} />
                </Seccion>
            </FormularioDocumento>
        </Layout>
    );
}
