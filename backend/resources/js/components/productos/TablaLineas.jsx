import { Trash2 } from 'lucide-react';
import { DataTable, Input, Select } from '../ui';
import { claseAccion } from '../ui/acciones';
import { money, num, presentacionesDe } from './lineas';

/**
 * Las líneas de un documento, editables en la propia tabla.
 *
 *   onUnidad   — si falta, la unidad solo se lee
 *   precio     — PRECIO_VENTA, PRECIO_ORDEN, COSTO_COMPRA, o null (sin precio ni subtotal)
 *   disponible — (linea) => cuánto hay en su unidad; si falta no sale la columna
 *   errorDe    — (linea) => aviso bajo la cantidad
 */
export default function TablaLineas({
    items,
    productoDe,
    onCantidad,
    onQuitar,
    onUnidad,
    precio = null,
    onPrecio,
    disponible,
    errorDe,
}) {
    const presentacionDe = (item) =>
        presentacionesDe(productoDe(item.producto_id)).find(
            (p) => String(p.id) === String(item.producto_presentacion_id),
        );

    const columnas = [
        {
            key: 'producto',
            label: 'Producto',
            mobileTitle: true,
            render: ({ item }) => {
                const producto = productoDe(item.producto_id);
                return (
                    <span className="block min-w-0 leading-tight">
                        <span className="block truncate font-semibold text-warm-900" title={producto?.nombre}>
                            {producto?.nombre ?? '—'}
                        </span>
                        <span className="block truncate text-xs text-warm-500">{producto?.codigo}</span>
                    </span>
                );
            },
        },
        {
            key: 'unidad',
            label: 'Unidad',
            width: '115px',
            render: ({ item, indice }) =>
                onUnidad ? (
                    <Select
                        aria-label="Unidad"
                        value={item.producto_presentacion_id}
                        onChange={(e) => onUnidad(indice, e.target.value)}
                        options={presentacionesDe(productoDe(item.producto_id)).map((p) => ({
                            value: String(p.id),
                            label: p.nombre,
                        }))}
                        className="min-w-20 px-2 py-1"
                    />
                ) : (
                    (presentacionDe(item)?.nombre ?? '—')
                ),
        },
        disponible && {
            key: 'disponible',
            label: 'Disp.',
            width: '65px',
            align: 'right',
            render: ({ item }) => {
                const cantidad = disponible(item);
                return cantidad == null ? '—' : num(cantidad);
            },
        },
        {
            key: 'cantidad',
            label: 'Cant.',
            width: '90px',
            render: ({ item, indice }) => (
                <Input
                    type="number"
                    min="0"
                    step="any"
                    aria-label="Cantidad"
                    value={item.cantidad}
                    onChange={(e) => onCantidad(indice, e.target.value)}
                    error={errorDe?.(item)}
                    className="min-w-14 px-2 py-1 text-right"
                />
            ),
        },
        precio && {
            key: 'precio',
            label: precio.label,
            width: '95px',
            render: ({ item, indice }) => (
                <Input
                    type="number"
                    min="0"
                    step="any"
                    aria-label={precio.label}
                    value={item[precio.linea]}
                    onChange={(e) => onPrecio(indice, e.target.value)}
                    className="min-w-16 px-2 py-1 text-right"
                />
            ),
        },
        precio && {
            key: 'subtotal',
            label: 'Subtotal',
            width: '95px',
            align: 'right',
            render: ({ item }) => (
                <span className="font-semibold text-primary-700">
                    {money((Number(item.cantidad) || 0) * (Number(item[precio.linea]) || 0))}
                </span>
            ),
        },
    ]
        .filter(Boolean)
        // Son líneas que se están escribiendo: ordenarlas o filtrarlas las movería bajo el cursor.
        .map((columna) => ({ ...columna, sortable: false, searchable: false }));

    // No es una columna de tipo `actions`: esa no baja de 100px y aquí solo va un botón.
    columnas.push({
        key: 'quitar',
        label: '',
        width: '56px',
        sortable: false,
        searchable: false,
        render: ({ indice }) => (
            <button
                type="button"
                onClick={() => onQuitar(indice)}
                title="Quitar"
                aria-label="Quitar"
                className={claseAccion('eliminar')}
            >
                <Trash2 />
            </button>
        ),
    });

    return (
        <DataTable
            columns={columnas}
            rows={items.map((item, indice) => ({ item, indice }))}
            searchable={false}
            filterable={false}
            toggleableColumns={false}
            paginated={false}
            numbered
            emptyMessage="Agrega productos con el buscador de arriba."
        />
    );
}
