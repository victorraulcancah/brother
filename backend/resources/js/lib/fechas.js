/**
 * La fecha de hoy como YYYY-MM-DD en la hora local. Con `toISOString` (UTC), de
 * noche saldría el día siguiente: un documento quedaría mal fechado.
 */
export const hoy = () => new Date().toLocaleDateString('en-CA');
