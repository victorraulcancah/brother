import { Plus, Trash2 } from 'lucide-react';
import MetodoCajaPicker from '../MetodoCajaPicker';
import { Button, Input } from '../ui';
import { claseAccion } from '../ui/acciones';
import { money } from './lineas';

/**
 * Cómo se paga un documento al contado: un solo método (cubre el total) o pago
 * mixto, con varios métodos y su monto.
 *
 *   textos — { pagado, falta, exceso }: no es lo mismo cobrar que pagar
 */
export default function CajaPagos({
    cuentas,
    billeteras,
    pagos,
    mixto,
    onAlternarMixto,
    onCambiar,
    onAgregar,
    onQuitar,
    pagado,
    saldo,
    textos,
}) {
    const metodo = (pago, i) => (
        <MetodoCajaPicker
            cuentas={cuentas}
            billeteras={billeteras}
            tipo={pago.tipo}
            cuentaId={pago.cuentaId}
            billeteraId={pago.billeteraId}
            onChange={({ tipo, cuentaId, billeteraId }) => onCambiar(i, { tipo, cuentaId, billeteraId })}
        />
    );

    return (
        <div className="rounded-lg border border-edge p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-warm-900">Pagos</span>
                <button
                    type="button"
                    role="switch"
                    aria-checked={mixto}
                    onClick={onAlternarMixto}
                    className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-warm-500 transition hover:text-warm-900"
                >
                    Pago mixto
                    <span
                        className={`relative block h-5 w-9 rounded-full transition ${mixto ? 'bg-primary-600' : 'bg-gray-300'}`}
                    >
                        <span
                            className={`absolute top-0.5 block h-4 w-4 rounded-full bg-white shadow transition-all ${mixto ? 'left-[1.125rem]' : 'left-0.5'}`}
                        />
                    </span>
                </button>
            </div>

            {!mixto ? (
                metodo(pagos[0], 0)
            ) : (
                <>
                    <div className="space-y-3">
                        {pagos.map((pago, i) => (
                            <div key={i} className="rounded-md bg-gray-50 p-2">
                                {metodo(pago, i)}
                                <div className="mt-2 flex items-center gap-2">
                                    <Input
                                        type="number"
                                        min="0"
                                        step="any"
                                        placeholder="Monto"
                                        aria-label="Monto"
                                        value={pago.monto}
                                        onChange={(e) => onCambiar(i, { monto: e.target.value })}
                                        className="text-right"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => onQuitar(i)}
                                        disabled={pagos.length === 1}
                                        aria-label="Quitar pago"
                                        className={claseAccion('eliminar')}
                                    >
                                        <Trash2 />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>

                    <Button type="button" variant="ghost" size="sm" onClick={onAgregar} className="mt-2">
                        <Plus className="h-4 w-4" /> Agregar pago
                    </Button>

                    <div className="mt-2 flex justify-between border-t border-dashed border-edge pt-2 text-sm">
                        <span className="text-warm-500">{textos.pagado}</span>
                        <span className="font-semibold text-green-600">{money(pagado)}</span>
                    </div>
                    {Math.abs(saldo) > 0.001 && (
                        <div className="flex justify-between text-sm">
                            <span className="text-warm-500">{saldo > 0 ? textos.falta : textos.exceso}</span>
                            <span className={saldo > 0 ? 'font-semibold text-amber-600' : 'font-semibold text-red-600'}>
                                {money(Math.abs(saldo))}
                            </span>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
