import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import api, { asList } from '../lib/api';
import { useToast } from '../lib/toast';
import { MODALIDADES, opcionesUbigeo } from '../lib/guias';
import Layout from '../components/Layout';
import PageHeader from '../components/PageHeader';
import VistaPreviaPdf from '../components/VistaPreviaPdf';
import { Alert, Button, Input, SearchSelect, Seccion, Select, Spinner, cn } from '../components/ui';

const TIPOS_DOC = [
    { value: '6', label: 'RUC' },
    { value: '1', label: 'DNI' },
    { value: '4', label: 'Carné de extranjería' },
    { value: '7', label: 'Pasaporte' },
];
const DOC_DE_CLIENTE = { DNI: '1', RUC: '6', CE: '4', PASAPORTE: '7' };

/** Los campos de la guía, para que siempre vayan todos (vacíos si no hay dato). */
const CAMPOS = [
    'fecha_emision', 'fecha_traslado', 'motivo_codigo', 'motivo_descripcion', 'modalidad', 'peso_bruto', 'numero_bultos',
    'destinatario_tipo_doc', 'destinatario_num_doc', 'destinatario_nombre', 'partida_ubigeo', 'partida_direccion',
    'llegada_ubigeo', 'llegada_direccion', 'transportista_num_doc', 'transportista_nombre', 'transportista_mtc',
    'vehiculo_placa', 'conductor_tipo_doc', 'conductor_num_doc', 'conductor_nombres', 'conductor_apellidos',
    'conductor_licencia', 'observaciones', 'nota_venta_id', 'comprobante_id', 'transferencia_id',
];

let siguiente = 0;
const clave = () => `linea-${(siguiente += 1)}`;

const aFormulario = (datos) => ({
    ...Object.fromEntries(CAMPOS.map((c) => [c, datos[c] ?? ''])),
    fecha_emision: String(datos.fecha_emision ?? '').slice(0, 10),
    fecha_traslado: String(datos.fecha_traslado ?? '').slice(0, 10),
    conductor_tipo_doc: datos.conductor_tipo_doc || '1',
    peso_bruto: datos.peso_bruto === '' || datos.peso_bruto == null ? '' : String(Number(datos.peso_bruto)),
    items: (datos.items ?? datos.detalles ?? []).map((i) => ({
        clave: clave(),
        producto_presentacion_id: i.producto_presentacion_id ?? null,
        codigo: i.codigo ?? '',
        descripcion: i.descripcion ?? '',
        unidad: i.unidad ?? 'NIU',
        cantidad: String(Number(i.cantidad) || ''),
    })),
});

