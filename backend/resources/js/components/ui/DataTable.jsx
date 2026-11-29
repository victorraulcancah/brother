import { useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowDown,
    ArrowUp,
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight,
    ChevronsUpDown,
    Columns3,
    Funnel,
    Inbox,
    Search,
    X,
} from 'lucide-react';
import useDebounce from '../../hooks/useDebounce';
import { cn } from './cn';
import Spinner from './Spinner';

function ToolbarButton({ label, children, onClick }) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={label}
            title={label}
            className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-500 transition hover:bg-gray-100 hover:text-gray-900"
        >
            {children}
        </button>
    );
}

function Dropdown({ open, onClose, children, align = 'right', width = 'w-64' }) {
    const ref = useRef(null);

    useEffect(() => {
        const handler = (e) => {
            if (ref.current && !ref.current.contains(e.target)) {
                onClose();
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [onClose]);

    if (!open) return null;

    return (
        <div
            ref={ref}
            style={{ animation: 'dropdown-in 0.15s ease-out' }}
            className={cn(
                'absolute z-50 mt-1 rounded-lg border border-edge bg-white p-2 shadow-xl',
                width,
                align === 'right' ? 'right-0' : 'left-0',
            )}
        >
            {children}
        </div>
    );
}

const colador = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

/** Valor por el que se ordena una celda: el declarado o el de la fila. */
function valorDe(row, col) {
    return col.getSortValue ? col.getSortValue(row) : row[col.key];
}

function comparar(a, b) {
    if (a == null && b == null) return 0;
    if (a == null) return 1;
    if (b == null) return -1;
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return colador.compare(String(a), String(b));
}

/** Números de página con puntos suspensivos cuando hay muchas. */
function numerosDePagina(total, actual) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    if (actual <= 4) return [1, 2, 3, 4, 5, '...', total];
    if (actual >= total - 3) {
        return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
    }
    return [1, '...', actual - 1, actual, actual + 1, '...', total];
}

export default function DataTable({
    columns,
    rows = [],
    keyField = 'id',
    searchable = true,
    searchPlaceholder = 'Buscar...',
    filterable = false,
    filters = null,
    filterCount = 0,
    toggleableColumns = true,
    loading = false,
    emptyMessage = 'No hay registros para mostrar',
    onRowClick = null,
    /** (row) => string — clases extra por fila, p. ej. para marcar la seleccionada. */
    rowClassName = null,
    maxHeight = '60vh',
    /** Alto fijo: la tabla lo mantiene aunque haya pocas filas. */
    height = null,
    /** Filas más bajas (menos padding vertical). */
    dense = false,
    /** Numera las filas (útil para listados largos). */
    numbered = false,
    /** Pagina en el cliente. Por defecto sí, salvo en tablas de alto fijo. */
    paginated,
    /** Filas por página iniciales. */
    pageSize = 15,
    /** Permite cambiar cuántas filas se ven por página. */
    pageSizeOptions = [10, 15, 25, 50, 100],
}) {
    const [search, setSearch] = useState('');
    const debouncedSearch = useDebounce(search, 300);
    const [hiddenColumns, setHiddenColumns] = useState({});
    const [filterOpen, setFilterOpen] = useState(false);
    const [columnsOpen, setColumnsOpen] = useState(false);
    const [orden, setOrden] = useState({ key: null, dir: 'asc' });
    const [page, setPage] = useState(1);
    const [porPagina, setPorPagina] = useState(pageSize);

    // En las tablas de alto fijo (modales) no se pagina: se desplazan.
    const pagina = paginated ?? !height;

    const visibleColumns = useMemo(
        () => columns.filter((col) => !hiddenColumns[col.key]),
        [columns, hiddenColumns],
    );

    const filteredRows = useMemo(() => {
        if (!debouncedSearch.trim()) return rows;
        const q = debouncedSearch.trim().toLowerCase();
        return rows.filter((row) =>
            visibleColumns.some((col) => {
                if (col.searchable === false || col.type === 'actions') return false;
                const value = col.getSearchValue ? col.getSearchValue(row) : row[col.key];
                return value != null && String(value).toLowerCase().includes(q);
            }),
        );
    }, [rows, debouncedSearch, visibleColumns]);

    const sortedRows = useMemo(() => {
        if (!orden.key) return filteredRows;
        const col = visibleColumns.find((c) => c.key === orden.key);
        if (!col) return filteredRows;
        const factor = orden.dir === 'asc' ? 1 : -1;
        return [...filteredRows].sort((a, b) => factor * comparar(valorDe(a, col), valorDe(b, col)));
    }, [filteredRows, orden, visibleColumns]);

    const total = sortedRows.length;
    const totalPaginas = Math.max(1, Math.ceil(total / porPagina));
    const paginaActual = Math.min(page, totalPaginas);
    const desde = pagina ? (paginaActual - 1) * porPagina : 0;
    const visibles = pagina ? sortedRows.slice(desde, desde + porPagina) : sortedRows;

    // Al buscar, reordenar o cambiar el tamaño de página se vuelve a la primera.
    useEffect(() => {
        setPage(1);
    }, [debouncedSearch, orden.key, orden.dir, porPagina]);

    const ordenar = (col) => {
        if (col.sortable === false || col.type === 'actions') return;
        setOrden((prev) => {
            if (prev.key !== col.key) return { key: col.key, dir: 'asc' };
            return { key: col.key, dir: prev.dir === 'asc' ? 'desc' : 'asc' };
        });
    };

    const toggleColumn = (key) => {
        setHiddenColumns((prev) => {
            const next = { ...prev };
            if (next[key]) {
                delete next[key];
            } else {
                next[key] = true;
            }
            return next;
        });
    };

    const resetColumns = () => setHiddenColumns({});

    const isActionsColumn = (col) => col.type === 'actions';

    // Ancho real de la barra de scroll (para reservar el hueco en el encabezado y que
    // el encabezado fijo quede alineado con el cuerpo desplazable).
    const [scrollbarW, setScrollbarW] = useState(0);
    useEffect(() => {
        const el = document.createElement('div');
        el.style.cssText = 'overflow:scroll;position:absolute;top:-9999px;width:100px;height:100px';
        document.body.appendChild(el);
        setScrollbarW(el.offsetWidth - el.clientWidth);
        document.body.removeChild(el);
    }, []);

    // Solo se reserva el hueco de la barra cuando el cuerpo realmente tiene
    // scroll; si no, quedaba una franja blanca a la derecha.
    const bodyRef = useRef(null);
    const [hasScroll, setHasScroll] = useState(false);
    useEffect(() => {
        const el = bodyRef.current;
        if (!el) return;
        const check = () => setHasScroll(el.scrollHeight > el.clientHeight + 1);
        check();
        const ro = new ResizeObserver(check);
        ro.observe(el);
        return () => ro.disconnect();
    });
    const gutter = pagina ? 0 : hasScroll ? scrollbarW : 0;

    // Ancho por columna (para alinear encabezado y cuerpo con table-fixed).
    const colWidth = (col) =>
        col.width ?? (col.type === 'actions' ? '120px' : col.key === 'id' ? '72px' : undefined);

    /**
     * Ancho mínimo que necesita la tabla. Sin esto, con muchas columnas el
     * table-fixed las comprime y las últimas quedan fuera del contenedor.
     * Las columnas sin ancho declarado reservan un mínimo razonable.
     */
    const minTableWidth = visibleColumns.reduce((acc, col) => {
        const w = colWidth(col);
        const px = typeof w === 'string' && w.endsWith('px') ? parseFloat(w) : 170;
        return acc + (Number.isFinite(px) ? px : 170);
    }, numbered ? 56 : 0);

    const numeroDe = (indice) => (pagina ? desde + indice + 1 : indice + 1);

    // Sin barra de herramientas el encabezado es lo primero: se redondea arriba.
    const sinBarra = !(searchable || filterable || toggleableColumns);

    // El tamaño actual siempre aparece, aunque no venga en las opciones.
    const opcionesPagina = [...new Set([...pageSizeOptions, porPagina])].sort((a, b) => a - b);

    const iconoOrden = (col) => {
        if (orden.key !== col.key) return <ChevronsUpDown size={13} className="opacity-50" />;
        return orden.dir === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />;
    };

    const celdaEncabezado = (col) => (
        <button
            type="button"
            onClick={() => ordenar(col)}
            disabled={col.sortable === false || isActionsColumn(col)}
            className={cn(
                'flex w-full items-center gap-1.5 text-left',
                col.align === 'right' && 'justify-end text-right',
                col.sortable !== false && !isActionsColumn(col) && 'cursor-pointer',
            )}
        >
            <span className="truncate">{col.label}</span>
            {col.sortable !== false && !isActionsColumn(col) && iconoOrden(col)}
        </button>
    );

    return (
        <div className="relative rounded-lg border border-edge bg-white shadow-sm">
            {(searchable || filterable || toggleableColumns) && (
                <div className="flex flex-wrap items-center gap-2 border-b border-edge px-3 py-2.5 sm:px-4">
                    <p className="mr-auto hidden text-xs font-medium text-gray-500 sm:block">
                        {total} {total === 1 ? 'registro' : 'registros'}
                    </p>

                    {searchable && (
                        <div className="relative w-full sm:w-64">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder={searchPlaceholder}
                                className="block w-full rounded-lg border-0 bg-white py-2 pl-9 pr-9 text-sm text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-primary-600"
                            />
                            {search && (
                                <button
                                    type="button"
                                    onClick={() => setSearch('')}
                                    aria-label="Limpiar búsqueda"
                                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-gray-600"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            )}
                        </div>
                    )}

                    {(filterable || toggleableColumns) && (
                        <div className="flex items-center gap-1">
                            {filterable && (
                                <div className="relative">
                                    <ToolbarButton
                                        label="Filtros"
                                        onClick={() => {
                                            setFilterOpen((v) => !v);
                                            setColumnsOpen(false);
                                        }}
                                    >
                                        <Funnel className="h-4 w-4" />
                                        {filterCount > 0 && (
                                            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary-600 text-[10px] font-bold text-white">
                                                {filterCount}
                                            </span>
                                        )}
                                    </ToolbarButton>
                                    <Dropdown
                                        open={filterOpen}
                                        onClose={() => setFilterOpen(false)}
                                        width="w-80"
                                    >
                                        <p className="px-2 pb-2 pt-0.5 text-xs font-semibold uppercase tracking-wider text-gray-500">
                                            Filtros
                                        </p>
                                        <div className="max-h-96 overflow-y-auto px-2 pb-1">
                                            {filters}
                                        </div>
                                    </Dropdown>
                                </div>
                            )}

                            {toggleableColumns && (
                                <div className="relative">
                                    <ToolbarButton
                                        label="Alternar columnas"
                                        onClick={() => {
                                            setColumnsOpen((v) => !v);
                                            setFilterOpen(false);
                                        }}
                                    >
                                        <Columns3 className="h-4 w-4" />
                                    </ToolbarButton>
                                    <Dropdown
                                        open={columnsOpen}
                                        onClose={() => setColumnsOpen(false)}
                                    >
                                        <div className="flex items-center justify-between px-2 pb-1 pt-0.5">
                                            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                                                Columnas
                                            </p>
                                            {Object.keys(hiddenColumns).length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={resetColumns}
                                                    className="text-xs font-medium text-red-600 hover:text-red-700"
                                                >
                                                    Restablecer
                                                </button>
                                            )}
                                        </div>
                                        {columns
                                            .filter((col) => col.type !== 'actions')
                                            .map((col) => (
                                                <label
                                                    key={col.key}
                                                    className="flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={!hiddenColumns[col.key]}
                                                        onChange={() => toggleColumn(col.key)}
                                                        className="h-4 w-4 rounded border-gray-300 accent-primary-600"
                                                    />
                                                    {col.label}
                                                </label>
                                            ))}
                                    </Dropdown>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            <div>
                {loading ? (
                    <div className="flex items-center justify-center py-16">
                        <Spinner size="lg" className="text-primary-600" />
                    </div>
                ) : (
                    <>
                        {/* Scroll horizontal común: encabezado y cuerpo se desplazan juntos. */}
                        <div className="hidden overflow-x-auto md:block">
                            <div style={{ minWidth: minTableWidth }}>
                                {/* Encabezado fijo (fuera del scroll vertical). Reserva el hueco de la
                                    barra y lo pinta del mismo color para que no quede un espacio en blanco. */}
                                <div
                                    className={cn(
                                        'bg-gradient-to-r from-primary-700 via-primary-600 to-primary-500',
                                        sinBarra && 'rounded-t-lg',
                                    )}
                                    style={{ paddingRight: gutter }}
                                >
                                    <table className="w-full table-fixed text-left text-sm">
                                        <colgroup>
                                            {numbered && <col style={{ width: '56px' }} />}
                                            {visibleColumns.map((col) => (
                                                <col key={col.key} style={{ width: colWidth(col) }} />
                                            ))}
                                        </colgroup>
                                        <thead>
                                            <tr className="text-white">
                                                {numbered && (
                                                    <th
                                                        scope="col"
                                                        className={cn(
                                                            'px-3 text-center text-xs font-semibold uppercase tracking-wide',
                                                            dense ? 'py-2' : 'py-3',
                                                        )}
                                                    >
                                                        #
                                                    </th>
                                                )}
                                                {visibleColumns.map((col) => (
                                                    <th
                                                        key={col.key}
                                                        scope="col"
                                                        className={cn(
                                                            'px-4 text-xs font-semibold uppercase tracking-wide',
                                                            dense ? 'py-2' : 'py-3',
                                                            col.align === 'right' && 'text-right',
                                                            col.headerClassName,
                                                        )}
                                                    >
                                                        {celdaEncabezado(col)}
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                    </table>
                                </div>
                                {/* Cuerpo desplazable: la barra de scroll aparece solo aquí. */}
                                <div
                                    ref={bodyRef}
                                    className="overflow-y-auto"
                                    style={{
                                        height: height ?? undefined,
                                        // Al paginar no se limita el alto: la página entera
                                        // se desplaza y se ven las filas de la página.
                                        maxHeight: pagina ? undefined : (height ?? maxHeight),
                                    }}
                                >
                                    <table className="w-full table-fixed text-left text-sm">
                                        <colgroup>
                                            {numbered && <col style={{ width: '56px' }} />}
                                            {visibleColumns.map((col) => (
                                                <col key={col.key} style={{ width: colWidth(col) }} />
                                            ))}
                                        </colgroup>
                                        <tbody className="divide-y divide-gray-100">
                                            {visibles.length === 0 && (
                                                <tr>
                                                    <td
                                                        colSpan={visibleColumns.length + (numbered ? 1 : 0)}
                                                        className="px-4 py-14 text-center"
                                                    >
                                                        <Inbox
                                                            size={30}
                                                            className="mx-auto mb-2 text-gray-300"
                                                        />
                                                        <p className="text-sm font-medium text-gray-500">
                                                            {emptyMessage}
                                                        </p>
                                                        {debouncedSearch && (
                                                            <p className="mt-1 text-xs text-gray-400">
                                                                Prueba con otra búsqueda.
                                                            </p>
                                                        )}
                                                    </td>
                                                </tr>
                                            )}
                                            {visibles.map((row, index) => (
                                                <tr
                                                    key={row[keyField] ?? index}
                                                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                                                    className={cn(
                                                        'transition',
                                                        onRowClick
                                                            ? 'cursor-pointer hover:bg-primary-50/60'
                                                            : 'hover:bg-gray-50',
                                                        rowClassName?.(row),
                                                    )}
                                                >
                                                    {numbered && (
                                                        <td
                                                            className={cn(
                                                                'px-3 text-center align-middle text-xs font-medium tabular-nums text-gray-400',
                                                                dense ? 'py-2' : 'py-3',
                                                            )}
                                                        >
                                                            {numeroDe(index)}
                                                        </td>
                                                    )}
                                                    {visibleColumns.map((col) => (
                                                        <td
                                                            key={col.key}
                                                            className={cn(
                                                                // overflow-hidden: con table-fixed, un contenido largo
                                                                // se montaba sobre la columna siguiente.
                                                                'overflow-hidden px-4 align-middle text-gray-700',
                                                                dense ? 'py-2' : 'py-3',
                                                                col.align === 'right' && 'text-right',
                                                            )}
                                                        >
                                                            {isActionsColumn(col) ? (
                                                                col.render ? (
                                                                    col.render(row)
                                                                ) : (
                                                                    <span className="flex items-center justify-end gap-1">
                                                                        {col.actions?.(row)}
                                                                    </span>
                                                                )
                                                            ) : col.render ? (
                                                                col.render(row)
                                                            ) : (
                                                                row[col.key]
                                                            )}
                                                        </td>
                                                    ))}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>

                        {/* Sin alto máximo ni scroll propio: en celular las tarjetas crecen con la
                            página. Una caja con scroll interno cortaba la última tarjeta y dejaba
                            un hueco vacío debajo. */}
                        <div className="space-y-3 bg-gray-50 p-3 md:hidden">
                            {visibles.length === 0 && (
                                <div className="px-4 py-12 text-center">
                                    <Inbox size={28} className="mx-auto mb-2 text-gray-300" />
                                    <p className="text-sm font-medium text-gray-500">{emptyMessage}</p>
                                </div>
                            )}
                            {visibles.map((row, index) => {
                                // La tarjeta se titula con la columna marcada o, si no,
                                // con la primera que no sea el id ni las acciones.
                                const titleCol =
                                    columns.find((c) => c.mobileTitle) ??
                                    columns.find(
                                        (c) =>
                                            c.type !== 'actions' &&
                                            c.key !== 'id' &&
                                            !hiddenColumns[c.key],
                                    ) ??
                                    columns[0];
                                const title = titleCol?.render
                                    ? titleCol.render(row)
                                    : row[titleCol?.key];
                                const bodyCols = columns.filter((col) => {
                                    if (col === titleCol || hiddenColumns[col.key]) return false;
                                    if (col.type === 'actions') return false;
                                    return true;
                                });
                                const actionsCol = columns.find(isActionsColumn);

                                return (
                                    <div
                                        key={row[keyField] ?? index}
                                        onClick={onRowClick ? () => onRowClick(row) : undefined}
                                        className={cn(
                                            'rounded-xl border border-edge bg-white p-4 shadow-sm',
                                            onRowClick && 'cursor-pointer',
                                            rowClassName?.(row),
                                        )}
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="flex min-w-0 items-start gap-2.5">
                                                {numbered && (
                                                    <span className="mt-0.5 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-primary-50 px-1.5 text-[11px] font-semibold tabular-nums text-primary-700">
                                                        {numeroDe(index)}
                                                    </span>
                                                )}
                                                <div className="min-w-0">
                                                    <div className="text-sm font-semibold text-warm-900">
                                                        {title}
                                                    </div>
                                                </div>
                                            </div>
                                            {actionsCol && (
                                                <div
                                                    className="flex shrink-0 items-center gap-1"
                                                    onClick={(e) => e.stopPropagation()}
                                                >
                                                    {actionsCol.actions?.(row)}
                                                </div>
                                            )}
                                        </div>
                                        {bodyCols.length > 0 && (
                                            <dl className="mt-2 space-y-1">
                                                {bodyCols.map((col) => (
                                                    <div
                                                        key={col.key}
                                                        className="flex items-center justify-between gap-3 text-sm"
                                                    >
                                                        <dt className="shrink-0 text-xs text-gray-500">
                                                            {col.label}
                                                        </dt>
                                                        <dd className="min-w-0 truncate text-right text-gray-800">
                                                            {col.render
                                                                ? col.render(row)
                                                                : row[col.key]}
                                                        </dd>
                                                    </div>
                                                ))}
                                            </dl>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </>
                )}
            </div>

            {pagina && !loading && total > 0 && (
                <div className="flex flex-col items-center justify-between gap-3 border-t border-edge px-3 py-2.5 text-xs text-gray-500 sm:flex-row sm:px-4">
                    <div className="flex items-center gap-3">
                        <span>
                            Mostrando{' '}
                            <span className="font-semibold text-gray-700">
                                {desde + 1}–{Math.min(desde + porPagina, total)}
                            </span>{' '}
                            de <span className="font-semibold text-gray-700">{total}</span>
                        </span>

                        {pageSizeOptions.length > 0 && (
                            <label className="hidden items-center gap-1.5 sm:flex">
                                <span>Filas:</span>
                                <select
                                    value={porPagina}
                                    onChange={(e) => setPorPagina(Number(e.target.value))}
                                    className="rounded-md border border-edge bg-white py-1 pl-2 pr-6 text-xs text-gray-700 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                                >
                                    {opcionesPagina.map((n) => (
                                        <option key={n} value={n}>
                                            {n}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        )}
                    </div>

                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => setPage(1)}
                            disabled={paginaActual === 1}
                            aria-label="Primera página"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <ChevronsLeft size={15} />
                        </button>
                        <button
                            type="button"
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                            disabled={paginaActual === 1}
                            aria-label="Página anterior"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <ChevronLeft size={15} />
                        </button>

                        {numerosDePagina(totalPaginas, paginaActual).map((n, i) =>
                            n === '...' ? (
                                <span key={`puntos-${i}`} className="px-1 text-gray-400">
                                    …
                                </span>
                            ) : (
                                <button
                                    key={n}
                                    type="button"
                                    onClick={() => setPage(n)}
                                    aria-current={n === paginaActual ? 'page' : undefined}
                                    className={cn(
                                        'inline-flex h-7 min-w-7 items-center justify-center rounded-md px-1.5 text-xs font-medium transition',
                                        n === paginaActual
                                            ? 'bg-primary-600 text-white shadow-sm'
                                            : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
                                    )}
                                >
                                    {n}
                                </button>
                            ),
                        )}

                        <button
                            type="button"
                            onClick={() => setPage((p) => Math.min(totalPaginas, p + 1))}
                            disabled={paginaActual === totalPaginas}
                            aria-label="Página siguiente"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <ChevronRight size={15} />
                        </button>
                        <button
                            type="button"
                            onClick={() => setPage(totalPaginas)}
                            disabled={paginaActual === totalPaginas}
                            aria-label="Última página"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <ChevronsRight size={15} />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
