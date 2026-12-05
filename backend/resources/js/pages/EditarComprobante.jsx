import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import api, { asList } from '../lib/api';
import { useToast } from '../lib/toast';
import Layout from '../components/Layout';
import PageHeader from '../components/PageHeader';
import VistaPreviaPdf from '../components/VistaPreviaPdf';
import { Alert, Badge, Button, Input, SearchSelect, Seccion, Select, Spinner } from '../components/ui';
import { ESTADOS_SUNAT } from '../lib/comprobantes';

const money = (n) => new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(Number(n) || 0);
const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;

const TIPOS_DOC = [
    { value: 'sin', label: 'Sin documento' },
    { value: '1', label: 'DNI' },
    { value: '6', label: 'RUC' },
    { value: '4', label: 'Carné de extranjería' },
    { value: '7', label: 'Pasaporte' },
];
const DOC_DE_CLIENTE = { DNI: '1', RUC: '6', CE: '4', PASAPORTE: '7' };
const AFECTACIONES = [
    { value: 'gravado', label: 'Gravado' },
    { value: 'exonerado', label: 'Exonerado' },
    { value: 'inafecto', label: 'Inafecto' },
];

let siguiente = 0;
const nuevaClave = () => `nueva-${(siguiente += 1)}`;

/** Lo que vale cada línea, igual que lo calcula el servidor (los precios ya traen el IGV). */
function totalesDe(items) {
    return items.reduce(
        (acc, it) => {
            const total = redondear((Number(it.cantidad) || 0) * (Number(it.precio_unitario) || 0));
            const valor = it.afectacion === 'gravado' ? redondear(total / 1.18) : total;
            acc[it.afectacion] += valor;
            acc.igv += total - valor;
            acc.total += total;
            return acc;
        },
        { gravado: 0, exonerado: 0, inafecto: 0, igv: 0, total: 0 },
    );
}

