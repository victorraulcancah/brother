import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api, { asList } from '../lib/api';
import { useToast } from '../lib/toast';
import Layout from '../components/Layout';
import AgregarProductoPanel from '../components/productos/AgregarProductoPanel';
import FormularioDocumento, { Observaciones, Total } from '../components/productos/FormularioDocumento';
import TablaLineas from '../components/productos/TablaLineas';
import { PRECIO_ORDEN, sumarLineas } from '../components/productos/lineas';
import { Input, SearchSelect, Seccion, Spinner } from '../components/ui';

const hoy = () => new Date().toISOString().slice(0, 10);


export default function CrearOrdenCompra() {
    const toast = useToast();
    const navigate = useNavigate();
    /** Con :id la pantalla trabaja en modo edición sobre una orden existente. */
    const { id } = useParams();
    const editando = Boolean(id);

    const [codigo, setCodigo] = useState('');

    const [proveedores, setProveedores] = useState([]);
    const [productos, setProductos] = useState([]);
    const [stockPorProducto, setStockPorProducto] = useState({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [formErrors, setFormErrors] = useState({});

    const [form, setForm] = useState({
        proveedor_id: '',
        fecha_emision: hoy(),
        fecha_entrega_estimada: '',
        observaciones: '',
    });

    /** Productos ya agregados a la orden. */
    const [items, setItems] = useState([]);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [provRes, prodRes, existRes] = await Promise.all([
                api.get('/proveedores'),
                api.get('/productos', { params: { per_page: 500 } }),
                api.get('/existencias'),
            ]);
            setProveedores(asList(provRes));
            setProductos(asList(prodRes));

            // El stock vive por almacén: lo acumulamos por producto (en unidad base).
            setStockPorProducto(
                asList(existRes).reduce((acc, fila) => {
                    const pid = String(fila.producto_id);
                    acc[pid] = (acc[pid] ?? 0) + (Number(fila.stock_actual) || 0);
                    return acc;
                }, {}),
            );

            if (!id) return;

            // Modo edición: la orden se vuelca al formulario y a la tabla.
            const { data: orden } = await api.get(`/ordenes-compra/${id}`);
            setCodigo(orden.codigo ?? '');
            setForm({
                proveedor_id: orden.proveedor_id ? String(orden.proveedor_id) : '',
                fecha_emision: (orden.fecha_emision ?? '').slice(0, 10),
                fecha_entrega_estimada: (orden.fecha_entrega_estimada ?? '').slice(0, 10),
                observaciones: orden.observaciones ?? '',
            });
            setItems(
                (orden.detalles ?? []).map((d) => ({
                    producto_id: String(d.presentacion?.producto_id ?? d.presentacion?.producto?.id ?? ''),
                    producto_presentacion_id: String(d.producto_presentacion_id),
                    cantidad: String(d.cantidad),
                    precio_unitario: String(d.precio_unitario),
                })),
            );
        } catch {
            toast.error('No se pudieron cargar los datos de la orden.');
        } finally {
            setLoading(false);
        }
    }, [toast, id]);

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

    const setField = (name, value) => {
        setForm((prev) => ({ ...prev, [name]: value }));
        if (formErrors[name]) setFormErrors((prev) => ({ ...prev, [name]: undefined }));
    };

    const agregarLineas = (elegidas) => setItems((prev) => sumarLineas(prev, elegidas, PRECIO_ORDEN));

    const setItem = (i, patch) =>
        setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));

    /** Cambiar la unidad de una fila trae el precio de compra de esa presentación. */
    const cambiarUnidadItem = (i, presentacionId) =>
        setItem(i, {
            producto_presentacion_id: presentacionId,
            precio_unitario: String(
                Number(presentacionDe(items[i].producto_id, presentacionId)?.precio_compra) || 0,
            ),
        });

    const quitarItem = (i) => setItems((prev) => prev.filter((_, idx) => idx !== i));

    const total = items.reduce(
        (acc, it) => acc + (Number(it.cantidad) || 0) * (Number(it.precio_unitario) || 0),
        0,
    );

    const guardar = async () => {
        if (items.length === 0) {
            toast.error('Agrega al menos un producto.');
            return;
        }

        setSaving(true);
        setFormErrors({});

        // El código es correlativo interno: lo asigna el backend.
        const payload = {
            proveedor_id: form.proveedor_id,
            fecha_emision: form.fecha_emision,
            fecha_entrega_estimada: form.fecha_entrega_estimada || null,
            moneda: 'PEN',
            observaciones: form.observaciones,
            detalles: items.map((it) => ({
                producto_presentacion_id: it.producto_presentacion_id,
                cantidad: it.cantidad,
                precio_unitario: it.precio_unitario || 0,
            })),
        };

        try {
            if (editando) await api.put(`/ordenes-compra/${id}`, payload);
            else await api.post('/ordenes-compra', payload);

            toast.success(editando ? 'Orden actualizada correctamente.' : 'Orden de compra creada correctamente.');
            navigate('/ordenes-compra');
        } catch (err) {
            const errores = err.response?.data?.errors;
            if (err.response?.status === 422 && errores) {
                setFormErrors(
                    Object.fromEntries(Object.entries(errores).map(([k, v]) => [k, v[0]])),
                );
                toast.error('Revisa los datos del formulario.');
            } else {
                // El backend bloquea editar una orden ya transformada en compra.
                toast.error(err.response?.data?.message ?? 'No se pudo guardar la orden.');
            }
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
                titulo={editando ? `Editar orden ${codigo}` : 'Nueva orden de compra'}
                cantidad={items.length}
                onVolver={() => navigate('/ordenes-compra')}
                onGuardar={guardar}
                guardando={saving}
                textoGuardar={editando ? 'Guardar cambios' : 'Crear orden'}
                productos={
                    <>
                        <AgregarProductoPanel
                            productos={productos}
                            stock={stockPorProducto}
                            precio={PRECIO_ORDEN}
                            lineas={items}
                            onAgregar={agregarLineas}
                        />
                        <TablaLineas
                            items={items}
                            productoDe={productoDe}
                            onUnidad={cambiarUnidadItem}
                            onCantidad={(i, cantidad) => setItem(i, { cantidad })}
                            precio={PRECIO_ORDEN}
                            onPrecio={(i, precio_unitario) => setItem(i, { precio_unitario })}
                            onQuitar={quitarItem}
                        />
                    </>
                }
            >
                <Seccion title="Orden">
                    <div className="flex flex-col gap-3">
                        {/* Al crear no hay código: el correlativo lo asigna el backend. */}
                        {editando && <Input label="Código" value={codigo} disabled />}
                        <SearchSelect
                            label="Proveedor"
                            value={form.proveedor_id}
                            onChange={(v) => setField('proveedor_id', v)}
                            options={proveedores.map((p) => ({ value: String(p.id), label: p.nombre }))}
                            placeholder="Buscar proveedor…"
                            emptyText="Sin coincidencias"
                            error={formErrors.proveedor_id}
                        />
                        <div className="grid grid-cols-2 gap-3">
                            <Input
                                label="Fecha emisión"
                                type="date"
                                value={form.fecha_emision}
                                onChange={(e) => setField('fecha_emision', e.target.value)}
                                error={formErrors.fecha_emision}
                            />
                            <Input
                                label="Entrega estimada"
                                type="date"
                                value={form.fecha_entrega_estimada}
                                onChange={(e) => setField('fecha_entrega_estimada', e.target.value)}
                            />
                        </div>
                        <Observaciones
                            value={form.observaciones}
                            onChange={(v) => setField('observaciones', v)}
                            placeholder="Notas para el proveedor o internas…"
                        />
                    </div>
                </Seccion>

                <Seccion title="Resumen">
                    <Total label="Total de la orden" valor={total} />
                </Seccion>
            </FormularioDocumento>
        </Layout>
    );
}
