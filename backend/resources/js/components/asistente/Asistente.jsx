import { Fragment, useEffect, useRef, useState } from 'react';
import { Bot, LoaderCircle, SendHorizontal, Sparkles, Trash2, X } from 'lucide-react';
import api from '../../lib/api';
import { resolverRuta } from '../../config/navigation';
import { cn } from '../ui';

const CLAVE = 'asistente:conversacion';

/** Preguntas sugeridas según el módulo en el que está la persona. */
const SUGERENCIAS = {
    ventas: ['Ventas de hoy', 'Comprobantes pendientes con SUNAT', '¿Cómo emito una guía de remisión?'],
    catalogo: ['Buscar un producto', '¿Cómo creo un producto con presentaciones?'],
    compras: ['¿Cómo registro una compra y su recepción?', 'Cuentas por pagar'],
    inventario: ['Productos sin stock o bajo el mínimo', '¿Cómo hago un traslado entre almacenes?'],
    tesoreria: ['Estado de la caja hoy', 'Deudas vencidas de clientes', '¿Cómo registro un cobro?'],
    reportes: ['Ventas de este mes', '¿Qué productos dejan más ganancia?'],
    gestion: ['¿Cómo configuro la facturación SUNAT?', '¿Cómo cambio el diseño de los documentos?'],
};
const GENERALES = ['Ventas de hoy', 'Deudas vencidas', 'Alertas del negocio', '¿Qué puedes hacer?'];

const leer = () => {
    try {
        return JSON.parse(sessionStorage.getItem(CLAVE)) ?? [];
    } catch {
        return [];
    }
};

/** Negritas, listas y enlaces a pantallas ([Pedidos](/pedidos)) en el texto del asistente. */
function Texto({ texto, onIr }) {
    const enLinea = (linea, clave) =>
        linea.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(\/[^)\s]*\))/g).map((parte, i) => {
            const negrita = parte.match(/^\*\*(.+)\*\*$/);
            if (negrita) return <strong key={`${clave}-${i}`}>{negrita[1]}</strong>;
            const enlace = parte.match(/^\[([^\]]+)\]\((\/[^)\s]*)\)$/);
            if (enlace) {
                return (
                    <button
                        key={`${clave}-${i}`}
                        type="button"
                        onClick={() => onIr(enlace[2])}
                        className="cursor-pointer font-semibold text-primary-700 underline decoration-primary-600/40 underline-offset-2 hover:decoration-primary-600"
                    >
                        {enlace[1]}
                    </button>
                );
            }
            return <Fragment key={`${clave}-${i}`}>{parte}</Fragment>;
        });

    const bloques = [];
    texto.split('\n').forEach((linea, i) => {
        const item = linea.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/);
        const ultimo = bloques[bloques.length - 1];
        if (item) {
            const tipo = item[1] ? 'ol' : 'ul';
            if (ultimo?.tipo === tipo) ultimo.items.push(item[2]);
            else bloques.push({ tipo, items: [item[2]], clave: i });
        } else if (linea.trim()) {
            bloques.push({ tipo: 'p', texto: linea, clave: i });
        }
    });

    return (
        <div className="space-y-1.5">
            {bloques.map((b) =>
                b.tipo === 'p' ? (
                    <p key={b.clave}>{enLinea(b.texto, b.clave)}</p>
                ) : (
                    <b.tipo key={b.clave} className={cn('space-y-0.5 pl-4', b.tipo === 'ol' ? 'list-decimal' : 'list-disc')}>
                        {b.items.map((it, j) => (
                            <li key={j}>{enLinea(it, `${b.clave}-${j}`)}</li>
                        ))}
                    </b.tipo>
                ),
            )}
        </div>
    );
}

/**
 * El asistente: un botón flotante que abre un chat. Sabe en qué pantalla está
 * la persona, guía cómo se usa el sistema y consulta datos sin modificar nada.
 */
