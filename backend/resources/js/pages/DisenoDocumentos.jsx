import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ImageIcon, RotateCcw, Save } from 'lucide-react';
import api from '../lib/api';
import { useToast } from '../lib/toast';
import Layout from '../components/Layout';
import PageHeader from '../components/PageHeader';
import VistaPreviaPdf from '../components/VistaPreviaPdf';
import { Alert, Button, Input, Seccion, Spinner, cn } from '../components/ui';

/** El diseño de siempre (igual que DisenoDocumentos::PREDETERMINADO en el servidor). */
const ORIGINAL = {
    color: '#2563eb',
    mostrar_logo: true,
    mostrar_contacto: true,
    mostrar_codigo: true,
    filas_minimas: 8,
    tamano_letra: 10,
    ticket_ancho: 80,
    mensaje_pie: '¡Gracias por su preferencia!',
};

const COLORES = [
    ['Azul', '#2563eb'],
    ['Índigo', '#4f46e5'],
    ['Verde', '#059669'],
    ['Turquesa', '#0891b2'],
    ['Rojo', '#dc2626'],
    ['Naranja', '#ea580c'],
    ['Morado', '#7c3aed'],
    ['Grafito', '#334155'],
];

const DOCUMENTOS = [
    { value: 'comprobante', label: 'Boleta / factura' },
    { value: 'nota-venta', label: 'Nota de venta' },
];

function Opciones({ etiqueta, valor, opciones, onCambiar }) {
    return (
        <div>
            <p className="mb-1.5 text-sm font-medium text-warm-900">{etiqueta}</p>
            <div role="group" aria-label={etiqueta} className="inline-flex rounded-xl border border-edge bg-white p-1">
                {opciones.map(([texto, v]) => (
                    <button
                        key={v}
                        type="button"
                        aria-pressed={valor === v}
                        onClick={() => onCambiar(v)}
                        className={cn(
                            'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                            valor === v ? 'sys-gradient text-white shadow-sm' : 'text-warm-500 hover:bg-primary-600/10',
                        )}
                    >
                        {texto}
                    </button>
                ))}
            </div>
        </div>
    );
}

function Interruptor({ etiqueta, activo, onCambiar }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={activo}
            onClick={() => onCambiar(!activo)}
            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-edge bg-white px-3 py-2.5 text-left text-sm font-medium text-warm-900 transition hover:bg-slate-50"
        >
            {etiqueta}
            <span className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors', activo ? 'bg-primary-600' : 'bg-slate-300')}>
                <span
                    className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-[left]', activo ? 'left-[18px]' : 'left-0.5')}
                />
            </span>
        </button>
    );
}

