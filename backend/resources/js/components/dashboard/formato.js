/** Cómo se escriben las cifras y los días del Escritorio. */

export const money = (n) =>
    new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(Number(n) || 0);

export const num = (n) => new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format(Number(n) || 0);

/** Para los ejes, donde la cifra entera no cabe: 12 500 → "12,5 mil". */
export const compacto = (n) =>
    new Intl.NumberFormat('es-PE', { notation: 'compact', maximumFractionDigits: 1 }).format(Number(n) || 0);

/** Cómo se escribe cada tipo de cifra que manda el servidor. */
export const formatos = {
    dinero: money,
    numero: num,
    porcentaje: (n) => `${num(n)} %`,
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

/** El día `n` días después de una fecha YYYY-MM-DD. */
const sumarDias = (fecha, n) => {
    const [anio, mes, dia] = fecha.split('-').map(Number);
    return new Date(anio, mes - 1, dia + n).toLocaleDateString('en-CA');
};

/** Filas con `fecha` guardadas por su día. */
const porFecha = (filas) => new Map((filas ?? []).map((f) => [String(f.fecha).slice(0, 10), f]));

/**
 * Recorre los días del periodo sumando lo que `leer(fecha, indice)` da de cada
 * uno (los días sin nada van en cero). A partir de tres meses agrupa por mes.
 */
function porPeriodo(rango, leer) {
    const porMes = rango.dias > 92;
    const puntos = new Map();

    for (let i = 0; i < rango.dias; i += 1) {
        const fecha = sumarDias(rango.desde, i);
        const [anio, mes, dia] = fecha.split('-').map(Number);
        const clave = porMes ? fecha.slice(0, 7) : fecha;
        const punto = puntos.get(clave) ?? {
            etiqueta: porMes ? `${MESES[mes - 1]} ${String(anio).slice(2)}` : `${dia} ${MESES[mes - 1]}`,
        };
        Object.entries(leer(fecha, i)).forEach(([campo, valor]) => {
            punto[campo] = (punto[campo] ?? 0) + valor;
        });
        puntos.set(clave, punto);
    }

    return [...puntos.values()];
}

/** Filas {fecha, ...campos} repartidas en todos los días del periodo. */
export function serieDeCampos(rango, filas, campos) {
    const de = porFecha(filas);

    return porPeriodo(rango, (fecha) =>
        Object.fromEntries(campos.map((campo) => [campo, de.get(fecha)?.[campo] ?? 0])),
    );
}

/** Las ventas del periodo y las del anterior, alineadas día a día. */
export function serieDeVentas(rango, actual, anterior) {
    const deEste = porFecha(actual);
    const deAntes = porFecha(anterior?.ventas_por_dia);

    return porPeriodo(rango, (fecha, i) => ({
        total: deEste.get(fecha)?.total ?? 0,
        anterior: anterior ? (deAntes.get(sumarDias(anterior.desde, i))?.total ?? 0) : 0,
    }));
}

/** Boletas y facturas emitidas en cada día del periodo. */
export function serieDeComprobantes(rango, filas) {
    const de = porFecha(filas);

    return porPeriodo(rango, (fecha) => ({
        boletas: de.get(fecha)?.boletas ?? 0,
        facturas: de.get(fecha)?.facturas ?? 0,
    }));
}

/** Lo vendido y lo comprado en cada día del periodo. */
export function serieDeVentasYCompras(rango, ventas, compras) {
    const vendido = porFecha(ventas);
    const comprado = porFecha(compras);

    return porPeriodo(rango, (fecha) => ({
        ventas: vendido.get(fecha)?.total ?? 0,
        compras: comprado.get(fecha)?.total ?? 0,
    }));
}

/** Cuánto cambió algo respecto al periodo anterior, en %. Null si no hay con qué comparar. */
export const variacion = (actual, anterior) =>
    Number(anterior) > 0 ? ((Number(actual) - Number(anterior)) / Number(anterior)) * 100 : null;
