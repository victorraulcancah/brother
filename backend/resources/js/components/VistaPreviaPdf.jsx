import { useEffect, useRef, useState } from 'react';
import { ExternalLink, FileText, Loader2, TriangleAlert } from 'lucide-react';
import { cn } from './ui';

const FORMATOS = { a4: 'A4', ticket: 'Ticket' };

/** Los navegadores de celular no dibujan PDFs dentro de la página. */
const incrustable = () =>
    typeof navigator === 'undefined' || typeof navigator.pdfViewerEnabled !== 'boolean'
        ? window.matchMedia('(min-width: 768px)').matches
        : navigator.pdfViewerEnabled;

/** El mensaje de un error que llegó como blob (la respuesta esperada era un PDF). */
async function mensajeDe(error) {
    const cuerpo = error.response?.data;
    try {
        const datos = JSON.parse(cuerpo instanceof Blob ? await cuerpo.text() : JSON.stringify(cuerpo));
        return Object.values(datos.errors ?? {})[0]?.[0] ?? datos.message;
    } catch {
        return null;
    }
}

/**
 * El PDF tal como va quedando: cada vez que cambia `clave` (lo que se está
 * editando), se pide de nuevo tras una pausa corta.
 *
 *   pedir(formato) → Promise<{ blob, aviso? }>
 */
export default function VistaPreviaPdf({ clave, pedir, formatos = ['a4', 'ticket'], className }) {
    const [formato, setFormato] = useState(formatos[0]);
    const [url, setUrl] = useState(null);
    const [cargando, setCargando] = useState(true);
    const [aviso, setAviso] = useState(null);
    const [error, setError] = useState(null);
    const [enPagina] = useState(incrustable);
    const ultimaPeticion = useRef(pedir);
    const urlActual = useRef(null);

    useEffect(() => {
        ultimaPeticion.current = pedir;
    });

    useEffect(() => {
        let vigente = true;
        const pausa = setTimeout(async () => {
            setCargando(true);
            try {
                const { blob, aviso: nuevo } = await ultimaPeticion.current(formato);
                if (!vigente) return;
                if (urlActual.current) URL.revokeObjectURL(urlActual.current);
                urlActual.current = URL.createObjectURL(blob);
                setUrl(urlActual.current);
                setAviso(nuevo ?? null);
                setError(null);
            } catch (e) {
                if (vigente) setError((await mensajeDe(e)) ?? 'No se pudo generar la vista previa.');
            } finally {
                if (vigente) setCargando(false);
            }
        }, 600);

        return () => {
            vigente = false;
            clearTimeout(pausa);
        };
    }, [clave, formato]);

    useEffect(() => () => urlActual.current && URL.revokeObjectURL(urlActual.current), []);

    return (
        <section className={cn('flex min-h-[520px] flex-col overflow-hidden rounded-[20px] border border-edge bg-white shadow-sm', className)}>
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-edge px-4 py-2.5">
                <h2 className="inline-flex items-center gap-2 text-sm font-bold text-warm-900">
                    <FileText aria-hidden="true" className="h-4 w-4 text-primary-600" />
                    Vista previa
                    {cargando && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-warm-500">
                            <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" /> Actualizando…
                        </span>
                    )}
                </h2>
                {formatos.length > 1 && (
                    <div role="group" aria-label="Formato" className="flex rounded-lg border border-edge p-0.5">
                        {formatos.map((f) => (
                            <button
                                key={f}
                                type="button"
                                aria-pressed={formato === f}
                                onClick={() => setFormato(f)}
                                className={cn(
                                    'cursor-pointer rounded-md px-3 py-1 text-xs font-semibold transition',
                                    formato === f ? 'sys-gradient text-white' : 'text-warm-500 hover:bg-primary-600/10',
                                )}
                            >
                                {FORMATOS[f] ?? f}
                            </button>
                        ))}
                    </div>
                )}
            </header>

            {(aviso || error) && (
                <p
                    role="status"
                    className={cn(
                        'flex items-start gap-2 px-4 py-2 text-xs font-medium',
                        error ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-800',
                    )}
                >
                    <TriangleAlert aria-hidden="true" className="mt-px h-4 w-4 shrink-0" />
                    {error ?? `Así todavía no se puede guardar: ${aviso}`}
                </p>
            )}

            <div className={cn('relative flex-1 bg-slate-200 transition-opacity', cargando && url && 'opacity-70')}>
                {url && enPagina && (
                    <iframe title="Vista previa del documento" src={`${url}#toolbar=0&navpanes=0&view=FitH`} className="absolute inset-0 h-full w-full" />
                )}
                {url && !enPagina && (
                    <div className="grid h-full place-items-center p-6">
                        <a
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white"
                        >
                            <ExternalLink aria-hidden="true" className="h-4 w-4" /> Abrir la vista previa
                        </a>
                    </div>
                )}
                {!url && (
                    <div className="grid h-full place-items-center text-sm text-warm-500">
                        {cargando ? 'Generando la vista previa…' : 'Sin vista previa'}
                    </div>
                )}
            </div>
        </section>
    );
}
