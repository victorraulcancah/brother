import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api, { asList } from '../lib/api';
import { opcionesAlmacen } from '../lib/almacenes';
import { useToast } from '../lib/toast';
import { useAuth } from '../lib/auth';
import Layout from '../components/Layout';
import AgregarProductoPanel from '../components/productos/AgregarProductoPanel';
import FormularioDocumento, { Observaciones, Total } from '../components/productos/FormularioDocumento';
import TablaLineas from '../components/productos/TablaLineas';
import { PRECIO_VENTA, num, sumarLineas } from '../components/productos/lineas';
import { Alert, Input, SearchSelect, Seccion, Select, Spinner } from '../components/ui';

const hoy = () => new Date().toISOString().slice(0, 10);

const CLIENTE_GENERICO = 'Clientes varios';


/**
 * Pedido de cliente. A diferencia de una venta no cobra ni descuenta stock: al
 * guardarlo reserva la mercadería (queda apartada y deja de estar disponible
 * para otras ventas) hasta que se convierta en venta o se cancele.
 */
export default function CrearPedido() {
    const toast = useToast();
    const navigate = useNavigate();
    const { user } = useAuth();
    /** Con id en la URL se edita un pedido pendiente; sin id, se crea uno nuevo. */
    const { id: pedidoId } = useParams();
    const editando = Boolean(pedidoId);

    const [clientes, setClientes] = useState([]);
    const [almacenes, setAlmacenes] = useState([]);
    const [productos, setProductos] = useState([]);
    const [existencias, setExistencias] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [form, setForm] = useState({
        cliente_id: '',
        almacen_id: '',
        fecha_pedido: hoy(),
        fecha_entrega: '',
        observaciones: '',
    });

    const [items, setItems] = useState([]);
    /** Lo que este mismo pedido ya tiene reservado: al editarlo se libera y se vuelve a reservar. */
    const [reservaPropia, setReservaPropia] = useState({ almacenId: null, porProducto: {} });

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [cliRes, almRes, prodRes, existRes] = await Promise.all([
                api.get('/clientes'),
                api.get('/almacenes'),
                api.get('/productos', { params: { per_page: 500 } }),
                api.get('/existencias'),
            ]);
            setClientes(asList(cliRes));
            const listaAlmacenes = asList(almRes);
            setAlmacenes(listaAlmacenes);
            setProductos(asList(prodRes));
            setExistencias(asList(existRes));

            if (listaAlmacenes.length === 1) {
                setForm((prev) => ({ ...prev, almacen_id: String(listaAlmacenes[0].id) }));
            }

            if (pedidoId) {
                const res = await api.get(`/pedidos/${pedidoId}`);
                const pedido = res.data?.data ?? res.data;

                if (pedido.estado !== 'pendiente') {
                    toast.error('Solo se pueden editar pedidos pendientes.');
                    navigate('/pedidos');
                    return;
                }

                setForm({
                    cliente_id: pedido.cliente_id ? String(pedido.cliente_id) : '',
                    almacen_id: String(pedido.almacen_id),
                    fecha_pedido: String(pedido.fecha_pedido ?? '').slice(0, 10) || hoy(),
                    fecha_entrega: String(pedido.fecha_entrega ?? '').slice(0, 10),
                    observaciones: pedido.observaciones ?? '',
                });

                const detalles = pedido.detalles ?? [];
                setItems(
                    detalles.map((d) => ({
                        producto_id: String(d.presentacion?.producto?.id ?? ''),
                        producto_presentacion_id: String(d.producto_presentacion_id),
                        cantidad: String(Number(d.cantidad) || 0),
                        precio_unitario: String(Number(d.precio_unitario) || 0),
                    })),
                );

                const porProducto = {};
                detalles.forEach((d) => {
                    const productoId = String(d.presentacion?.producto?.id ?? '');
                    const factor = Number(d.presentacion?.factor_conversion) || 1;
                    porProducto[productoId] = (porProducto[productoId] ?? 0) + (Number(d.cantidad) || 0) * factor;
                });
                setReservaPropia({ almacenId: String(pedido.almacen_id), porProducto });
            }
        } catch {
            toast.error('No se pudieron cargar los datos.');
        } finally {
            setLoading(false);
        }
    }, [toast, pedidoId, navigate]);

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

    /** Disponible (físico − reservado, en unidad base) por producto, en el almacén elegido. */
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

    /** Solo se puede apartar lo que está disponible. */
    const productosDisponibles = useMemo(
        () => productos.filter((p) => (stockDelAlmacen[String(p.id)] ?? 0) > 0),
        [productos, stockDelAlmacen],
    );

    const unidadesDe = useCallback(
        (productoId) => {
            const p = productoDe(productoId);
            if (!p) return [];

            const stockBase = stockDelAlmacen[String(p.id)] ?? 0;

            return (p.presentaciones ?? [])
                .filter((pres) => pres.activo !== false)
                .map((pres) => {
                    const factor = Number(pres.factor_conversion) || 1;
                    return {
                        value: String(pres.id),
                        label: pres.nombre,
                        factor,
                        disponible: Math.floor((stockBase / factor) * 100) / 100,
                    };
                });
        },
        [productoDe, stockDelAlmacen],
    );

    const disponibleDe = (productoId, presentacionId) =>
        unidadesDe(productoId).find((u) => String(u.value) === String(presentacionId)) ?? null;

    /**
     * Total pedido de un producto en unidad base. Dos líneas del mismo producto en
     * distinta unidad (caja y unidad) comparten el mismo stock, así que se suman.
     */
    const pedidoBaseDe = useCallback(
        (productoId) =>
            items
                .filter((it) => String(it.producto_id) === String(productoId))
                .reduce(
                    (acc, it) =>
                        acc +
                        (Number(it.cantidad) || 0) *
                            (Number(presentacionDe(it.producto_id, it.producto_presentacion_id)?.factor_conversion) || 1),
                    0,
                ),
        [items, presentacionDe],
    );

    const setField = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));
    const agregarLineas = (elegidas) => setItems((prev) => sumarLineas(prev, elegidas, PRECIO_VENTA));

    const setItem = (i, patch) =>
        setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));

    const cambiarUnidadItem = (i, presentacionId) =>
        setItem(i, {
            producto_presentacion_id: presentacionId,
            precio_unitario: String(
                Number(presentacionDe(items[i].producto_id, presentacionId)?.precio_venta) || 0,
            ),
        });

    const quitarItem = (i) => setItems((prev) => prev.filter((_, idx) => idx !== i));

    const total = items.reduce(
        (acc, it) => acc + (Number(it.cantidad) || 0) * (Number(it.precio_unitario) || 0),
        0,
    );

    /** Línea que pide más de lo disponible (sumando las demás líneas del mismo producto). */
    const excedeDisponible = (it) => {
        const stockBase = stockDelAlmacen[String(it.producto_id)] ?? 0;
        return pedidoBaseDe(it.producto_id) > stockBase + 1e-9;
    };

    const guardar = async () => {
        if (items.length === 0) return toast.error('Agrega al menos un producto.');
        if (!form.almacen_id) return toast.error('Selecciona el almacén.');
        if (form.fecha_entrega && form.fecha_entrega < form.fecha_pedido) {
            return toast.error('La fecha de entrega no puede ser anterior a la del pedido.');
        }

        const sinStock = items.find(excedeDisponible);
        if (sinStock) {
            const nombre = productoDe(sinStock.producto_id)?.nombre ?? 'El producto';
            const u = disponibleDe(sinStock.producto_id, sinStock.producto_presentacion_id);
            return toast.error(`"${nombre}" solo tiene ${num(u?.disponible)} disponibles para reservar.`);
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

        try {
            const cuerpo = {
                cliente_id: form.cliente_id || null,
                almacen_id: form.almacen_id,
                vendedor_id: user?.id,
                fecha_pedido: form.fecha_pedido,
                fecha_entrega: form.fecha_entrega || null,
                moneda: 'PEN',
                subtotal: total,
                descuento_total: 0,
                total,
                observaciones: form.observaciones,
                serie: 'PE01',
                detalles,
            };

            if (editando) {
                await api.put(`/pedidos/${pedidoId}`, cuerpo);
            } else {
                await api.post('/pedidos', cuerpo);
            }

            toast.success(
                editando
                    ? 'Pedido actualizado. Reserva recalculada.'
                    : 'Pedido registrado. El stock quedó reservado.',
            );
            navigate('/pedidos');
        } catch (err) {
            const msg = err.response?.data?.message;
            const firstErr = err.response?.data?.errors
                ? Object.values(err.response.data.errors)[0]?.[0]
                : null;
            toast.error(firstErr ?? msg ?? 'No se pudo registrar el pedido.');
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
                titulo={editando ? 'Editar pedido' : 'Nuevo pedido'}
                cantidad={items.length}
                onVolver={() => navigate('/pedidos')}
                onGuardar={guardar}
                guardando={saving}
                textoGuardar={editando ? 'Guardar cambios' : 'Registrar pedido'}
                productos={
                    <>
                        {!form.almacen_id ? (
                            <Alert variant="info">Elige un almacén para ver los productos disponibles.</Alert>
                        ) : (
                            <AgregarProductoPanel
                                key={form.almacen_id}
                                productos={productosDisponibles}
                                stock={stockDelAlmacen}
                                stockLabel="Disponible"
                                precio={PRECIO_VENTA}
                                lineas={items}
                                vacio="Sin productos disponibles en este almacén"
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
                            errorDe={(it) => (excedeDisponible(it) ? 'Sin stock' : undefined)}
                            onQuitar={quitarItem}
                        />
                    </>
                }
            >
                <Seccion title="Pedido">
                    <div className="flex flex-col gap-3">
                        <SearchSelect
                            label="Cliente (opcional)"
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
                                label="Fecha del pedido"
                                type="date"
                                value={form.fecha_pedido}
                                onChange={(e) => setField('fecha_pedido', e.target.value)}
                            />
                            <Input
                                label="Entrega (opcional)"
                                type="date"
                                value={form.fecha_entrega}
                                min={form.fecha_pedido}
                                onChange={(e) => setField('fecha_entrega', e.target.value)}
                            />
                        </div>
                        <Observaciones
                            value={form.observaciones}
                            onChange={(v) => setField('observaciones', v)}
                            placeholder="Dirección de entrega, indicaciones…"
                        />
                    </div>
                </Seccion>

                <Seccion title="Resumen">
                    <Total label="Total del pedido" valor={total} />
                </Seccion>
            </FormularioDocumento>
        </Layout>
    );
}
