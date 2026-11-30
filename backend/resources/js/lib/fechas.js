/**
 * La fecha de hoy como YYYY-MM-DD en la hora local. Con `toISOString` (UTC), de
 * noche saldría el día siguiente: un documento quedaría mal fechado.
 */
export const hoy = () => new Date().toLocaleDateString('en-CA');

/** El día (YYYY-MM-DD, hora local) de una fecha que llega del servidor. */
export const diaDe = (valor) => {
    const texto = String(valor ?? '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) return texto;
    const fecha = new Date(texto);
    return Number.isNaN(fecha.getTime()) ? '' : fecha.toLocaleDateString('en-CA');
};

export const esHoy = (valor) => diaDe(valor) === hoy();

export const esDeEsteMes = (valor) => diaDe(valor).slice(0, 7) === hoy().slice(0, 7);