/** Configuración › Diseño de documentos: cómo salen impresos, con su vista previa. */
export default function DisenoDocumentos() {
    const navigate = useNavigate();
    const toast = useToast();
    const [diseno, setDiseno] = useState(null);
    const [guardado, setGuardado] = useState(null);
    const [muestras, setMuestras] = useState({});
    const [documento, setDocumento] = useState('comprobante');
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        api.get('/documentos/diseno')
            .then(({ data }) => {
                const { color_oscuro: _oscuro, ...propio } = data.diseno;
                setDiseno(propio);
                setGuardado(propio);
                setMuestras(data.muestras ?? {});
                if (!data.muestras?.comprobante && data.muestras?.['nota-venta']) setDocumento('nota-venta');
            })
            .catch(() => setError('No se pudo cargar el diseño de los documentos.'));
    }, []);

    const cambiar = (campo, valor) => setDiseno((d) => ({ ...d, [campo]: valor }));
    const cambiado = useMemo(() => JSON.stringify(diseno) !== JSON.stringify(guardado), [diseno, guardado]);

    const pedirVistaPrevia = useCallback(
        async (formato) => {
            const { data } = await api.post('/documentos/diseno/vista-previa', diseno, {
                params: { documento, formato },
                responseType: 'blob',
            });
            return { blob: data };
        },
        [diseno, documento],
    );

    const guardar = async () => {
        setGuardando(true);
        try {
            const { data } = await api.put('/documentos/diseno', diseno);
            const { color_oscuro: _oscuro, ...propio } = data;
            setGuardado(propio);
            setDiseno(propio);
            toast.success('Diseño guardado: los documentos ya salen así.');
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

    if (!diseno) {
        return (
            <Layout>
                <div className="flex justify-center py-24">
                    <Spinner size="lg" className="text-primary-600" />
                </div>
            </Layout>
        );
    }

    const hayMuestra = muestras[documento];

    return (
        <Layout>
            <PageHeader
                title="Diseño de documentos"
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="secondary" onClick={() => setDiseno(ORIGINAL)}>
                            <RotateCcw aria-hidden="true" className="h-4 w-4" /> Diseño original
                        </Button>
                        <Button loading={guardando} disabled={!cambiado} onClick={guardar}>
                            <Save aria-hidden="true" className="h-4 w-4" /> Guardar
                        </Button>
                    </div>
                }
            />

            <div className="grid gap-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-4">
                    <Seccion title="Color">
                        <div className="flex flex-wrap items-center gap-2">
                            {COLORES.map(([nombre, valor]) => (
                                <button
                                    key={valor}
                                    type="button"
                                    title={nombre}
                                    aria-label={nombre}
                                    aria-pressed={diseno.color === valor}
                                    onClick={() => cambiar('color', valor)}
                                    className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl shadow-sm ring-offset-2 transition hover:scale-105 aria-pressed:ring-2 aria-pressed:ring-slate-900"
                                    style={{ backgroundColor: valor }}
                                >
                                    {diseno.color === valor && <Check aria-hidden="true" className="h-5 w-5 text-white" />}
                                </button>
                            ))}
                            <label className="ml-1 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-edge px-3 py-2 text-xs font-semibold text-warm-500">
                                Otro
                                <input
                                    type="color"
                                    value={diseno.color}
                                    onChange={(e) => cambiar('color', e.target.value)}
                                    className="h-6 w-8 cursor-pointer border-0 bg-transparent p-0"
                                />
                            </label>
                        </div>
                    </Seccion>

                    <Seccion
                        title="Encabezado"
                        extra={
                            <Button size="sm" variant="ghost" onClick={() => navigate('/empresa')}>
                                <ImageIcon aria-hidden="true" className="h-4 w-4" /> Cambiar logo
                            </Button>
                        }
                    >
                        <div className="grid gap-2 sm:grid-cols-2">
                            <Interruptor etiqueta="Mostrar el logo" activo={diseno.mostrar_logo} onCambiar={(v) => cambiar('mostrar_logo', v)} />
                            <Interruptor etiqueta="Teléfono y correo" activo={diseno.mostrar_contacto} onCambiar={(v) => cambiar('mostrar_contacto', v)} />
                        </div>
                    </Seccion>

                    <Seccion title="Detalle de productos">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Interruptor etiqueta="Columna de código" activo={diseno.mostrar_codigo} onCambiar={(v) => cambiar('mostrar_codigo', v)} />
                            <Input
                                label="Filas en blanco hasta (A4)"
                                type="number"
                                min="0"
                                max="15"
                                value={diseno.filas_minimas}
                                onChange={(e) => cambiar('filas_minimas', Math.min(15, Math.max(0, Number(e.target.value) || 0)))}
                            />
                            <Opciones
                                etiqueta="Tamaño de letra (A4)"
                                valor={diseno.tamano_letra}
                                opciones={[['Pequeña', 9], ['Normal', 10], ['Grande', 11]]}
                                onCambiar={(v) => cambiar('tamano_letra', v)}
                            />
                            <Opciones
                                etiqueta="Ancho del ticket"
                                valor={diseno.ticket_ancho}
                                opciones={[['58 mm', 58], ['80 mm', 80]]}
                                onCambiar={(v) => cambiar('ticket_ancho', v)}
                            />
                        </div>
                    </Seccion>

                    <Seccion title="Mensaje al pie">
                        <Input
                            label="Texto"
                            value={diseno.mensaje_pie ?? ''}
                            maxLength={200}
                            placeholder="Ej.: ¡Gracias por su compra!"
                            onChange={(e) => cambiar('mensaje_pie', e.target.value)}
                        />
                    </Seccion>
                </div>

                <div className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-4 xl:h-[calc(100vh-9rem)]">
                    <Opciones
                        etiqueta="Ver con"
                        valor={documento}
                        opciones={DOCUMENTOS.map((d) => [d.label, d.value])}
                        onCambiar={setDocumento}
                    />
                    {hayMuestra ? (
                        <VistaPreviaPdf
                            clave={JSON.stringify([diseno, documento])}
                            pedir={pedirVistaPrevia}
                            className="flex-1"
                        />
                    ) : (
                        <Alert variant="info">
                            Todavía no hay un documento de este tipo: la vista previa se arma con el último emitido.
                        </Alert>
                    )}
                </div>
            </div>
        </Layout>
    );
}