/** Nueva guía de remisión (en blanco, desde una venta o un traslado) o una sin enviar, con su PDF al lado. */
export default function EditarGuia() {
    const { id } = useParams();
    const [busqueda] = useSearchParams();
    const navigate = useNavigate();
    const toast = useToast();

    const [guia, setGuia] = useState(null);
    const [form, setForm] = useState(null);
    const [catalogos, setCatalogos] = useState({ motivos: [], unidades: [] });
    const [ubigeos, setUbigeos] = useState([]);
    const [clientes, setClientes] = useState([]);
    const [productos, setProductos] = useState([]);
    const [agregar, setAgregar] = useState('');
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState(null);

    const venta = busqueda.get('venta');
    const traslado = busqueda.get('traslado');

    useEffect(() => {
        let vigente = true;
        const origen = venta ? { venta } : traslado ? { traslado } : {};
        Promise.all([
            api.get('/guias-remision/borrador', { params: id ? {} : origen }),
            id ? api.get(`/guias-remision/${id}`) : null,
            api.get('/clientes'),
            api.get('/productos', { params: { per_page: 500 } }),
            opcionesUbigeo(),
        ])
            .then(([borrador, existente, cli, pro, ubi]) => {
                if (!vigente) return;
                setCatalogos({ motivos: borrador.data.motivos, unidades: borrador.data.unidades });
                setClientes(asList(cli));
                setProductos(asList(pro));
                setUbigeos(ubi);
                if (existente) {
                    setGuia(existente.data);
                    setForm(aFormulario(existente.data));
                } else {
                    setForm(aFormulario(borrador.data.borrador));
                }
            })
            .catch(() => vigente && setError('No se pudo cargar la guía.'));
        return () => {
            vigente = false;
        };
    }, [id, venta, traslado]);

    const cambiar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));
    const campo = (nombre) => ({ value: form[nombre] ?? '', onChange: (e) => cambiar(nombre, e.target.value) });
    const cambiarItem = (c, cambio) => setForm((f) => ({ ...f, items: f.items.map((i) => (i.clave === c ? { ...i, ...cambio } : i)) }));
    const quitarItem = (c) => setForm((f) => ({ ...f, items: f.items.filter((i) => i.clave !== c) }));

    const elegirCliente = (valor) => {
        const c = clientes.find((x) => String(x.id) === String(valor));
        if (!c) return;
        setForm((f) => ({
            ...f,
            destinatario_tipo_doc: DOC_DE_CLIENTE[String(c.tipo_documento ?? '').toUpperCase()] ?? f.destinatario_tipo_doc,
            destinatario_num_doc: c.numero_documento ?? '',
            destinatario_nombre: c.nombre ?? '',
            llegada_direccion: f.llegada_direccion || c.direccion || '',
        }));
    };

    const presentaciones = useMemo(
        () => productos.flatMap((p) => (p.presentaciones ?? []).filter((pr) => pr.activo !== false).map((pr) => ({ p, pr }))),
        [productos],
    );

    const agregarProducto = () => {
        const x = presentaciones.find(({ pr }) => String(pr.id) === String(agregar));
        if (!x) return;
        const base = Math.abs(Number(x.pr.factor_conversion) - 1) < 0.0001;
        setForm((f) => ({
            ...f,
            items: [
                ...f.items,
                {
                    clave: clave(),
                    producto_presentacion_id: x.pr.id,
                    codigo: x.p.codigo ?? '',
                    descripcion: base ? x.p.nombre : `${x.p.nombre} - ${x.pr.nombre}`,
                    unidad: 'NIU',
                    cantidad: '1',
                },
            ],
        }));
        setAgregar('');
    };

    const lineaLibre = () =>
        setForm((f) => ({
            ...f,
            items: [...f.items, { clave: clave(), producto_presentacion_id: null, codigo: '', descripcion: '', unidad: 'NIU', cantidad: '1' }],
        }));

    const cuerpo = useMemo(
        () =>
            form && {
                ...Object.fromEntries(CAMPOS.map((c) => [c, form[c] === '' ? null : form[c]])),
                peso_bruto: Number(form.peso_bruto) || 0,
                numero_bultos: Number(form.numero_bultos) || null,
                items: form.items.map(({ clave: _c, ...i }) => ({ ...i, cantidad: Number(i.cantidad) || 0 })),
            },
        [form],
    );

    const pedirVistaPrevia = useCallback(
        async (formato) => {
            const r = await api.post('/guias-remision/vista-previa', { ...cuerpo, guia_id: id ?? null }, { params: { formato }, responseType: 'blob' });
            const aviso = r.headers['x-aviso'];
            return { blob: r.data, aviso: aviso ? decodeURIComponent(aviso) : null };
        },
        [cuerpo, id],
    );

    const guardar = async () => {
        setGuardando(true);
        try {
            const { data } = id ? await api.put(`/guias-remision/${id}`, cuerpo) : await api.post('/guias-remision', cuerpo);
            toast.success(
                data.entorno === 'beta'
                    ? `Guía ${data.documento} generada (modo pruebas: no se envía a SUNAT).`
                    : `Guía ${data.documento} generada. Envíala a SUNAT desde la lista.`,
            );
            navigate('/guias-remision');
        } catch (err) {
            const errores = err.response?.data?.errors;
            toast.error((errores && Object.values(errores)[0]?.[0]) ?? err.response?.data?.message ?? 'No se pudo guardar la guía.');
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

    const editable = !guia || guia.editable;
    const publico = form.modalidad === '01';
    const unidades = catalogos.unidades.map((u) => ({ value: u.codigo, label: `${u.codigo} · ${u.nombre}` }));

    return (
        <Layout>
            <PageHeader
                title={guia ? `Editar guía ${guia.documento}` : 'Nueva guía de remisión'}
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="secondary" onClick={() => navigate('/guias-remision')}>
                            <ArrowLeft aria-hidden="true" className="h-4 w-4" /> Volver
                        </Button>
                        <Button loading={guardando} disabled={!editable || form.items.length === 0} onClick={guardar}>
                            <Save aria-hidden="true" className="h-4 w-4" /> Guardar y generar XML
                        </Button>
                    </div>
                }
            />

            {!editable && (
                <Alert variant="warning" className="mb-4">
                    Esta guía ya salió a SUNAT: solo se puede ver.
                </Alert>
            )}

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                <fieldset disabled={!editable} className="min-w-0 space-y-4">
                    <Seccion title="Traslado">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <Input label="Fecha de emisión" type="date" {...campo('fecha_emision')} />
                            <Input label="Inicio del traslado" type="date" {...campo('fecha_traslado')} />
                            <Select
                                label="Motivo"
                                {...campo('motivo_codigo')}
                                options={catalogos.motivos.map((m) => ({ value: m.codigo, label: m.nombre }))}
                            />
                            {form.motivo_codigo === '13' ? (
                                <Input label="Describe el motivo" maxLength={100} {...campo('motivo_descripcion')} />
                            ) : (
                                <div />
                            )}
                            <Input label="Peso bruto total (kg)" type="number" min="0" step="0.001" {...campo('peso_bruto')} />
                            <Input label="Número de bultos (opcional)" type="number" min="0" {...campo('numero_bultos')} />
                        </div>
                    </Seccion>

                    <Seccion title="Destinatario">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="sm:col-span-2">
                                <SearchSelect
                                    label="Tomar de un cliente registrado (opcional)"
                                    value=""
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
                            <Select label="Tipo de documento" {...campo('destinatario_tipo_doc')} options={TIPOS_DOC} />
                            <Input label="Número de documento" maxLength={15} {...campo('destinatario_num_doc')} />
                            <div className="sm:col-span-2">
                                <Input label="Nombre o razón social" maxLength={255} {...campo('destinatario_nombre')} />
                            </div>
                        </div>
                    </Seccion>

                    <Seccion title="Partida y llegada">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <SearchSelect
                                label="Distrito de partida"
                                value={form.partida_ubigeo}
                                onChange={(v) => cambiar('partida_ubigeo', v)}
                                options={ubigeos}
                                placeholder="Buscar distrito"
                                emptyText="Sin coincidencias"
                            />
                            <Input label="Dirección de partida" maxLength={200} {...campo('partida_direccion')} />
                            <SearchSelect
                                label="Distrito de llegada"
                                value={form.llegada_ubigeo}
                                onChange={(v) => cambiar('llegada_ubigeo', v)}
                                options={ubigeos}
                                placeholder="Buscar distrito"
                                emptyText="Sin coincidencias"
                            />
                            <Input label="Dirección de llegada" maxLength={200} {...campo('llegada_direccion')} />
                        </div>
                    </Seccion>

                    <Seccion
                        title="Transporte"
                        extra={
                            <div role="group" aria-label="Modalidad" className="inline-flex rounded-xl border border-edge p-1">
                                {MODALIDADES.map((m) => (
                                    <button
                                        key={m.value}
                                        type="button"
                                        aria-pressed={form.modalidad === m.value}
                                        onClick={() => cambiar('modalidad', m.value)}
                                        className={cn(
                                            'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                                            form.modalidad === m.value ? 'sys-gradient text-white shadow-sm' : 'text-warm-500 hover:bg-primary-600/10',
                                        )}
                                    >
                                        {m.label}
                                    </button>
                                ))}
                            </div>
                        }
                    >
                        {publico ? (
                            <div className="grid gap-3 sm:grid-cols-2">
                                <Input label="RUC del transportista" inputMode="numeric" maxLength={11} {...campo('transportista_num_doc')} />
                                <Input label="Registro MTC (opcional)" maxLength={20} {...campo('transportista_mtc')} />
                                <div className="sm:col-span-2">
                                    <Input label="Razón social del transportista" maxLength={255} {...campo('transportista_nombre')} />
                                </div>
                            </div>
                        ) : (
                            <div className="grid gap-3 sm:grid-cols-2">
                                <Input label="Placa del vehículo" maxLength={10} {...campo('vehiculo_placa')} />
                                <Input label="Licencia del conductor" maxLength={20} {...campo('conductor_licencia')} />
                                <Select label="Documento del conductor" {...campo('conductor_tipo_doc')} options={TIPOS_DOC.filter((t) => t.value !== '6')} />
                                <Input label="Número de documento" maxLength={15} {...campo('conductor_num_doc')} />
                                <Input label="Nombres del conductor" maxLength={100} {...campo('conductor_nombres')} />
                                <Input label="Apellidos del conductor" maxLength={100} {...campo('conductor_apellidos')} />
                            </div>
                        )}
                    </Seccion>

                    <Seccion title="Bienes" extra={<span className="text-xs font-semibold text-warm-500">{form.items.length} ítems</span>}>
                        <div className="space-y-3">
                            {form.items.map((it, i) => (
                                <div key={it.clave} className="grid grid-cols-2 items-end gap-2 rounded-xl border border-edge bg-slate-50/60 p-3 sm:grid-cols-[1.5rem_minmax(0,1fr)_6rem_8.5rem_6rem_auto]">
                                    <span className="mb-2.5 hidden h-6 w-6 place-items-center rounded-full bg-primary-600/10 text-[11px] font-bold text-primary-700 sm:grid">
                                        {i + 1}
                                    </span>
                                    <div className="col-span-2 sm:col-span-1">
                                        <Input label="Descripción" maxLength={500} value={it.descripcion} onChange={(e) => cambiarItem(it.clave, { descripcion: e.target.value })} />
                                    </div>
                                    <Input label="Código" maxLength={30} value={it.codigo} onChange={(e) => cambiarItem(it.clave, { codigo: e.target.value })} />
                                    <Select label="Unidad" value={it.unidad} onChange={(e) => cambiarItem(it.clave, { unidad: e.target.value })} options={unidades} />
                                    <Input label="Cantidad" type="number" min="0" step="0.001" value={it.cantidad} onChange={(e) => cambiarItem(it.clave, { cantidad: e.target.value })} />
                                    <Button variant="ghost" aria-label={`Quitar ${it.descripcion}`} disabled={form.items.length === 1} onClick={() => quitarItem(it.clave)}>
                                        <Trash2 className="h-4 w-4 text-rose-600" />
                                    </Button>
                                </div>
                            ))}

                            <div className="flex flex-wrap items-end gap-2">
                                <div className="min-w-0 flex-1">
                                    <SearchSelect
                                        label="Agregar producto"
                                        value={agregar}
                                        onChange={setAgregar}
                                        options={presentaciones.map(({ p, pr }) => ({
                                            value: String(pr.id),
                                            label: `${p.nombre} · ${pr.nombre}`,
                                            keywords: p.codigo ?? '',
                                        }))}
                                        placeholder="Buscar producto"
                                        emptyText="Sin coincidencias"
                                    />
                                </div>
                                <Button variant="secondary" disabled={!agregar} onClick={agregarProducto}>
                                    <Plus aria-hidden="true" className="h-4 w-4" /> Agregar
                                </Button>
                                <Button variant="ghost" onClick={lineaLibre}>
                                    Línea libre
                                </Button>
                            </div>
                        </div>
                    </Seccion>

                    <Seccion title="Observaciones">
                        <textarea
                            aria-label="Observaciones"
                            rows={2}
                            maxLength={500}
                            {...campo('observaciones')}
                            className="w-full rounded-xl border border-edge bg-field px-3 py-2 text-sm text-warm-900 outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary-600/20"
                        />
                    </Seccion>
                </fieldset>

                <VistaPreviaPdf clave={JSON.stringify(cuerpo)} pedir={pedirVistaPrevia} className="xl:sticky xl:top-4 xl:h-[calc(100vh-9rem)]" />
            </div>
        </Layout>
    );
}
