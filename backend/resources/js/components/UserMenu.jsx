import { useEffect, useRef, useState } from 'react';
import {
    Check,
    ChevronDown,
    ChevronsUpDown,
    LogOut,
    PanelBottom,
    PanelLeft,
    PanelRight,
    PanelTop,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { cn } from './ui';

const FORMATOS = [
    { id: 'lateral', etiqueta: 'Menú lateral', icono: PanelLeft },
    { id: 'barra', etiqueta: 'Barra inferior', icono: PanelBottom },
    { id: 'superior', etiqueta: 'Barra superior', icono: PanelTop },
];

const LADOS = [
    { id: 'izquierda', etiqueta: 'Izquierda', icono: PanelLeft },
    { id: 'derecha', etiqueta: 'Derecha', icono: PanelRight },
];

function Avatar({ user, size = 'md' }) {
    const initials = (user?.name ?? '?')
        .split(' ')
        .map((p) => p[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

    return (
        <div
            className={cn(
                'flex shrink-0 items-center justify-center rounded-full bg-primary-600 font-semibold text-white',
                size === 'md' ? 'h-9 w-9 text-xs' : 'h-8 w-8 text-[10px]',
            )}
        >
            {initials}
        </div>
    );
}

/**
 * Menú del usuario. `variant="topbar"` es la versión de la barra superior (junto a la
 * campana): botón en forma de píldora y menú que se abre hacia abajo. La variante por
 * defecto es la del pie del menú lateral.
 */
export default function UserMenu({ compact = false, variant = 'sidebar', formato, onFormato, lado, onLado }) {
    const { user, logout } = useAuth();
    const [open, setOpen] = useState(false);
    const menuRef = useRef(null);

    useEffect(() => {
        const handler = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    if (variant === 'topbar') {
        return (
            <div ref={menuRef} className="relative">
                <button
                    onClick={() => setOpen((v) => !v)}
                    aria-haspopup="menu"
                    aria-expanded={open}
                    aria-label={`Menú de ${user?.name ?? 'usuario'}`}
                    className="flex h-10 items-center gap-2.5 rounded-full border border-edge bg-white p-0.5 shadow-sm transition hover:bg-primary-50 lg:pr-3"
                >
                    <Avatar user={user} size="md" />
                    {/* Con poco ancho solo se ve la inicial: el nombre y el correo no caben. */}
                    <span className="hidden min-w-0 text-left lg:block">
                        <span className="block max-w-[11rem] truncate text-[13px] font-semibold leading-tight text-gray-900">
                            {user?.name}
                        </span>
                        <span className="block max-w-[11rem] truncate text-[11px] leading-tight text-gray-500">
                            {user?.email}
                        </span>
                    </span>
                    <ChevronDown className="hidden h-4 w-4 shrink-0 text-gray-400 lg:block" />
                </button>

                {open && (
                    <div
                        role="menu"
                        className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-xl border border-edge bg-white shadow-lg"
                    >
                        <div className="border-b border-edge bg-gray-50 px-4 py-3">
                            <p className="truncate text-sm font-medium text-gray-900">{user?.name}</p>
                            <p className="truncate text-xs text-gray-500">{user?.email}</p>
                        </div>

                        {formato && onFormato && (
                            <div className="border-b border-edge py-1">
                                <p className="px-4 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                                    Navegación
                                </p>
                                {FORMATOS.map((f) => (
                                    <button
                                        key={f.id}
                                        type="button"
                                        role="menuitemradio"
                                        aria-checked={formato === f.id}
                                        onClick={() => {
                                            onFormato(f.id);
                                            setOpen(false);
                                        }}
                                        className={cn(
                                            'flex w-full items-center gap-2 px-4 py-2 text-left text-sm hover:bg-gray-50',
                                            formato === f.id
                                                ? 'font-semibold text-primary-700'
                                                : 'text-gray-900',
                                        )}
                                    >
                                        <f.icono
                                            size={16}
                                            className={formato === f.id ? 'text-primary-600' : 'text-gray-400'}
                                        />
                                        <span className="flex-1">{f.etiqueta}</span>
                                        {formato === f.id && <Check size={15} className="text-primary-600" />}
                                    </button>
                                ))}

                                {formato === 'lateral' && lado && onLado && (
                                    <div className="mt-1 border-t border-edge pt-1">
                                        <p className="px-4 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                                            Lado del menú
                                        </p>
                                        <div className="flex gap-1 px-3 pb-1">
                                            {LADOS.map((l) => (
                                                <button
                                                    key={l.id}
                                                    type="button"
                                                    role="menuitemradio"
                                                    aria-checked={lado === l.id}
                                                    onClick={() => {
                                                        onLado(l.id);
                                                        setOpen(false);
                                                    }}
                                                    className={cn(
                                                        'flex flex-1 items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors',
                                                        lado === l.id
                                                            ? 'border-primary-300 bg-primary-50 text-primary-700'
                                                            : 'border-edge text-gray-500 hover:bg-gray-50 hover:text-gray-900',
                                                    )}
                                                >
                                                    <l.icono size={14} />
                                                    {l.etiqueta}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="p-1.5">
                            <button
                                role="menuitem"
                                onClick={logout}
                                className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50"
                            >
                                <LogOut className="h-4 w-4" />
                                Cerrar sesión
                            </button>
                        </div>
                    </div>
                )}
            </div>
        );
    }

    return (
        <div ref={menuRef} className="relative">
            <button
                onClick={() => setOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={open}
                title={compact ? user?.name : undefined}
                className={cn(
                    'flex w-full items-center rounded-lg transition hover:bg-gray-100',
                    compact ? 'justify-center p-1.5' : 'gap-3 px-2 py-2 text-left',
                )}
            >
                <Avatar user={user} size={compact ? 'sm' : 'md'} />
                {!compact && (
                    <>
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-gray-900">
                                {user?.name}
                            </span>
                            <span className="block truncate text-xs text-gray-500">
                                {user?.email}
                            </span>
                        </span>
                        <ChevronsUpDown className="h-4 w-4 shrink-0 text-gray-400" />
                    </>
                )}
            </button>

            {open && (
                <div
                    role="menu"
                    className={cn(
                        'absolute bottom-full z-50 mb-2 overflow-hidden rounded-lg border border-edge bg-white shadow-lg',
                        compact ? 'left-0 w-56' : 'left-0 right-0',
                    )}
                >
                    <div className="border-b border-edge bg-gray-50 px-4 py-3">
                        <p className="truncate text-sm font-medium text-gray-900">{user?.name}</p>
                        <p className="truncate text-xs text-gray-500">{user?.email}</p>
                    </div>
                    <div className="p-1.5">
                        <button
                            role="menuitem"
                            onClick={logout}
                            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50"
                        >
                            <LogOut className="h-4 w-4" />
                            Cerrar sesión
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
