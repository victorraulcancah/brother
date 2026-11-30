import { AlignLeft, ArrowLeft } from 'lucide-react';
import PageHeader from '../PageHeader';
import { Badge, Button, Seccion } from '../ui';
import { money } from './lineas';

/**
 * Pantalla para armar un documento: a la izquierda los productos (panel de alta
 * y tabla), a la derecha las tarjetas con sus datos, y abajo Cancelar / Guardar.
 */
export default function FormularioDocumento({
    titulo,
    cantidad = 0,
    productos,
    onVolver,
    onGuardar,
    textoGuardar,
    guardando = false,
    children,
}) {
    return (
        <>
            <PageHeader
                title={titulo}
                actions={
                    <Button variant="secondary" onClick={onVolver}>
                        <ArrowLeft className="h-4 w-4" /> Volver
                    </Button>
                }
            />

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
                <Seccion
                    title="Productos"
                    extra={
                        cantidad > 0 && (
                            <Badge variant="blue">
                                {cantidad} {cantidad === 1 ? 'ítem' : 'ítems'}
                            </Badge>
                        )
                    }
                >
                    <div className="flex flex-col gap-4">{productos}</div>
                </Seccion>

                <div className="flex min-w-0 flex-col gap-4">{children}</div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
                <Button variant="secondary" onClick={onVolver}>
                    Cancelar
                </Button>
                <Button onClick={onGuardar} loading={guardando}>
                    {textoGuardar}
                </Button>
            </div>
        </>
    );
}

/** El total del documento, grande y en el color del módulo. */
export function Total({ label, valor }) {
    return (
        <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-warm-500">{label}</span>
            <span className="text-grad text-xl font-extrabold">{money(valor)}</span>
        </div>
    );
}

/** Texto libre de varias líneas, con el mismo aspecto que los demás campos. */
export function Observaciones({ value, onChange, placeholder }) {
    return (
        <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">Observaciones</span>
            <span className="relative block">
                <AlignLeft
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-primary-600"
                />
                <textarea
                    rows={2}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder={placeholder}
                    className="block w-full resize-none rounded-md border-0 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-primary-600"
                />
            </span>
        </label>
    );
}
