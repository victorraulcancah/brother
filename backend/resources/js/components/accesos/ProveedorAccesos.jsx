import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { sistemaDeRuta } from '../../config/navigation';
import { pulsarAccesoRapido } from './accesosRapidos';
import { AccesoRapidoContexto, VistaEnFondoContexto } from './contextos';

/**
 * Resuelve los accesos rápidos del menú: la ventana sale encima de la vista en la
 * que se está, sin salir de ella. Para eso la vista del botón se monta oculta en
 * el fondo; solo se va a ella si el botón no abre una ventana.
 *
 *   vistas — { [ruta]: elemento } con las vistas de la aplicación
 */
export default function ProveedorAccesos({ vistas, children }) {
    const { pathname } = useLocation();
    const [fondo, setFondo] = useState(null);
    const intento = useRef(0);
    /** Cancela la búsqueda de un botón en la vista del fondo. */
    const cancelar = useRef(() => {});

    // Al cambiar de vista, la del fondo ya no hace falta.
    useEffect(() => {
        cancelar.current();
        cancelar.current = () => {};
        setFondo(null);
    }, [pathname]);

    const usarAcceso = useCallback(
        (vista, acceso, abrirVista) => {
            cancelar.current();
            cancelar.current = () => {};

            // Los formularios de página completa tienen su propia dirección.
            if (acceso.ir) {
                abrirVista(acceso.ir);
                return;
            }

            const aLaVista = pathname === vista;
            const enFondo = !aLaVista && !acceso.mostrarVista;
            if (enFondo) {
                intento.current += 1;
                setFondo({ vista, intento: intento.current });
            } else if (!aLaVista) {
                abrirVista(vista);
            }

            const parar = pulsarAccesoRapido(vista, acceso, () => abrirVista(vista));
            if (enFondo) cancelar.current = parar;
        },
        [pathname],
    );

    return (
        <AccesoRapidoContexto.Provider value={usarAcceso}>
            {children}
            {fondo && (
                <VistaEnFondoContexto.Provider key={fondo.intento} value={{ sys: sistemaDeRuta(fondo.vista) }}>
                    <div hidden data-vista={fondo.vista}>
                        {vistas[fondo.vista]}
                    </div>
                </VistaEnFondoContexto.Provider>
            )}
        </AccesoRapidoContexto.Provider>
    );
}
