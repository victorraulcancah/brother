import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useToast } from '../../lib/toast';
import ProductoPickerModal from '../ProductoPickerModal';
import { Button, Input, SearchSelect, Select } from '../ui';
import { enPresentacion, num, presentacionesDe } from './lineas';

const VACIO = { productoId: '', presentacionId: '', cantidad: '', precio: '' };

/**
 * Alta de productos de un documento: buscador (con su búsqueda avanzada),
 * descripción, stock, unidad, cantidad y precio. Es el mismo en ventas, pedidos,
 * compras, órdenes, ajustes, traslados y préstamos.
 *
 *   productos — los que se pueden elegir en este documento
 *   stock     — { [productoId]: cantidad en unidad base }
 *   precio    — PRECIO_VENTA, PRECIO_ORDEN, COSTO_COMPRA, o null si no lleva
 *   lineas    — las ya agregadas, para avisar cuando una se acumula
 *   onAgregar — ([{ producto, presentacion, cantidad, precio? }], 'panel' | 'buscador')
 *               devolver false rechaza el alta y deja el panel como estaba
 */
export default function AgregarProductoPanel({
    productos,
    stock = {},
    stockLabel = 'Stock',
    precio = null,
    lineas = [],
    vacio = 'Ningún producto coincide',
    onAgregar,
}) {
    const toast = useToast();
    const [linea, setLinea] = useState(VACIO);
    const [buscador, setBuscador] = useState({ open: false, query: '' });

    const producto = productos.find((p) => String(p.id) === linea.productoId) ?? null;
    const presentaciones = presentacionesDe(producto);
    const presentacion = presentaciones.find((p) => String(p.id) === linea.presentacionId) ?? null;

    const precioDe = (elegida) => (precio ? String(Number(elegida?.[precio.presentacion]) || 0) : '');
    const cambiar = (cambios) => setLinea((previa) => ({ ...previa, ...cambios }));

    const elegirProducto = (productoId) => {
        const elegido = productos.find((p) => String(p.id) === String(productoId));
        if (!elegido) {
            setLinea(VACIO);
            return;
        }
        const inicial = presentacionesDe(elegido)[0];
        setLinea({
            productoId: String(elegido.id),
            presentacionId: inicial ? String(inicial.id) : '',
            cantidad: '1',
            precio: precioDe(inicial),
        });
    };

    const elegirUnidad = (presentacionId) =>
        cambiar({
            presentacionId,
            precio: precioDe(presentaciones.find((p) => String(p.id) === presentacionId)),
        });

    const agregar = () => {
        if (!producto) return toast.error('Busca y elige un producto.');
        if (!presentacion) return toast.error('Este producto no tiene unidades de medida.');
        const cantidad = Number(linea.cantidad) || 0;
        if (cantidad <= 0) return toast.error('La cantidad debe ser mayor a 0.');

        const repetida = lineas.some((it) => String(it.producto_presentacion_id) === String(presentacion.id));
        const nueva = { producto, presentacion, cantidad, ...(precio ? { precio: linea.precio || '0' } : {}) };
        if (onAgregar([nueva], 'panel') === false) return undefined;

        if (repetida) toast.success('Se sumó la cantidad al producto ya agregado.');
        setLinea(VACIO);
        return undefined;
    };

    /** Lo marcado en el buscador avanzado entra directo, con su unidad y cantidad. */
    const agregarDesdeBuscador = (elegidas) => {
        const utiles = elegidas.filter((e) => e.presentacion && e.cantidad > 0);
        if (utiles.length === 0 || onAgregar(utiles, 'buscador') === false) return;
        toast.success(utiles.length === 1 ? 'Producto agregado.' : `${utiles.length} productos agregados.`);
        setLinea(VACIO);
    };

    const conEnter = (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        agregar();
    };

    return (
        <div className="flex flex-col gap-4">
            <SearchSelect
                label="Buscar producto"
                destacado
                value={linea.productoId}
                onChange={elegirProducto}
                options={productos.map((p) => ({
                    value: String(p.id),
                    label: p.nombre,
                    detalle: [p.codigo, p.marca?.nombre].filter(Boolean).join(' · '),
                    keywords: `${p.codigo ?? ''} ${p.codigo_barras ?? ''}`,
                }))}
                placeholder="Nombre o código..."
                emptyText={vacio}
                searchTitle="Búsqueda avanzada"
                onSearch={(query) => setBuscador({ open: true, query })}
            />

            <Input
                label="Descripción"
                value={producto?.descripcion || producto?.nombre || ''}
                placeholder="—"
                disabled
            />

            <div className={`grid grid-cols-2 gap-3 ${precio ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
                <Input
                    label={stockLabel}
                    value={
                        producto && presentacion
                            ? `${num(enPresentacion(stock[String(producto.id)], presentacion))} ${presentacion.nombre}`
                            : ''
                    }
                    placeholder="—"
                    disabled
                />
                <Select
                    label="Unidad"
                    value={linea.presentacionId}
                    disabled={!producto}
                    onChange={(e) => elegirUnidad(e.target.value)}
                    options={
                        producto
                            ? presentaciones.map((p) => ({ value: String(p.id), label: p.nombre }))
                            : [{ value: '', label: '—' }]
                    }
                />
                <Input
                    label="Cantidad"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0"
                    value={linea.cantidad}
                    disabled={!producto}
                    onChange={(e) => cambiar({ cantidad: e.target.value })}
                    onKeyDown={conEnter}
                />
                {precio && (
                    <Input
                        label={precio.label}
                        type="number"
                        min="0"
                        step="any"
                        placeholder="0.00"
                        value={linea.precio}
                        disabled={!producto}
                        onChange={(e) => cambiar({ precio: e.target.value })}
                        onKeyDown={conEnter}
                    />
                )}
            </div>

            <Button
                type="button"
                size="sm"
                className="self-start"
                disabled={!producto || !linea.cantidad}
                onClick={agregar}
            >
                <Plus className="h-4 w-4" /> Agregar producto
            </Button>

            <ProductoPickerModal
                open={buscador.open}
                onClose={() => setBuscador((previo) => ({ ...previo, open: false }))}
                onSelect={agregarDesdeBuscador}
                initialQuery={buscador.query}
                productos={productos}
                stockPorProducto={stock}
                campoPrecio={precio?.presentacion}
            />
        </div>
    );
}
