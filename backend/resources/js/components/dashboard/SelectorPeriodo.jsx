import { RefreshCw } from 'lucide-react';
import { Button, cn } from '../ui';
import { useEnVivo } from '../../lib/tiempoReal';

const RANGOS = [
    { value: 7, label: '7 días' },
    { value: 30, label: '30 días' },
    { value: 90, label: '90 días' },
    { value: 365, label: '1 año' },
];

/** De cuántos días habla un tablero, y el botón para pedir las cifras otra vez. */
export default function SelectorPeriodo({ dias, onCambiar, onActualizar, cargando }) {
    const enVivo = useEnVivo();

    return (
        <div className="flex flex-wrap items-center gap-2">
            {enVivo && (
                <span
                    title="Las cifras se actualizan solas"
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700"
                >
                    <span aria-hidden="true" className="size-2 rounded-full bg-emerald-500 motion-safe:animate-pulse" />
                    En vivo
                </span>
            )}
            <div role="group" aria-label="Periodo" className="flex rounded-xl border border-edge bg-white p-1 shadow-sm">
                {RANGOS.map((r) => (
                    <button
                        key={r.value}
                        type="button"
                        aria-pressed={dias === r.value}
                        onClick={() => onCambiar(r.value)}
                        className={cn(
                            'cursor-pointer rounded-lg px-3 py-1 text-xs font-semibold transition',
                            dias === r.value ? 'sys-gradient text-white shadow-sm' : 'text-warm-500 hover:bg-primary-600/10',
                        )}
                    >
                        {r.label}
                    </button>
                ))}
            </div>
            <Button size="sm" variant="secondary" onClick={onActualizar} disabled={cargando}>
                <RefreshCw aria-hidden="true" className={cn('h-4 w-4', cargando && 'motion-safe:animate-spin')} />
                Actualizar
            </Button>
        </div>
    );
}
