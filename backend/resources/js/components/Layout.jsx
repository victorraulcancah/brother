import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FileText, Home, Menu, PanelLeftOpen, PanelRightOpen } from 'lucide-react';
import { claveDeRuta, resolverRuta } from '../config/navigation';
import { useAuth } from '../lib/auth';
import { useFormatoNavegacion, useLadoNavegacion } from '../lib/formatoNavegacion';
import AlertsBell from './AlertsBell';
import BarraNavegacion from './BarraNavegacion';
import { BarraPestanas, usePestanasTrabajo } from './pestanas';
import Sidebar from './Sidebar';
import UserMenu from './UserMenu';
import { cn } from './ui';

const COLLAPSE_STORAGE = 'sidebar_collapsed';

/** Lo que la barra de pestañas necesita saber de una vista. */
function datosPestana(clave) {
    if (clave === '/dashboard') {
        return { clave, etiqueta: 'Inicio', titulo: 'Inicio', icono: Home };
    }

    const { group, item } = resolverRuta(clave);
    if (item) {
        return {
            clave,
            etiqueta: item.label,
            titulo: group ? `${group.label} › ${item.label}` : item.label,
            icono: item.icon,
        };
    }

    const nombre = clave.split('/').filter(Boolean).pop() ?? 'Vista';
    return {
        clave,
        etiqueta: nombre.charAt(0).toUpperCase() + nombre.slice(1).replace(/-/g, ' '),
        titulo: clave,
        icono: FileText,
    };
}

/**
 * Estructura de la aplicación: la navegación (menú lateral, barra inferior o
 * barra superior), la franja con logo, pestañas, alertas y cuenta, y el área
 * de trabajo.
 */
