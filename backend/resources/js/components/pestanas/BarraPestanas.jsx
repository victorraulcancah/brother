import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../ui';
import MenuContextual from './MenuContextual';
import { useMenuContextual } from './useMenuContextual';

// Estilo navegador: la pestaña activa tiene el gris del contenido y dos esquinas
// curvas abajo (los "hombros") que la funden con la página.
const ACTIVA = [
    'z-10 min-w-16 bg-cream font-semibold text-gray-900 [--fondo-pestana:#e9ecf0]',
    "before:absolute before:bottom-0 before:-left-3 before:size-3 before:content-['']",
    'before:[background:radial-gradient(circle_at_0_0,transparent_12px,var(--fondo-pestana)_12.5px)]',
    "after:absolute after:bottom-0 after:-right-3 after:size-3 after:content-['']",
    'after:[background:radial-gradient(circle_at_100%_0,transparent_12px,var(--fondo-pestana)_12.5px)]',
].join(' ');

// Separador fino entre pestañas; se oculta junto a la activa y al pasar el mouse.
const INACTIVA = [
    'min-w-10 font-medium text-gray-500 hover:bg-white/60',
    "after:absolute after:top-2.5 after:right-0 after:h-4 after:w-px after:bg-gray-300 after:content-['']",
    "hover:after:opacity-0 has-[+[aria-selected=true]]:after:opacity-0",
].join(' ');

function Pestana({ pestana, activa, cerrable, indice, onElegir, onCerrar, onMenu, onTeclear, onArrastrar, onSoltar }) {
    return (
        <div
            role="tab"
            aria-selected={activa}
            tabIndex={activa ? 0 : -1}
            title={pestana.titulo ?? pestana.etiqueta}
            draggable
            data-indice={indice}
            onClick={onElegir}
            onKeyDown={onTeclear}
            onContextMenu={onMenu}
            onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', pestana.clave);
                onArrastrar(pestana.clave);
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
                e.preventDefault();
                onSoltar(indice);
            }}
            onMouseDown={(e) => e.preventDefault()}
            onAuxClick={(e) => {
                if (e.button === 1 && cerrable) onCerrar();
            }}
            className={cn(
                // Todas parten del mismo ancho y se encogen juntas cuando no entran; no crecen más allá de 13rem.
                '@container group relative flex h-8 max-w-[13rem] flex-[0_1_13rem] cursor-pointer items-center rounded-t-xl',
                'select-none text-[13px] outline-none',
                'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600',
                activa ? ACTIVA : INACTIVA,
            )}
        >
            {/* Barra de color del módulo, arriba de la activa. */}
            {activa && <span aria-hidden="true" className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-primary-600" />}

            {/* Al encogerse, como en Chrome: primero se va la X de las inactivas,
                después el nombre (en la activa antes, para que le quede sitio a su X). */}
            <div
                className={cn(
                    'flex min-w-0 flex-1 items-center gap-2 pl-3 pr-1.5',
                    activa
                        ? '@max-[6rem]:justify-center @max-[6rem]:gap-1 @max-[6rem]:px-1'
                        : '@max-[3.5rem]:justify-center @max-[3.5rem]:px-1',
                )}
            >
                <pestana.icono
                    size={15}
                    className={cn('shrink-0', activa ? 'text-primary-600' : 'text-gray-400')}
                />
                <span className={cn('flex-1 truncate', activa ? '@max-[6rem]:hidden' : '@max-[3.5rem]:hidden')}>
                    {pestana.etiqueta}
                </span>

                {cerrable && (
                    <button
                        type="button"
                        tabIndex={-1}
                        aria-label={`Cerrar ${pestana.etiqueta}`}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                            e.stopPropagation();
                            onCerrar();
                        }}
                        className={cn(
                            'inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-400',
                            'hover:bg-black/10 hover:text-gray-900',
                            activa
                                ? 'opacity-100'
                                : 'opacity-0 group-hover:opacity-100 @max-[6rem]:hidden [@media(hover:none)]:opacity-100',
                        )}
                    >
                        <X size={12} aria-hidden />
                    </button>
                )}
            </div>
        </div>
    );
}

/**
 * La barra de pestañas de trabajo, estilo navegador. Solo dibuja y avisa: no
 * sabe de rutas ni de qué muestra cada pestaña. Se pueden arrastrar para
 * reordenar, cerrar con la X, con el clic central o con el menú contextual.
 */
export default function BarraPestanas({ pestanas, activa, onElegir, onCerrar, onMover, opcionesDe }) {
    const lista = useRef(null);
    const menu = useMenuContextual();
    const arrastrada = useRef(null);

    // Con muchas pestañas la activa puede quedar fuera de la vista.
    useEffect(() => {
        lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [activa, pestanas.length]);

    const alTeclear = (e, indice) => {
        const clave = pestanas[indice]?.clave;
        if (e.key === 'ArrowRight') {
            e.preventDefault();
            onElegir(pestanas[Math.min(indice + 1, pestanas.length - 1)].clave);
        } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onElegir(pestanas[Math.max(indice - 1, 0)].clave);
        } else if (e.key === 'Home') {
            e.preventDefault();
            onElegir(pestanas[0].clave);
        } else if (e.key === 'End') {
            e.preventDefault();
            onElegir(pestanas[pestanas.length - 1].clave);
        } else if ((e.key === 'Delete' || e.key === 'Backspace') && pestanas.length > 1) {
            e.preventDefault();
            onCerrar(clave);
        }
    };

    return (
        <>
            <div
                ref={lista}
                role="tablist"
                aria-label="Pestañas de trabajo"
                className="flex items-end gap-0 overflow-x-auto px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
                {pestanas.map((pestana, indice) => (
                    <Pestana
                        key={pestana.clave}
                        pestana={pestana}
                        indice={indice}
                        activa={pestana.clave === activa}
                        cerrable={pestanas.length > 1}
                        onElegir={() => onElegir(pestana.clave)}
                        onCerrar={() => onCerrar(pestana.clave)}
                        onMenu={(e) => menu.abrir(e, pestana.clave)}
                        onTeclear={(e) => alTeclear(e, indice)}
                        onArrastrar={(clave) => {
                            arrastrada.current = clave;
                        }}
                        onSoltar={(destino) => {
                            if (arrastrada.current) onMover(arrastrada.current, destino);
                            arrastrada.current = null;
                        }}
                    />
                ))}
            </div>

            {menu.estado && (
                <MenuContextual
                    x={menu.estado.x}
                    y={menu.estado.y}
                    opciones={opcionesDe(menu.estado.dato)}
                    onCerrar={menu.cerrar}
                />
            )}
        </>
    );
}
