import { useEffect, useMemo, useRef, useState } from 'react';
import { PackageSearch, Plus, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { enPresentacion, money, num, presentacionesDe } from './productos/lineas';
import { Button, Modal, SearchSelect, Select, cn } from './ui';

/** Minúsculas y sin tildes, para que "nunez" encuentre "Nuñez". */
const normalize = (texto) =>
    String(texto ?? '')
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase();

const FILTROS_VACIOS = {
    texto: '',
    categoria: '',
    subCategoria: '',
    marca: '',
    subMarca: '',
    stockEstado: '',
    stockHasta: '',
};

const ESTADO_STOCK_OPTIONS = [
    { value: 'sin', label: 'Sin stock (0)' },
    { value: 'con', label: 'Con stock' },
    { value: 'bajo', label: 'Bajo el mínimo' },
    { value: 'sobre', label: 'Sobre el máximo' },
];

const CAMPO =
    'block rounded-md border-0 py-2 text-sm text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-primary-600';

/** Opciones únicas para un filtro, a partir de una relación de los productos. */
const opcionesDe = (productos, clave) => {
    const mapa = new Map();
    productos.forEach((p) => {
        const rel = p[clave];
        if (rel?.id != null) mapa.set(String(rel.id), rel.nombre);
    });
    return [...mapa.entries()]
        .map(([value, label]) => ({ value, label }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es'));
};

/**
 * Búsqueda avanzada de productos: se marcan varios, cada uno con su unidad y
 * cantidad, y se agregan todos juntos.
 *
 *   onSelect    — ([{ producto, presentacion, cantidad }, …])
 *   campoPrecio — qué precio de la presentación mostrar (ninguno si falta)
 */
export default function ProductoPickerModal({
    open,
    onClose,
    onSelect,
    initialQuery = '',
    productos = [],
    stockPorProducto = {},
    campoPrecio,
}) {
    const [filtros, setFiltros] = useState(FILTROS_VACIOS);
    /** Plegados al abrir: la lista es a lo que se viene. */
    const [verFiltros, setVerFiltros] = useState(false);
    /** Unidad elegida por fila: { [productoId]: presentacionId } */
    const [unidades, setUnidades] = useState({});
    /** Marcados: { [productoId]: true } */
    const [marcados, setMarcados] = useState({});
    /** Cantidad escrita por fila: { [productoId]: '3' } */
    const [cantidades, setCantidades] = useState({});
    const inputRef = useRef(null);

    // Cada apertura arranca con el texto que traiga el panel y el foco en el buscador.
    useEffect(() => {
        if (!open) return undefined;
        setFiltros({ ...FILTROS_VACIOS, texto: initialQuery });
        setVerFiltros(false);
        setUnidades({});
        setMarcados({});
        setCantidades({});
        const espera = setTimeout(() => inputRef.current?.focus(), 50);
        return () => clearTimeout(espera);
    }, [open, initialQuery]);

    const setFiltro = (patch) => setFiltros((prev) => ({ ...prev, ...patch }));

    const categorias = useMemo(() => opcionesDe(productos, 'categoria'), [productos]);
    const marcas = useMemo(() => opcionesDe(productos, 'marca'), [productos]);

    // Sub-categoría y sub-marca se acotan a lo elegido en su filtro padre.
    const subCategorias = useMemo(
        () =>
            opcionesDe(
                filtros.categoria
                    ? productos.filter((p) => String(p.categoria?.id) === filtros.categoria)
                    : productos,
                'sub_categoria',
            ),
        [productos, filtros.categoria],
    );

    const subMarcas = useMemo(
        () =>
            opcionesDe(
                filtros.marca ? productos.filter((p) => String(p.marca?.id) === filtros.marca) : productos,
                'sub_marca',
            ),
        [productos, filtros.marca],
    );

    /** Unidad activa de una fila (la elegida o la primera disponible). */
    const unidadDe = (producto) => {
        const presentaciones = presentacionesDe(producto);
        const id = unidades[String(producto.id)] ?? String(presentaciones[0]?.id ?? '');
        return presentaciones.find((p) => String(p.id) === String(id)) ?? null;
    };

    const resultados = useMemo(() => {
        const q = normalize(filtros.texto);

        return productos.filter((p) => {
            if (filtros.categoria && String(p.categoria?.id) !== filtros.categoria) return false;
            if (filtros.subCategoria && String(p.sub_categoria?.id) !== filtros.subCategoria) return false;
            if (filtros.marca && String(p.marca?.id) !== filtros.marca) return false;
            if (filtros.subMarca && String(p.sub_marca?.id) !== filtros.subMarca) return false;

            if (filtros.stockEstado || filtros.stockHasta !== '') {
                const stock = Number(stockPorProducto[String(p.id)] ?? 0);
                const minimo = Number(p.stock_minimo) || 0;
                const maximo = Number(p.stock_maximo) || 0;

                // "Bajo/sobre" solo aplican si el producto tiene ese umbral definido.
                if (filtros.stockEstado === 'sin' && stock > 0) return false;
                if (filtros.stockEstado === 'con' && stock <= 0) return false;
                if (filtros.stockEstado === 'bajo' && !(minimo > 0 && stock < minimo)) return false;
                if (filtros.stockEstado === 'sobre' && !(maximo > 0 && stock > maximo)) return false;

                // "Stock hasta 10" = de 10 hacia abajo, incluyendo 0.
                if (filtros.stockHasta !== '' && stock > Number(filtros.stockHasta)) return false;
            }

            if (!q) return true;

            return normalize(
                [
                    p.nombre,
                    p.codigo,
                    p.codigo_barras,
                    p.descripcion,
                    p.marca?.nombre,
                    p.sub_marca?.nombre,
                    p.categoria?.nombre,
                    p.sub_categoria?.nombre,
                ]
                    .filter(Boolean)
                    .join(' '),
            ).includes(q);
        });
    }, [productos, filtros, stockPorProducto]);

    /** Los del panel plegado: el texto no cuenta, que ya se ve escrito. */
    const filtrosPuestos = Object.entries(filtros).filter(([clave, valor]) => clave !== 'texto' && valor).length;

    // Contra `productos` (no `resultados`) para que lo marcado no se pierda al filtrar.
    const seleccionados = Object.keys(marcados)
        .map((id) => productos.find((p) => String(p.id) === id))
        .filter(Boolean)
        .map((producto) => ({
            producto,
            presentacion: unidadDe(producto),
            cantidad: Number(cantidades[String(producto.id)] ?? 1) || 0,
        }));

    const alternar = (producto) => {
        if (presentacionesDe(producto).length === 0) return;
        setMarcados((prev) => {
            const id = String(producto.id);
            const next = { ...prev };
            if (next[id]) delete next[id];
            else next[id] = true;
            return next;
        });
    };

    const confirmar = () => {
        const utiles = seleccionados.filter((s) => s.cantidad > 0);
        if (utiles.length === 0) return;
        onSelect?.(utiles);
        onClose?.();
    };

    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Buscar producto"
            size="xl"
            footer={
                <>
                    <Button variant="secondary" onClick={onClose}>
                        Cerrar
                    </Button>
                    <Button onClick={confirmar} disabled={seleccionados.length === 0}>
                        <Plus className="h-4 w-4" />
                        Agregar{seleccionados.length > 0 ? ` (${seleccionados.length})` : ''}
                    </Button>
                </>
            }
        >
            <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary-600" />
                        <input
                            ref={inputRef}
                            type="text"
                            value={filtros.texto}
                            onChange={(e) => setFiltro({ texto: e.target.value })}
                            placeholder="Nombre, código, marca..."
                            aria-label="Buscar"
                            className={cn(CAMPO, 'w-full pl-9 pr-3')}
                        />
                    </div>
                    <button
                        type="button"
                        onClick={() => setVerFiltros((v) => !v)}
                        aria-label="Filtros"
                        aria-expanded={verFiltros}
                        className={cn(
                            'relative grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-md border transition',
                            verFiltros || filtrosPuestos > 0
                                ? 'border-primary-600 bg-primary-50 text-primary-700'
                                : 'border-gray-300 bg-white text-gray-500 hover:text-gray-800',
                        )}
                    >
                        <SlidersHorizontal className="h-4 w-4" />
                        {filtrosPuestos > 0 && (
                            <span className="absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary-600 px-1 text-[10px] font-bold text-white">
                                {filtrosPuestos}
                            </span>
                        )}
                    </button>
                </div>

                {verFiltros && (
                    <div className="flex flex-col gap-3 rounded-lg border border-edge bg-gray-50 p-3">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <SearchSelect
                                label="Categoría"
                                value={filtros.categoria}
                                // Cambiar de categoría invalida la sub-categoría elegida.
                                onChange={(v) => setFiltro({ categoria: v, subCategoria: '' })}
                                options={categorias}
                                placeholder="Todas las categorías"
                                emptyText="Sin coincidencias"
                                className="bg-white"
                            />
                            <SearchSelect
                                label="Sub-categoría"
                                value={filtros.subCategoria}
                                onChange={(v) => setFiltro({ subCategoria: v })}
                                options={subCategorias}
                                placeholder="Todas las sub-categorías"
                                emptyText="Sin coincidencias"
                                className="bg-white"
                            />
                            <SearchSelect
                                label="Marca"
                                value={filtros.marca}
                                onChange={(v) => setFiltro({ marca: v, subMarca: '' })}
                                options={marcas}
                                placeholder="Todas las marcas"
                                emptyText="Sin coincidencias"
                                className="bg-white"
                            />
                            <SearchSelect
                                label="Sub-marca"
                                value={filtros.subMarca}
                                onChange={(v) => setFiltro({ subMarca: v })}
                                options={subMarcas}
                                placeholder="Todas las sub-marcas"
                                emptyText="Sin coincidencias"
                                className="bg-white"
                            />
                            <SearchSelect
                                label="Stock"
                                value={filtros.stockEstado}
                                onChange={(v) => setFiltro({ stockEstado: v })}
                                options={ESTADO_STOCK_OPTIONS}
                                placeholder="Todo el stock"
                                emptyText="Sin coincidencias"
                                className="bg-white"
                            />
                            <div>
                                <label className="mb-1 block text-sm font-medium text-gray-700">Stock hasta</label>
                                <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={filtros.stockHasta}
                                    onChange={(e) => setFiltro({ stockHasta: e.target.value })}
                                    placeholder="Ej. 10 (de 10 a 0)"
                                    className={cn(CAMPO, 'w-full px-3')}
                                />
                            </div>
                        </div>

                        {filtrosPuestos > 0 && (
                            <button
                                type="button"
                                onClick={() => setFiltros({ ...FILTROS_VACIOS, texto: filtros.texto })}
                                className="inline-flex cursor-pointer items-center gap-1.5 self-end text-xs font-semibold text-primary-600 transition hover:text-primary-700"
                            >
                                <RotateCcw className="h-3.5 w-3.5" /> Limpiar filtros
                            </button>
                        )}
                    </div>
                )}

                <div className="flex items-center justify-between text-xs">
                    <span className="text-warm-500">
                        {resultados.length} {resultados.length === 1 ? 'producto' : 'productos'}
                    </span>
                    {seleccionados.length > 0 && (
                        <span className="font-semibold text-primary-700">
                            {seleccionados.length} {seleccionados.length === 1 ? 'seleccionado' : 'seleccionados'}
                        </span>
                    )}
                </div>

                {resultados.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 py-14 text-center">
                        <PackageSearch className="h-8 w-8 text-warm-500" />
                        <p className="text-sm text-warm-500">Ningún producto coincide con la búsqueda.</p>
                    </div>
                ) : (
                    <div className="flex max-h-[22rem] flex-col gap-2 overflow-y-auto overflow-x-hidden p-0.5">
                        {resultados.map((producto) => {
                            const id = String(producto.id);
                            const presentaciones = presentacionesDe(producto);
                            const sinUnidades = presentaciones.length === 0;
                            const presentacion = unidadDe(producto);
                            const marcado = Boolean(marcados[id]);
                            const stock = Number(stockPorProducto[id]) || 0;

                            return (
                                <div
                                    key={id}
                                    onClick={() => alternar(producto)}
                                    className={cn(
                                        'shrink-0 rounded-lg border px-3 py-2.5 transition',
                                        marcado
                                            ? 'border-primary-600 bg-primary-50'
                                            : 'border-edge bg-white hover:border-gray-300',
                                        sinUnidades ? 'opacity-60' : 'cursor-pointer',
                                    )}
                                >
                                    <div className="flex flex-wrap items-center gap-3">
                                        <input
                                            type="checkbox"
                                            checked={marcado}
                                            disabled={sinUnidades}
                                            onChange={() => alternar(producto)}
                                            onClick={(e) => e.stopPropagation()}
                                            aria-label={`Seleccionar ${producto.nombre}`}
                                            className="h-4 w-4 shrink-0 cursor-pointer accent-primary-600"
                                        />

                                        <span className="min-w-0 flex-1 basis-40">
                                            <span className="block truncate text-sm font-semibold text-warm-900">
                                                {producto.nombre}
                                            </span>
                                            <span className="block truncate text-xs text-warm-500">
                                                {[producto.codigo, producto.marca?.nombre, producto.categoria?.nombre]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </span>
                                        </span>

                                        {sinUnidades ? (
                                            <span className="text-xs font-medium text-red-600">Sin unidades</span>
                                        ) : (
                                            // Cada opción muestra el stock convertido a esa unidad, que es
                                            // además la que lleva la línea.
                                            <div
                                                className="flex w-44 shrink-0 flex-col gap-0.5"
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                <Select
                                                    aria-label={`Unidad de ${producto.nombre}`}
                                                    value={presentacion ? String(presentacion.id) : ''}
                                                    onChange={(e) =>
                                                        setUnidades((prev) => ({ ...prev, [id]: e.target.value }))
                                                    }
                                                    options={presentaciones.map((p) => ({
                                                        value: String(p.id),
                                                        label: `${p.nombre} (hay ${num(enPresentacion(stock, p))})`,
                                                    }))}
                                                    className={cn('py-1', stock <= 0 && 'text-red-700')}
                                                />
                                                <span className="flex justify-between gap-2 text-[11px]">
                                                    <span className="font-medium text-red-600">
                                                        {stock <= 0 ? 'Sin stock' : ''}
                                                    </span>
                                                    {campoPrecio && (
                                                        <span className="font-semibold text-primary-700">
                                                            {money(presentacion?.[campoPrecio])}
                                                        </span>
                                                    )}
                                                </span>
                                            </div>
                                        )}
                                    </div>

                                    {marcado && (
                                        <label
                                            className="mt-2 flex items-center gap-2 pl-7 text-xs font-medium text-warm-500"
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            Cantidad
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={cantidades[id] ?? '1'}
                                                onChange={(e) =>
                                                    setCantidades((prev) => ({ ...prev, [id]: e.target.value }))
                                                }
                                                aria-label={`Cantidad de ${producto.nombre}`}
                                                className={cn(CAMPO, 'w-24 px-2 py-1 text-center')}
                                            />
                                        </label>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </Modal>
    );
}