export default function Layout({ children }) {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const { user } = useAuth();
    const claveUsuario = user?.id ?? 'anon';

    const [formato, setFormato] = useFormatoNavegacion(`brava.navegacion.${claveUsuario}`);
    const [lado, setLado] = useLadoNavegacion(`brava.lado.${claveUsuario}`);

    const [collapsed, setCollapsed] = useState(() => {
        try {
            return localStorage.getItem(COLLAPSE_STORAGE) === '1';
        } catch {
            return false;
        }
    });
    const [mobileOpen, setMobileOpen] = useState(false);
    const [oculto, setOculto] = useState(false);

    const lateral = formato === 'lateral';
    const barra = formato === 'barra';
    const superior = formato === 'superior';
    const derecha = lado === 'derecha';

    // Las pestañas abiertas se recuerdan por usuario; la URL manda al llegar a una vista.
    const pestanas = usePestanasTrabajo({
        claveRuta: claveDeRuta(pathname),
        onNavegar: (clave) => navigate(clave, { replace: true }),
        claveGuardado: `brava.pestanas.${claveUsuario}`,
        maximo: 12,
        inicio: '/dashboard',
    });

    // Al cambiar de vista se cierra el panel deslizante del móvil.
    useEffect(() => {
        setMobileOpen(false);
    }, [pathname]);

    // El sider oculto solo tiene sentido en el formato lateral.
    useEffect(() => {
        if (!lateral) {
            setOculto(false);
            setMobileOpen(false);
        }
    }, [lateral]);

    const alternarCollapsed = () => {
        setCollapsed((prev) => {
            const next = !prev;
            try {
                localStorage.setItem(COLLAPSE_STORAGE, next ? '1' : '0');
            } catch {
                /* ignorar */
            }
            return next;
        });
    };

    // Entrar a una vista desde el menú abre su pestaña (o enfoca la que ya la tiene).
    const abrir = (to) => {
        const clave = claveDeRuta(to);
        if (pestanas.claves.includes(clave) || pestanas.caben) pestanas.abrir(clave);
        navigate(to);
        setMobileOpen(false);
    };

    const listaPestanas = pestanas.claves.map(datosPestana);

    const opcionesDe = (clave) => {
        const en = pestanas.claves.indexOf(clave);
        return [
            {
                etiqueta: 'Cerrar pestaña',
                onElegir: () => pestanas.cerrar(clave),
                desactivada: pestanas.claves.length <= 1,
            },
            {
                etiqueta: 'Cerrar las demás',
                onElegir: () => pestanas.cerrarOtras(clave),
                desactivada: pestanas.claves.length <= 1,
            },
            {
                etiqueta: 'Cerrar las de la derecha',
                onElegir: () => pestanas.cerrarDerecha(clave),
                desactivada: en === pestanas.claves.length - 1,
            },
        ];
    };

    const margen = lateral
        ? derecha
            ? cn('lg:pl-0', oculto ? 'lg:pr-0' : collapsed ? 'lg:pr-[72px]' : 'lg:pr-64')
            : cn('lg:pr-0', oculto ? 'lg:pl-0' : collapsed ? 'lg:pl-[72px]' : 'lg:pl-64')
        : '';

    const barraPestanas = (
        <BarraPestanas
            pestanas={listaPestanas}
            activa={pestanas.activa}
            onElegir={(clave) => navigate(clave, { replace: true })}
            onCerrar={pestanas.cerrar}
            onMover={pestanas.mover}
            opcionesDe={opcionesDe}
        />
    );

    const cuenta = (
        <UserMenu
            variant="topbar"
            formato={formato}
            onFormato={setFormato}
            lado={lado}
            onLado={setLado}
        />
    );

    return (
        <div className="min-h-screen bg-cream">
            {lateral && (
                <Sidebar
                    active={pathname}
                    onSelect={abrir}
                    collapsed={collapsed}
                    onToggleCollapsed={alternarCollapsed}
                    mobileOpen={mobileOpen}
                    onCloseMobile={() => setMobileOpen(false)}
                    oculto={oculto}
                    onOcultar={() => setOculto(true)}
                    lado={lado}
                    onLado={setLado}
                />
            )}

            {barra && (
                <BarraNavegacion colocacion="inferior" active={pathname} onSelect={abrir} />
            )}

            <div
                className={cn(
                    'flex min-h-screen flex-col transition-[padding] duration-200',
                    margen,
                )}
            >
                {superior ? (
                    <header className="sticky top-0 z-30 border-b border-edge bg-white">
                        <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-5">
                            <img
                                src="/images/brava-horizontal.png"
                                alt="BRAVA"
                                className="h-8 w-auto shrink-0 sm:h-9"
                            />
                            <BarraNavegacion
                                colocacion="superior"
                                active={pathname}
                                onSelect={abrir}
                            />
                            <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
                                <AlertsBell />
                                {cuenta}
                            </div>
                        </div>
                        <div className="bg-slate-200/70 pt-1.5 pr-3 pl-1">{barraPestanas}</div>
                    </header>
                ) : (
                    <header className="sticky top-0 z-30 bg-slate-200/70 backdrop-blur">
                        <div className="flex h-14 items-center gap-2 border-b border-edge bg-white px-3 sm:gap-3 sm:px-5">
                            {lateral && (
                                <button
                                    type="button"
                                    onClick={() => setMobileOpen(true)}
                                    aria-label="Abrir menú"
                                    className="cursor-pointer rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 lg:hidden"
                                >
                                    <Menu size={20} />
                                </button>
                            )}

                            {lateral && oculto && (
                                <button
                                    type="button"
                                    onClick={() => setOculto(false)}
                                    aria-label="Mostrar menú"
                                    title="Mostrar menú"
                                    className="hidden cursor-pointer rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 lg:inline-flex"
                                >
                                    {derecha ? <PanelRightOpen size={20} /> : <PanelLeftOpen size={20} />}
                                </button>
                            )}

                            <img
                                src="/images/brava-horizontal.png"
                                alt="BRAVA"
                                className={cn(
                                    'h-8 w-auto shrink-0 sm:h-9',
                                    lateral && !oculto && 'lg:hidden',
                                )}
                            />

                            <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
                                <AlertsBell />
                                {cuenta}
                            </div>
                        </div>
                        <div className="pt-1.5 pr-3 pl-1">{barraPestanas}</div>
                    </header>
                )}

                <main
                    className={cn(
                        'flex-1 px-4 pt-4 sm:px-6 lg:px-8',
                        barra ? 'pb-28' : 'pb-6',
                    )}
                >
                    {children}
                </main>
            </div>
        </div>
    );
}
