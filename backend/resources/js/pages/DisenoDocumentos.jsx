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
    estilo: 'moderno',
    fuente: 'dejavu-sans',
    color_texto: '#1f2937',
    color_secundario: '#6b7280',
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

/** Los tres estilos, cada uno con un dibujito de cómo queda. */
const ESTILOS = [
    { value: 'moderno', label: 'Moderno', ayuda: 'Franjas de color y filas alternadas' },
    { value: 'clasico', label: 'Clásico', ayuda: 'Todo en recuadros, formato tradicional' },
    { value: 'minimalista', label: 'Minimalista', ayuda: 'Sin fondos, solo líneas finas' },
];

/** Las letras que trae el generador de PDF (todas con tildes y ñ). */
const FUENTES = [
    { value: 'dejavu-sans', label: 'DejaVu Sans', css: "'DejaVu Sans', Verdana, sans-serif" },
    { value: 'helvetica', label: 'Helvetica', css: 'Helvetica, Arial, sans-serif' },
    { value: 'dejavu-serif', label: 'DejaVu Serif', css: "'DejaVu Serif', Georgia, serif" },
    { value: 'times', label: 'Times', css: "'Times New Roman', Times, serif" },
    { value: 'courier', label: 'Courier', css: "'Courier New', Courier, monospace" },
];

/** Miniatura de un estilo con el color elegido. */
function Miniatura({ estilo, color }) {
    const linea = 'h-1 rounded-full bg-slate-300';
    return (
        <span aria-hidden="true" className="block w-full rounded-lg border border-edge bg-white p-2">
            <span className="flex items-center justify-between gap-2">
                <span className="h-2 w-8 rounded-sm" style={{ backgroundColor: estilo === 'moderno' ? color : '#cbd5e1' }} />
                <span
                    className="h-3 w-9 rounded-sm"
                    style={
                        estilo === 'minimalista'
                            ? { borderLeft: `3px solid ${color}` }
                            : estilo === 'clasico'
                              ? { border: `1px solid ${color}`, background: `linear-gradient(${color} 45%, transparent 45%)` }
                              : { border: `1.5px solid ${color}`, background: `linear-gradient(transparent 35%, ${color} 35% 70%, transparent 70%)` }
                    }
                />
            </span>
            <span
                className={cn('mt-1.5 block h-3 rounded-sm', estilo === 'clasico' && 'border border-slate-300')}
                style={estilo === 'moderno' ? { backgroundColor: `${color}1a` } : estilo === 'minimalista' ? { borderBottom: `1px solid ${color}55` } : undefined}
            />
            <span
                className="mt-1.5 block h-1.5 rounded-sm"
                style={estilo === 'minimalista' ? { borderBottom: `2px solid ${color}` } : { backgroundColor: color }}
            />
            {[0, 1, 2].map((i) => (
                <span
                    key={i}
                    className="mt-1 block px-0.5 py-px"
                    style={estilo === 'moderno' && i % 2 ? { backgroundColor: `${color}12` } : undefined}
                >
                    <span className={cn(linea, 'block w-3/4')} />
                </span>
            ))}
        </span>
    );
}

function ColorTexto({ etiqueta, valor, onCambiar }) {
    return (
        <label className="flex items-center justify-between gap-3 rounded-xl border border-edge bg-white px-3 py-2 text-sm font-medium text-warm-900">
            {etiqueta}
            <span className="inline-flex items-center gap-2 text-xs tabular-nums text-warm-500">
                {valor}
                <input type="color" value={valor} onChange={(e) => onCambiar(e.target.value)} className="h-7 w-9 cursor-pointer border-0 bg-transparent p-0" />
            </span>
        </label>
    );
}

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
                    <Seccion title="Estilo">
                        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Estilo">
                            {ESTILOS.map((e) => (
                                <button
                                    key={e.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={diseno.estilo === e.value}
                                    onClick={() => cambiar('estilo', e.value)}
                                    className={cn(
                                        'flex cursor-pointer flex-col gap-2 rounded-xl border p-2.5 text-left transition',
                                        diseno.estilo === e.value ? 'border-primary-600 ring-2 ring-primary-600' : 'border-edge hover:bg-slate-50',
                                    )}
                                >
                                    <Miniatura estilo={e.value} color={diseno.color} />
                                    <span className="text-sm font-bold text-warm-900">{e.label}</span>
                                    <span className="-mt-1.5 text-[11px] leading-tight text-warm-500">{e.ayuda}</span>
                                </button>
                            ))}
                        </div>
                    </Seccion>

                    <Seccion title="Letra">
                        <div className="grid gap-2 sm:grid-cols-5" role="radiogroup" aria-label="Tipo de letra">
                            {FUENTES.map((f) => (
                                <button
                                    key={f.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={diseno.fuente === f.value}
                                    onClick={() => cambiar('fuente', f.value)}
                                    className={cn(
                                        'cursor-pointer rounded-xl border px-2 py-2.5 text-center transition',
                                        diseno.fuente === f.value ? 'border-primary-600 bg-primary-600/10 ring-1 ring-primary-600' : 'border-edge hover:bg-slate-50',
                                    )}
                                >
                                    <span className="block text-xl text-warm-900" style={{ fontFamily: f.css }}>Aa ñ</span>
                                    <span className="mt-0.5 block text-[11px] font-semibold text-warm-500">{f.label}</span>
                                </button>
                            ))}
                        </div>
                        <label className="mt-4 block text-sm font-medium text-warm-900">
                            <span className="flex items-center justify-between">
                                Tamaño de letra (A4)
                                <span className="tabular-nums text-warm-500">{diseno.tamano_letra} pt</span>
                            </span>
                            <input
                                type="range"
                                min="8"
                                max="12"
                                step="1"
                                value={diseno.tamano_letra}
                                onChange={(e) => cambiar('tamano_letra', Number(e.target.value))}
                                className="mt-2 w-full cursor-pointer accent-primary-600"
                            />
                            <span className="flex justify-between text-[11px] text-warm-500">
                                <span>Más pequeña</span>
                                <span>Más grande</span>
                            </span>
                        </label>
                    </Seccion>

                    <Seccion title="Color principal">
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
                        <p className="mt-2 text-xs text-warm-500">El texto sobre el color se pone blanco u oscuro solo, para que siempre se lea.</p>
                        <div className="mt-3 grid gap-2 sm:grid-cols-2">
                            <ColorTexto etiqueta="Color del texto" valor={diseno.color_texto} onCambiar={(v) => cambiar('color_texto', v)} />
                            <ColorTexto etiqueta="Color de etiquetas" valor={diseno.color_secundario} onCambiar={(v) => cambiar('color_secundario', v)} />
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
