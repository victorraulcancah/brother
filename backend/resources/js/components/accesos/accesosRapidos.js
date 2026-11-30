/**
 * Los botones de cabecera de cada vista que se pueden usar desde el menú, por la
 * ruta de la vista: los que crean algo o exportan.
 *
 * Las vistas no se montan hasta que se usan, así que no se les puede preguntar:
 * la lista vive aquí. Si un botón cambia de texto y no se actualiza esta lista,
 * el acceso solo abre la vista (no rompe nada).
 *
 *   etiqueta     — el texto del botón tal cual se lee en la cabecera: así se lo encuentra
 *   pestana      — si la vista tiene pestañas, el nombre de la del botón: se abre antes
 *   ir           — el botón lleva a un formulario con ruta propia: se va directo ahí
 *   mostrarVista — el botón cambia la propia vista (un formulario en la página): se va a ella
 */
export const ACCESOS_RAPIDOS = {
    '/clientes': [{ etiqueta: 'Crear cliente' }],
    '/pedidos': [{ etiqueta: 'Nuevo pedido', ir: '/pedidos/nuevo' }],
    '/notas-venta': [{ etiqueta: 'Nueva venta', ir: '/notas-venta/nueva' }],

    '/productos': [{ etiqueta: 'Crear producto' }],
    '/categorias': [{ etiqueta: 'Crear categoría' }],
    '/marcas': [
        { etiqueta: 'Crear marca', pestana: 'Marcas' },
        { etiqueta: 'Crear sub-marca', pestana: 'Sub-marcas' },
    ],
    '/unidades-medida': [{ etiqueta: 'Crear unidad' }],

    '/proveedores': [{ etiqueta: 'Crear proveedor' }],
    '/ordenes-compra': [{ etiqueta: 'Nueva orden', ir: '/ordenes-compra/nueva' }],
    '/compras': [{ etiqueta: 'Nueva compra', ir: '/compras/nueva' }],

    '/almacenes': [{ etiqueta: 'Crear almacén' }],
    '/transferencias': [
        { etiqueta: 'Nueva guía', pestana: 'Guías', mostrarVista: true },
        { etiqueta: 'Nuevo motivo', pestana: 'Motivos de traslado' },
    ],
    '/ajustes': [
        { etiqueta: 'Nuevo ajuste', pestana: 'Ajustes', mostrarVista: true },
        { etiqueta: 'Nuevo motivo', pestana: 'Motivos' },
    ],
    '/tomas-inventario': [{ etiqueta: 'Nueva toma' }],
    '/prestamos': [{ etiqueta: 'Nuevo préstamo', mostrarVista: true }],

    '/metodos-de-pago': [
        { etiqueta: 'Nuevo banco', pestana: 'Bancos' },
        { etiqueta: 'Nueva cuenta', pestana: 'Cuentas Bancarias' },
        { etiqueta: 'Nueva tarjeta', pestana: 'Tarjetas' },
        { etiqueta: 'Nueva billetera', pestana: 'Billeteras Digitales' },
    ],
    '/cajas': [{ etiqueta: 'Crear caja' }],
    '/movimientos-caja': [{ etiqueta: 'Nuevo ingreso' }, { etiqueta: 'Nuevo egreso' }],
    '/motivos-movimiento': [{ etiqueta: 'Crear motivo' }],

    '/reportes/ganancias': [{ etiqueta: 'Exportar CSV' }],
    '/reportes/utilidades': [{ etiqueta: 'Exportar CSV' }],

    '/roles': [{ etiqueta: 'Crear rol' }],
    '/usuarios': [{ etiqueta: 'Crear usuario' }],
};

/** Cuánto se espera a que la vista cargue y muestre el botón. */
const ESPERA_MAXIMA = 6000;
/** Cuánto se espera, tras pulsar, a que salga la ventana (algunas piden datos antes). */
const ESPERA_VENTANA = 2500;

const ventanasAbiertas = () => document.querySelectorAll('[role="dialog"]').length;

/**
 * Pulsa el botón de cabecera de una vista, que puede estar montada en el fondo:
 * su ventana sale igual encima de lo que se esté viendo.
 *
 * La vista puede tardar en aparecer, así que se busca en cada cuadro hasta
 * encontrar el botón habilitado o rendirse. Se busca solo dentro de esa vista
 * (data-vista) y en los botones de su cabecera (data-acciones-cabecera), para no
 * pulsar uno de otra vista o de una fila de la tabla.
 *
 * `irALaVista` se llama cuando lo que hizo el botón no se ve desde aquí: cambió
 * la propia vista en vez de abrir una ventana, o el botón no apareció.
 * Devuelve cómo cancelar la espera.
 */
export function pulsarAccesoRapido(vista, { etiqueta, pestana }, irALaVista) {
    const hasta = performance.now() + ESPERA_MAXIMA;
    const raiz = `[data-vista="${vista}"]`;
    let enSuPestana = !pestana;
    let cuadro = 0;

    const seguir = (tarea) => {
        cuadro = requestAnimationFrame(tarea);
    };

    // Si el botón desaparece sin que salga una ventana, la vista cambió y hay que
    // mostrarla. Si no pasa ni lo uno ni lo otro, fue una descarga: no hay que moverse.
    const esperarVentana = (boton, antes) => {
        const limite = performance.now() + ESPERA_VENTANA;
        const mirar = () => {
            if (ventanasAbiertas() > antes || performance.now() >= limite) return;
            if (!boton.isConnected) irALaVista();
            else seguir(mirar);
        };
        seguir(mirar);
    };

    const buscar = () => {
        if (!enSuPestana) {
            const tab = [...document.querySelectorAll(`${raiz} [role="tab"][data-pestana]`)].find(
                (t) => t.dataset.pestana === pestana,
            );
            if (tab) {
                if (tab.getAttribute('aria-selected') !== 'true') tab.click();
                enSuPestana = true;
            }
        } else {
            const boton = [...document.querySelectorAll(`${raiz} [data-acciones-cabecera] button`)].find(
                (b) => b.textContent.trim() === etiqueta,
            );
            if (boton && !boton.disabled) {
                const antes = ventanasAbiertas();
                boton.click();
                esperarVentana(boton, antes);
                return;
            }
        }
        if (performance.now() < hasta) seguir(buscar);
        else irALaVista();
    };

    seguir(buscar);
    return () => cancelAnimationFrame(cuadro);
}