/** Boleta o factura aún no enviada, editable entera, con su PDF al lado. */
export default function EditarComprobante() {
    const { id } = useParams();
    const navigate = useNavigate();
    const toast = useToast();

    const [comprobante, setComprobante] = useState(null);
    const [form, setForm] = useState(null);
    const [clientes, setClientes] = useState([]);
    const [productos, setProductos] = useState([]);
    const [unidades, setUnidades] = useState([]);
    const [agregar, setAgregar] = useState('');
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        let vigente = true;
        Promise.all([
            api.get(`/comprobantes/${id}`),
            api.get('/comprobantes/catalogos'),
            api.get('/clientes'),
            api.get('/productos', { params: { per_page: 500 } }),
        ])
            .then(([com, cat, cli, pro]) => {
                if (!vigente) return;
                const c = com.data;
                setComprobante(c);
                setUnidades(cat.data.unidades ?? []);
                setClientes(asList(cli));
                setProductos(asList(pro));
                setForm({
                    cliente_id: '',
                    cliente_tipo_doc: c.cliente_num_doc === '00000000' ? 'sin' : c.cliente_tipo_doc,
                    cliente_num_doc: c.cliente_num_doc === '00000000' ? '' : c.cliente_num_doc,
                    cliente_nombre: c.cliente_nombre ?? '',
                    cliente_direccion: c.cliente_direccion ?? '',
                    fecha_emision: String(c.fecha_emision).slice(0, 10),
                    fecha_vencimiento: c.fecha_vencimiento ? String(c.fecha_vencimiento).slice(0, 10) : '',
                    observaciones: c.observaciones ?? '',
                    items: c.detalles.map((d) => ({
                        clave: String(d.id),
                        producto_presentacion_id: d.producto_presentacion_id,
                        descripcion: d.descripcion,
                        unidad: d.unidad,
                        cantidad: String(Number(d.cantidad)),
                        precio_unitario: String(+Number(d.precio_unitario).toFixed(4)),
                        afectacion: d.afectacion,
                    })),
                });
            })
            .catch(() => vigente && setError('No se pudo cargar el comprobante.'));
        return () => {
            vigente = false;
        };
    }, [id]);

    const cambiar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));
    const cambiarItem = (clave, cambio) =>
        setForm((f) => ({ ...f, items: f.items.map((it) => (it.clave === clave ? { ...it, ...cambio } : it)) }));
    const quitarItem = (clave) => setForm((f) => ({ ...f, items: f.items.filter((it) => it.clave !== clave) }));

    const elegirCliente = (valor) => {
        const cliente = clientes.find((c) => String(c.id) === String(valor));
        if (!cliente) return;
        const tipo = DOC_DE_CLIENTE[String(cliente.tipo_documento ?? '').toUpperCase()];
        setForm((f) => ({
            ...f,
            cliente_id: String(cliente.id),
            cliente_tipo_doc: tipo && cliente.numero_documento ? tipo : 'sin',
            cliente_num_doc: cliente.numero_documento ?? '',
            cliente_nombre: cliente.nombre ?? '',
            cliente_direccion: cliente.direccion ?? '',
        }));
    };

    const presentaciones = useMemo(
        () =>
            productos.flatMap((p) =>
                (p.presentaciones ?? [])
                    .filter((pr) => pr.activo !== false)
                    .map((pr) => ({ producto: p, presentacion: pr })),
            ),
        [productos],
    );

    const agregarProducto = () => {
        const elegido = presentaciones.find((x) => String(x.presentacion.id) === String(agregar));
        if (!elegido) return;
        const { producto, presentacion } = elegido;
        const base = Math.abs(Number(presentacion.factor_conversion) - 1) < 0.0001;
        setForm((f) => ({
            ...f,
            items: [
                ...f.items,
                {
                    clave: nuevaClave(),
                    producto_presentacion_id: presentacion.id,
                    descripcion: base ? producto.nombre : `${producto.nombre} - ${presentacion.nombre}`,
                    unidad: 'NIU',
                    cantidad: '1',
                    precio_unitario: String(Number(presentacion.precio_venta) || 0),
                    afectacion: producto.afectacion_igv || 'gravado',
                },
            ],
        }));
        setAgregar('');
    };

    // Lo que se manda al servidor, tanto para la vista previa como para guardar.
    const cuerpo = useMemo(
        () =>
            form && {
                ...form,
                cliente_id: form.cliente_id || null,
                fecha_vencimiento: form.fecha_vencimiento || null,
                items: form.items.map(({ clave: _clave, ...it }) => ({
                    ...it,
                    cantidad: Number(it.cantidad) || 0,
                    precio_unitario: Number(it.precio_unitario) || 0,
                })),
            },
        [form],
    );

    const pedirVistaPrevia = useCallback(
        async (formato) => {
            const respuesta = await api.post(`/comprobantes/${id}/vista-previa`, cuerpo, {
                params: { formato },
                responseType: 'blob',
            });
            const aviso = respuesta.headers['x-aviso'];
            return { blob: respuesta.data, aviso: aviso ? decodeURIComponent(aviso) : null };
        },
        [id, cuerpo],
    );

    const guardar = async () => {
        setGuardando(true);
        try {
            const { data } = await api.put(`/comprobantes/${id}`, cuerpo);
            toast.success(`${data.tipo_nombre} ${data.documento} guardada y XML generado de nuevo.`);
            navigate('/comprobantes');
        } catch (err) {
            const errores = err.response?.data?.errors;
            toast.error((errores && Object.values(errores)[0]?.[0]) ?? err.response?.data?.message ?? 'No se pudo guardar.');
        } finally {
            setGuardando(false);
        }
    };

    if (error) {
        return (
            <Layout>
                <Alert variant="error">{error}</Alert>
            </Layout>
        );
    }

    if (!form) {
        return (
            <Layout>
                <div className="flex justify-center py-24">
                    <Spinner size="lg" className="text-primary-600" />
                </div>
            </Layout>
        );
    }

    const t = totalesDe(form.items);
    const estado = ESTADOS_SUNAT[comprobante.estado];
    const credito = comprobante.tipo === '01' && comprobante.forma_pago === 'credito';
    const opcionesUnidad = unidades.map((u) => ({ value: u.codigo, label: `${u.codigo} · ${u.nombre}` }));

    return (
        <Layout>
            <PageHeader
                title={`Editar ${comprobante.tipo_nombre.toLowerCase()} ${comprobante.documento}`}
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="secondary" onClick={() => navigate('/comprobantes')}>
                            <ArrowLeft aria-hidden="true" className="h-4 w-4" /> Volver
                        </Button>
                        <Button loading={guardando} disabled={!comprobante.editable || form.items.length === 0} onClick={guardar}>
                            <Save aria-hidden="true" className="h-4 w-4" /> Guardar y generar XML
                        </Button>
                    </div>
                }
            />

            {!comprobante.editable && (
                <Alert variant="warning" className="mb-4">
                    Este comprobante ya salió a SUNAT: solo se puede ver. Para corregirlo emite una nota de crédito o débito.
                </Alert>
            )}

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                <fieldset disabled={!comprobante.editable} className="min-w-0 space-y-4">
                    <Seccion
                        title="Cliente"
                        extra={estado && <Badge variant={estado.variant}>{estado.label}</Badge>}
                    >
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="sm:col-span-2">
                                <SearchSelect
                                    label="Tomar de un cliente registrado (opcional)"
                                    value={form.cliente_id}
                                    onChange={elegirCliente}
                                    options={clientes.map((c) => ({
                                        value: String(c.id),
                                        label: c.nombre,
                                        detalle: c.numero_documento ?? '',
                                        keywords: c.numero_documento ?? '',
                                    }))}
                                    placeholder="Buscar por nombre o documento"
                                    emptyText="Sin coincidencias"
                                />
                            </div>
                            <Select
                                label="Tipo de documento"
                                value={form.cliente_tipo_doc}
                                onChange={(e) => cambiar('cliente_tipo_doc', e.target.value)}
                                options={TIPOS_DOC}
                            />
                            <Input
                                label="Número de documento"
                                value={form.cliente_num_doc}
                                disabled={form.cliente_tipo_doc === 'sin'}
                                maxLength={15}
                                onChange={(e) => cambiar('cliente_num_doc', e.target.value.trim())}
                            />
                            <Input
                                label={comprobante.tipo === '01' ? 'Razón social' : 'Nombre'}
                                value={form.cliente_nombre}
                                maxLength={255}
                                onChange={(e) => cambiar('cliente_nombre', e.target.value)}
                            />
                            <Input
                                label="Dirección"
                                value={form.cliente_direccion}
                                maxLength={255}
                                onChange={(e) => cambiar('cliente_direccion', e.target.value)}
                            />
                        </div>
                    </Seccion>

                    <Seccion title="Documento">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <Input
                                label="Fecha de emisión"
                                type="date"
                                value={form.fecha_emision}
                                onChange={(e) => cambiar('fecha_emision', e.target.value)}
                            />
                            {credito && (
                                <Input
                                    label="Vence el"
                                    type="date"
                                    value={form.fecha_vencimiento}
                                    onChange={(e) => cambiar('fecha_vencimiento', e.target.value)}
                                />
                            )}
                            <div className="sm:col-span-2">
                                <label className="mb-1 block text-sm font-medium text-warm-900" htmlFor="observaciones">
                                    Observaciones
                                </label>
                                <textarea
                                    id="observaciones"
                                    rows={2}
                                    maxLength={500}
                                    value={form.observaciones}
                                    onChange={(e) => cambiar('observaciones', e.target.value)}
                                    className="w-full rounded-xl border border-edge bg-field px-3 py-2 text-sm text-warm-900 outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary-600/20"
                                />
                            </div>
                        </div>
                    </Seccion>

                    <Seccion title="Detalle" extra={<span className="text-xs font-semibold text-warm-500">{form.items.length} ítems</span>}>
                        <div className="space-y-3">
                            {form.items.map((it, i) => (
                                <div key={it.clave} className="rounded-xl border border-edge bg-slate-50/60 p-3">
                                    <div className="flex items-end gap-2">
                                        <span className="mb-2.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary-600/10 text-[11px] font-bold text-primary-700">
                                            {i + 1}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <Input
                                                label="Descripción"
                                                value={it.descripcion}
                                                maxLength={500}
                                                onChange={(e) => cambiarItem(it.clave, { descripcion: e.target.value })}
                                            />
                                        </div>
                                        <Button
                                            variant="ghost"
                                            aria-label={`Quitar ${it.descripcion}`}
                                            disabled={form.items.length === 1}
                                            onClick={() => quitarItem(it.clave)}
                                        >
                                            <Trash2 className="h-4 w-4 text-rose-600" />
                                        </Button>
                                    </div>
                                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1.1fr)_auto] sm:items-end">
                                        <Select
                                            label="Unidad"
                                            value={it.unidad}
                                            onChange={(e) => cambiarItem(it.clave, { unidad: e.target.value })}
                                            options={opcionesUnidad}
                                        />
                                        <Input
                                            label="Cantidad"
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            value={it.cantidad}
                                            onChange={(e) => cambiarItem(it.clave, { cantidad: e.target.value })}
                                        />
                                        <Input
                                            label="P. unit. (con IGV)"
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            value={it.precio_unitario}
                                            onChange={(e) => cambiarItem(it.clave, { precio_unitario: e.target.value })}
                                        />
                                        <Select
                                            label="Impuesto"
                                            value={it.afectacion}
                                            onChange={(e) => cambiarItem(it.clave, { afectacion: e.target.value })}
                                            options={AFECTACIONES}
                                        />
                                        <p className="col-span-2 pb-2 text-right text-sm font-bold tabular-nums text-warm-900 sm:col-span-1">
                                            {money((Number(it.cantidad) || 0) * (Number(it.precio_unitario) || 0))}
                                        </p>
                                    </div>
                                </div>
                            ))}

                            <div className="flex items-end gap-2">
                                <div className="min-w-0 flex-1">
                                    <SearchSelect
                                        label="Agregar producto"
                                        value={agregar}
                                        onChange={setAgregar}
                                        options={presentaciones.map(({ producto, presentacion }) => ({
                                            value: String(presentacion.id),
                                            label: `${producto.nombre} · ${presentacion.nombre}`,
                                            detalle: money(presentacion.precio_venta),
                                            keywords: producto.codigo ?? '',
                                        }))}
                                        placeholder="Buscar producto"
                                        emptyText="Sin coincidencias"
                                    />
                                </div>
                                <Button variant="secondary" disabled={!agregar} onClick={agregarProducto}>
                                    <Plus aria-hidden="true" className="h-4 w-4" /> Agregar
                                </Button>
                            </div>
                        </div>
                    </Seccion>

                    <Seccion title="Totales">
                        <dl className="space-y-1.5 text-sm">
                            {[
                                ['Op. gravadas', t.gravado],
                                ['Op. exoneradas', t.exonerado],
                                ['Op. inafectas', t.inafecto],
                                ['IGV 18%', t.igv],
                            ]
                                .filter(([nombre, valor]) => nombre === 'IGV 18%' || valor > 0)
                                .map(([nombre, valor]) => (
                                    <div key={nombre} className="flex justify-between text-warm-500">
                                        <dt>{nombre}</dt>
                                        <dd className="tabular-nums">{money(valor)}</dd>
                                    </div>
                                ))}
                            <div className="flex justify-between border-t border-edge pt-2 text-base font-extrabold text-warm-900">
                                <dt>Total</dt>
                                <dd className="tabular-nums">{money(t.total)}</dd>
                            </div>
                        </dl>
                        <p className="mt-3 text-xs text-warm-500">
                            Si cambias productos, cantidades, importes o la fecha, la venta {comprobante.nota_venta ? `${comprobante.nota_venta.serie}-${comprobante.nota_venta.numero}` : ''} se corrige igual: stock, caja y deuda.
                        </p>
                    </Seccion>
                </fieldset>

                <VistaPreviaPdf
                    clave={JSON.stringify(cuerpo)}
                    pedir={pedirVistaPrevia}
                    className="xl:sticky xl:top-4 xl:h-[calc(100vh-9rem)]"
                />
            </div>
        </Layout>
    );
}