export default function Asistente({ ruta, onIr, elevado = false }) {
    const [abierto, setAbierto] = useState(false);
    const [mensajes, setMensajes] = useState(leer);
    const [texto, setTexto] = useState('');
    const [pensando, setPensando] = useState(false);
    const [disponible, setDisponible] = useState(null);
    const lista = useRef(null);
    const entrada = useRef(null);

    const { group, item } = resolverRuta(ruta);
    const pantalla = group ? `${group.label} › ${item.label}` : 'Inicio';
    const sugerencias = SUGERENCIAS[group?.sys] ?? GENERALES;

    useEffect(() => {
        try {
            sessionStorage.setItem(CLAVE, JSON.stringify(mensajes.slice(-40)));
        } catch {
            /* sin almacenamiento: dura lo que dure la página */
        }
        lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: 'smooth' });
    }, [mensajes, pensando]);

    useEffect(() => {
        if (!abierto || disponible !== null) return;
        api.get('/asistente')
            .then(({ data }) => setDisponible(data.disponible))
            .catch(() => setDisponible(false));
        requestAnimationFrame(() => entrada.current?.focus());
    }, [abierto, disponible]);

    const preguntar = async (pregunta) => {
        const limpia = pregunta.trim();
        if (!limpia || pensando) return;
        const conversacion = [...mensajes.filter((m) => !m.error), { rol: 'usuario', texto: limpia }];
        setMensajes(conversacion);
        setTexto('');
        setPensando(true);
        try {
            const { data } = await api.post('/asistente', { mensajes: conversacion, pantalla, ruta });
            setMensajes((m) => [...m, { rol: 'asistente', texto: data.texto }]);
        } catch (err) {
            setMensajes((m) => [
                ...m,
                { rol: 'asistente', error: true, texto: err.response?.data?.message ?? 'No pude responder. Intenta otra vez.' },
            ]);
        } finally {
            setPensando(false);
        }
    };

    const ir = (destino) => {
        onIr(destino);
        if (window.matchMedia('(max-width: 639px)').matches) setAbierto(false);
    };

    return (
        <>
            <button
                type="button"
                onClick={() => setAbierto((v) => !v)}
                aria-label={abierto ? 'Cerrar el asistente' : 'Abrir el asistente'}
                aria-expanded={abierto}
                className={cn(
                    'fixed right-4 z-40 grid size-14 cursor-pointer place-items-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-[0_12px_30px_-8px_rgb(37_99_235/0.7)] transition hover:scale-105 sm:right-6',
                    elevado ? 'bottom-20' : 'bottom-20 lg:bottom-5',
                )}
            >
                {abierto ? <X size={22} /> : <Bot size={24} />}
                {!abierto && (
                    <span className="absolute -right-1 -top-1 rounded-full bg-amber-400 px-1.5 py-px text-[9px] font-extrabold text-slate-900 shadow">
                        BETA
                    </span>
                )}
            </button>

            {abierto && (
                <section
                    aria-label="Asistente"
                    className={cn(
                        'fixed inset-x-3 z-50 flex max-h-[75vh] flex-col overflow-hidden rounded-2xl border border-edge bg-white shadow-[0_24px_60px_-20px_rgb(15_23_42/0.45)] motion-safe:animate-[dropdown-in_0.15s_ease-out] sm:inset-x-auto sm:right-6 sm:w-[25rem]',
                        elevado ? 'bottom-36' : 'bottom-36 lg:bottom-24',
                    )}
                >
                    <header className="flex items-center gap-3 bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3 text-white">
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/15">
                            <Bot size={20} />
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-2 text-sm font-bold">
                                Asistente BRAVA
                                <span className="rounded bg-amber-400 px-1.5 text-[9px] font-extrabold text-slate-900">BETA</span>
                            </p>
                            <p className="truncate text-[11px] text-white/80">{pantalla}</p>
                        </div>
                        {mensajes.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setMensajes([])}
                                aria-label="Empezar de nuevo"
                                title="Empezar de nuevo"
                                className="cursor-pointer rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
                            >
                                <Trash2 size={16} />
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setAbierto(false)}
                            aria-label="Cerrar"
                            className="cursor-pointer rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
                        >
                            <X size={16} />
                        </button>
                    </header>

                    <div ref={lista} className="min-h-48 flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm" aria-live="polite">
                        <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-warm-900">
                            <p className="font-semibold">Hola, soy el asistente de BRAVA.</p>
                            <p className="mt-0.5 text-xs text-warm-500">
                                Te explico cómo se hace cada cosa y consulto los datos por ti, sin modificar nada. Veo que estás en{' '}
                                <strong className="text-warm-900">{pantalla}</strong>.
                            </p>
                        </div>

                        {disponible === false && (
                            <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
                                El asistente todavía no está configurado: el administrador debe poner la clave de Anthropic
                                (ANTHROPIC_API_KEY) en el .env del servidor.
                            </p>
                        )}

                        {mensajes.map((m, i) =>
                            m.rol === 'usuario' ? (
                                <p key={i} className="ml-8 rounded-xl rounded-br-sm bg-primary-600 px-3 py-2 text-white">
                                    {m.texto}
                                </p>
                            ) : (
                                <div
                                    key={i}
                                    className={cn(
                                        'mr-6 rounded-xl rounded-bl-sm px-3 py-2',
                                        m.error ? 'bg-rose-50 text-rose-800' : 'bg-slate-100 text-warm-900',
                                    )}
                                >
                                    <Texto texto={m.texto} onIr={ir} />
                                </div>
                            ),
                        )}

                        {pensando && (
                            <p className="mr-6 inline-flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs text-warm-500">
                                <LoaderCircle size={14} className="animate-spin" /> Consultando…
                            </p>
                        )}
                    </div>

                    {mensajes.length === 0 && (
                        <div className="flex flex-wrap gap-1.5 px-4 pb-2">
                            {sugerencias.map((s) => (
                                <button
                                    key={s}
                                    type="button"
                                    disabled={disponible === false}
                                    onClick={() => preguntar(s)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-primary-600/30 bg-primary-600/5 px-2.5 py-1 text-xs font-medium text-primary-700 hover:bg-primary-600/10 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    <Sparkles size={12} aria-hidden="true" /> {s}
                                </button>
                            ))}
                        </div>
                    )}

                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            preguntar(texto);
                        }}
                        className="flex items-center gap-2 border-t border-edge px-3 py-2.5"
                    >
                        <input
                            ref={entrada}
                            value={texto}
                            onChange={(e) => setTexto(e.target.value)}
                            maxLength={2000}
                            placeholder="Pregunta algo…"
                            aria-label="Tu pregunta"
                            disabled={disponible === false}
                            className="min-w-0 flex-1 rounded-xl border border-edge bg-field px-3 py-2 text-sm text-warm-900 outline-none placeholder:text-warm-500 focus:border-primary-600 focus:ring-2 focus:ring-primary-600/20 disabled:opacity-60"
                        />
                        <button
                            type="submit"
                            aria-label="Enviar pregunta"
                            disabled={!texto.trim() || pensando || disponible === false}
                            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl bg-primary-600 text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <SendHorizontal size={16} />
                        </button>
                    </form>
                </section>
            )}
        </>
    );
}
