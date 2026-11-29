import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api, { asList } from '../lib/api';
import { useToast } from '../lib/toast';
import Layout from '../components/Layout';
import AgregarProductoPanel from '../components/productos/AgregarProductoPanel';
import CajaPagos from '../components/productos/CajaPagos';
import FormularioDocumento, { Observaciones, Total } from '../components/productos/FormularioDocumento';
import TablaLineas from '../components/productos/TablaLineas';
import { COSTO_COMPRA, money, sumarLineas } from '../components/productos/lineas';
import { Alert, Input, SearchSelect, Seccion, Select, Spinner } from '../components/ui';

const hoy = () => new Date().toISOString().slice(0, 10);

const emptyPago = () => ({ tipo: 'efectivo', cuentaId: '', billeteraId: '', monto: '' });

export default function CrearCompra() {
    const toast = useToast();
    const navigate = useNavigate();
    /** ?orden=12 → la compra nace de esa orden de compra y queda ligada a ella. */
    const [searchParams] = useSearchParams();
    const ordenCompraId = searchParams.get('orden');
    const [ordenCodigo, setOrdenCodigo] = useState('');
    /** Con :id la pantalla trabaja en modo edición sobre una compra existente. */
    const { id } = useParams();
    const editando = Boolean(id);
    const [numeroCompra, setNumeroCompra] = useState('');

    const [proveedores, setProveedores] = useState([]);
    const [productos, setProductos] = useState([]);
    const [stockPorProducto, setStockPorProducto] = useState({});
    const [cuentas, setCuentas] = useState([]);
    const [billeteras, setBilleteras] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [formErrors, setFormErrors] = useState({});

    const [form, setForm] = useState({
        proveedor_id: '',
        tipo_documento: 'factura',
        serie: '',
        numero: '',
        fecha: hoy(),
        forma_pago: 'contado',
        dias_credito: 0,
        fecha_vencimiento: hoy(),
        flete: '0',
        observaciones: '',
    });

    /** Productos ya agregados a la compra. */
    const [items, setItems] = useState([]);

    const [pagos, setPagos] = useState([emptyPago()]);
    /** Off = un solo método de pago (el caso normal). On = varios métodos. */
    const [mixto, setMixto] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [provRes, prodRes, existRes, cuentasRes, billeterasRes] = await Promise.all([
                api.get('/proveedores'),
                api.get('/productos', { params: { per_page: 500 } }),
                api.get('/existencias'),
                api.get('/cuentas-bancarias'),
                api.get('/billeteras-digitales'),
            ]);
            setProveedores(asList(provRes));
            setProductos(asList(prodRes));
            setCuentas(asList(cuentasRes));
            setBilleteras(asList(billeterasRes));

            // El stock vive por almacén: lo acumulamos por producto (en unidad base).
            setStockPorProducto(
                asList(existRes).reduce((acc, fila) => {
                    const pid = String(fila.producto_id);
                    acc[pid] = (acc[pid] ?? 0) + (Number(fila.stock_actual) || 0);
                    return acc;
                }, {}),
            );

            if (id) {
                // Modo edición: la compra se vuelca al formulario, la tabla y los pagos.
                const { data: compra } = await api.get(`/compras/${id}`);
                setNumeroCompra(compra.numero_compra ?? '');
                setForm({
                    proveedor_id: compra.proveedor_id ? String(compra.proveedor_id) : '',
                    tipo_documento: compra.tipo_documento ?? 'factura',
                    serie: compra.serie ?? '',
                    numero: compra.numero ?? '',
                    fecha: (compra.fecha ?? '').slice(0, 10),
                    forma_pago: compra.forma_pago ?? 'contado',
                    dias_credito: compra.dias_credito ?? 0,
                    fecha_vencimiento: (compra.fecha_vencimiento ?? hoy()).slice(0, 10),
                    flete: String(compra.flete ?? '0'),
                    observaciones: compra.observaciones ?? '',
                });
                setItems(
                    (compra.detalles ?? []).map((d) => ({
                        producto_id: String(d.presentacion?.producto_id ?? d.presentacion?.producto?.id ?? ''),
                        producto_presentacion_id: String(d.producto_presentacion_id),
                        cantidad: String(d.cantidad),
                        costo_unitario: String(d.costo_unitario),
                    })),
                );

                const pagosCompra = (compra.pagos ?? []).map((p) => ({
                    tipo: p.metodo,
                    cuentaId: p.cuenta_bancaria_id ? String(p.cuenta_bancaria_id) : '',
                    billeteraId: p.billetera_id ? String(p.billetera_id) : '',
                    monto: String(p.monto),
                }));
                if (pagosCompra.length) {
                    setPagos(pagosCompra);
                    // Con más de un pago la pantalla arranca en modo mixto.
                    setMixto(pagosCompra.length > 1);
                }
                return;
            }

            if (!ordenCompraId) return;

            // Transformar orden → compra: se copian proveedor y líneas.
            const { data: orden } = await api.get(`/ordenes-compra/${ordenCompraId}`);
            setOrdenCodigo(orden.codigo ?? '');
            setForm((prev) => ({
                ...prev,
                proveedor_id: orden.proveedor_id ? String(orden.proveedor_id) : '',
            }));
            setItems(
                (orden.detalles ?? []).map((d) => ({
                    producto_id: String(d.presentacion?.producto_id ?? d.presentacion?.producto?.id ?? ''),
                    producto_presentacion_id: String(d.producto_presentacion_id),
                    cantidad: String(d.cantidad),
                    costo_unitario: String(d.precio_unitario),
                })),
            );
        } catch {
            toast.error('No se pudieron cargar proveedores/productos.');
        } finally {
            setLoading(false);
        }
    }, [toast, ordenCompraId, id]);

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

    const agregarLineas = (elegidas) => setItems((prev) => sumarLineas(prev, elegidas, COSTO_COMPRA));

    const setItem = (i, patch) =>
        setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));

    /** Cambiar la unidad de una fila trae el precio de compra de esa presentación. */
    const cambiarUnidadItem = (i, presentacionId) =>
        setItem(i, {
            producto_presentacion_id: presentacionId,
            costo_unitario: String(
                Number(presentacionDe(items[i].producto_id, presentacionId)?.precio_compra) || 0,
            ),
        });

    const quitarItem = (i) => setItems((prev) => prev.filter((_, idx) => idx !== i));

    const setPago = (i, patch) => setPagos((prev) => prev.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
    const addPago = () => setPagos((prev) => [...prev, emptyPago()]);
    const removePago = (i) => setPagos((prev) => (prev.length === 1 ? prev : prev.filter((_, idx) => idx !== i)));

    const subtotal = items.reduce(
        (acc, it) => acc + (Number(it.cantidad) || 0) * (Number(it.costo_unitario) || 0),
        0,
    );
    const flete = Number(form.flete) || 0;
    const total = subtotal + flete;
    const esContado = form.forma_pago === 'contado';

    /**
     * En modo simple hay un solo pago: al contado cubre el total automáticamente,
     * y a crédito es un adelanto opcional. El modo mixto abre la lista completa.
     */
    const pagosEfectivos = mixto
        ? pagos
        : [{ ...pagos[0], monto: esContado ? String(total) : pagos[0].monto }];

    const pagado = pagosEfectivos.reduce((acc, p) => acc + (Number(p.monto) || 0), 0);
    const saldo = total - pagado;

    const alternarMixto = () => {
        setMixto((prev) => {
            // Al abrir el modo mixto, el primer pago arranca con el total pendiente.
            if (!prev && !Number(pagos[0].monto)) {
                setPagos((ps) => ps.map((p, i) => (i === 0 ? { ...p, monto: String(total) } : p)));
            }
            // Al volver a simple se conserva solo el primer pago.
            if (prev) setPagos((ps) => ps.slice(0, 1));
            return !prev;
        });
    };

    const guardar = async () => {
        if (items.length === 0) {
            toast.error('Agrega al menos un producto.');
            return;
        }

        setSaving(true);
        setFormErrors({});

        const payload = {
            proveedor_id: form.proveedor_id || null,
            ...(ordenCompraId ? { orden_compra_id: ordenCompraId } : {}),
            tipo_documento: form.tipo_documento,
            serie: form.serie,
            numero: form.numero,
            fecha: form.fecha,
            forma_pago: form.forma_pago,
            dias_credito: form.forma_pago === 'credito' ? Number(form.dias_credito) || 0 : 0,
            fecha_vencimiento: form.forma_pago === 'credito' ? form.fecha_vencimiento : null,
            flete,
            observaciones: form.observaciones,
            detalles: items.map((it) => ({
                producto_presentacion_id: it.producto_presentacion_id,
                cantidad: it.cantidad,
                costo_unitario: it.costo_unitario || 0,
            })),
            // Al crédito no se envía ningún pago: la deuda se salda desde
            // Cuentas por Pagar.
            pagos: (esContado ? pagosEfectivos : [])
                .filter((p) => p.tipo && Number(p.monto) > 0)
                .map((p) => ({
                    metodo: p.tipo,
                    cuenta_bancaria_id: p.tipo === 'transferencia' ? p.cuentaId || null : null,
                    billetera_id: p.tipo === 'billetera' ? p.billeteraId || null : null,
                    monto: p.monto,
                })),
        };

        try {
            if (editando) await api.put(`/compras/${id}`, payload);
            else await api.post('/compras', payload);

            toast.success(editando ? 'Compra actualizada correctamente.' : 'Compra registrada correctamente.');
            navigate('/compras');
        } catch (err) {
            const errores = err.response?.data?.errors;
            if (err.response?.status === 422 && errores) {
                setFormErrors(Object.fromEntries(Object.entries(errores).map(([k, v]) => [k, v[0]])));
                toast.error('Revisa los datos del formulario.');
            } else {
                toast.error(err.response?.data?.message ?? 'No se pudo guardar la compra.');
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
                titulo={`${editando ? `Editar compra ${numeroCompra}` : 'Nueva compra'}${
                    ordenCodigo ? ` · Orden ${ordenCodigo}` : ''
                }`}
                cantidad={items.length}
                onVolver={() => navigate('/compras')}
                onGuardar={guardar}
                guardando={saving}
                textoGuardar={editando ? 'Guardar cambios' : 'Registrar compra'}
                productos={
                    <>
                        <AgregarProductoPanel
                            productos={productos}
                            stock={stockPorProducto}
                            precio={COSTO_COMPRA}
                            lineas={items}
                            onAgregar={agregarLineas}
                        />
                        <TablaLineas
                            items={items}
                            productoDe={productoDe}
                            onUnidad={cambiarUnidadItem}
                            onCantidad={(i, cantidad) => setItem(i, { cantidad })}
                            precio={COSTO_COMPRA}
                            onPrecio={(i, costo_unitario) => setItem(i, { costo_unitario })}
                            onQuitar={quitarItem}
                        />
                    </>
                }
            >
                <Seccion title="Compra">
                    <div className="flex flex-col gap-3">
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
                                label="Fecha"
                                type="date"
                                value={form.fecha}
                                onChange={(e) => setField('fecha', e.target.value)}
                                error={formErrors.fecha}
                            />
                            <Select
                                label="Tipo documento"
                                value={form.tipo_documento}
                                onChange={(e) => setField('tipo_documento', e.target.value)}
                                options={[
                                    { value: 'factura', label: 'Factura' },
                                    { value: 'boleta', label: 'Boleta' },
                                ]}
                            />
                            <Input
                                label="Serie"
                                placeholder="F001"
                                value={form.serie}
                                onChange={(e) => setField('serie', e.target.value)}
                                error={formErrors.serie}
                            />
                            <Input
                                label="Número"
                                placeholder="00000000"
                                value={form.numero}
                                onChange={(e) => setField('numero', e.target.value)}
                                error={formErrors.numero}
                            />
                        </div>
                        <Select
                            label="Forma de pago"
                            value={form.forma_pago}
                            onChange={(e) => setField('forma_pago', e.target.value)}
                            options={[
                                { value: 'contado', label: 'Contado' },
                                { value: 'credito', label: 'Crédito' },
                            ]}
                        />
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
                                textos={{ pagado: 'Pagado', falta: 'Saldo por pagar', exceso: 'Exceso' }}
                            />
                        ) : (
                            // Al crédito no se paga al registrar: la compra genera una
                            // cuenta por pagar y ahí se registran los pagos.
                            <>
                                <div className="grid grid-cols-2 gap-3">
                                    <Input
                                        label="N° días"
                                        type="number"
                                        min="0"
                                        value={form.dias_credito}
                                        onChange={(e) => setField('dias_credito', e.target.value)}
                                    />
                                    <Input
                                        label="Vencimiento"
                                        type="date"
                                        value={form.fecha_vencimiento}
                                        onChange={(e) => setField('fecha_vencimiento', e.target.value)}
                                    />
                                </div>
                                <Alert variant="info">
                                    Compra al crédito: queda en Cuentas por Pagar y los pagos se registran desde ahí.
                                </Alert>
                            </>
                        )}
                        <Observaciones
                            value={form.observaciones}
                            onChange={(v) => setField('observaciones', v)}
                            placeholder="Notas internas de esta compra…"
                        />
                    </div>
                </Seccion>

                <Seccion title="Resumen">
                    <div className="mb-3 space-y-2 border-b border-dashed border-edge pb-3 text-sm">
                        <div className="flex justify-between">
                            <span className="text-warm-500">Subtotal</span>
                            <span className="font-medium text-warm-900">{money(subtotal)}</span>
                        </div>
                        <label className="flex items-center justify-between gap-3">
                            <span className="text-warm-500">Flete</span>
                            <input
                                type="number"
                                min="0"
                                step="any"
                                value={form.flete}
                                onChange={(e) => setField('flete', e.target.value)}
                                className="w-28 rounded-md border-0 bg-white px-2 py-1 text-right text-sm ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-inset focus:ring-primary-600"
                            />
                        </label>
                    </div>
                    <Total label="Total de la compra" valor={total} />
                </Seccion>
            </FormularioDocumento>
        </Layout>
    );
}
