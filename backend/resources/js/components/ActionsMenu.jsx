import { claseAccion } from './ui/acciones';

/** El color de cada acción según lo que hace. */
function tonoDe(item) {
    if (item.tono) return item.tono;
    if (item.danger) return /deshacer/i.test(item.label) ? 'anular' : 'eliminar';
    if (/imprimir|pdf/i.test(item.label)) return 'documento';
    if (/editar/i.test(item.label)) return 'editar';
    if (/anular|devoluci/i.test(item.label)) return 'anular';
    if (/recepcionar|finalizar|confirmar/i.test(item.label)) return 'confirmar';
    return 'ver';
}

/**
 * Las acciones de una fila, una píldora de color por cada una.
 *
 *   items: [{ label, icon: Icon, onClick, disabled?, danger?, title?, tono? }]
 *   Un item con `hidden: true` no se muestra.
 */
export default function ActionsMenu({ items = [] }) {
    return items
        .filter((it) => it && !it.hidden)
        .map((it) => (
            <button
                key={it.label}
                type="button"
                aria-label={it.label}
                title={it.title ?? it.label}
                disabled={it.disabled}
                onClick={(e) => {
                    e.stopPropagation();
                    it.onClick?.();
                }}
                className={claseAccion(tonoDe(it))}
            >
                {it.icon && <it.icon />}
            </button>
        ));
}
