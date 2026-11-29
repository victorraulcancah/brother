/** Lo que comparten las líneas de producto de ventas, pedidos, compras e inventario. */

export const num = (n) => new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format(Number(n) || 0);

export const money = (n) =>
    new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(Number(n) || 0);

/**
 * Qué precio lleva cada documento: en qué campo de la línea se guarda, de qué
 * campo de la presentación sale por defecto y cómo se llama en pantalla.
 */
export const PRECIO_VENTA = { linea: 'precio_unitario', presentacion: 'precio_venta', label: 'Precio' };
export const PRECIO_ORDEN = { linea: 'precio_unitario', presentacion: 'precio_compra', label: 'Precio' };
export const COSTO_COMPRA = { linea: 'costo_unitario', presentacion: 'precio_compra', label: 'Costo' };

export const presentacionesDe = (producto) =>
    (producto?.presentaciones ?? []).filter((presentacion) => presentacion.activo !== false);

/** El stock se guarda en unidad base: esto es lo que alcanza en la presentación elegida. */
export const enPresentacion = (stockBase, presentacion) =>
    Math.floor(((Number(stockBase) || 0) / (Number(presentacion?.factor_conversion) || 1)) * 100) / 100;

/**
 * Suma lo elegido a las líneas del documento: la misma presentación no se repite,
 * se acumula. `precio` es uno de los de arriba, o null si el documento no lleva.
 */
export function sumarLineas(items, elegidas, precio = null) {
    const siguientes = [...items];

    elegidas.forEach(({ producto, presentacion, cantidad, precio: escrito }) => {
        const i = siguientes.findIndex((it) => String(it.producto_presentacion_id) === String(presentacion.id));

        if (i !== -1) {
            siguientes[i] = {
                ...siguientes[i],
                cantidad: String((Number(siguientes[i].cantidad) || 0) + cantidad),
                // Un precio escrito a mano manda; el buscador avanzado no trae precio.
                ...(precio && escrito !== undefined ? { [precio.linea]: escrito } : {}),
            };
            return;
        }

        siguientes.push({
            producto_id: String(producto.id),
            producto_presentacion_id: String(presentacion.id),
            cantidad: String(cantidad),
            ...(precio
                ? { [precio.linea]: escrito ?? String(Number(presentacion[precio.presentacion]) || 0) }
                : {}),
        });
    });

    return siguientes;
}
