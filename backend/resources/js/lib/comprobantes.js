import api from './api';
import { hoy } from './fechas';

/** Cómo se muestra el estado de un comprobante frente a SUNAT. */
export const ESTADOS_SUNAT = {
    pendiente: { label: 'Por enviar', variant: 'amber' },
    enviando: { label: 'Enviando', variant: 'blue' },
    aceptado: { label: 'Aceptado', variant: 'green' },
    observado: { label: 'Con observaciones', variant: 'green' },
    rechazado: { label: 'Rechazado', variant: 'red' },
    error: { label: 'Error de envío', variant: 'red' },
    anulado: { label: 'Anulado', variant: 'gray' },
};

/** Baja todavía sin respuesta definitiva de SUNAT. */
export const bajaEnCurso = (c) => ['pendiente', 'enviando', 'en_proceso', 'error'].includes(c.ultima_baja?.estado);

/** Aceptado y dentro del plazo; lo demás lo comprueba el servidor. */
export const puedeDarBaja = (c) => estaAceptado(c) && !bajaEnCurso(c) && Boolean(c.baja_hasta) && c.baja_hasta >= hoy();

/** El aviso que corresponde a cómo quedó una baja. */
export function avisoDeBaja(baja) {
    if (baja.estado === 'aceptada') return { tipo: 'success', texto: `Baja ${baja.identificador} aceptada por SUNAT.` };
    if (baja.estado === 'en_proceso') {
        return { tipo: 'info', texto: `SUNAT está procesando la baja ${baja.identificador}: consúltala en un momento.` };
    }
    return { tipo: 'error', texto: `SUNAT: ${baja.sunat_mensaje ?? 'no se pudo comunicar la baja.'}` };
}

export const estaAceptado = (c) => c.estado === 'aceptado' || c.estado === 'observado';
export const sePuedeEnviar = (c) => c.estado === 'pendiente' || c.estado === 'error';

/** Envía a SUNAT y devuelve el aviso que corresponde a la respuesta. */
export async function enviarASunat(comprobante) {
    const { data } = await api.post(`/comprobantes/${comprobante.id}/enviar`);
    const ok = estaAceptado(data);

    return {
        ok,
        mensaje: ok
            ? `${data.tipo_nombre} ${data.documento} aceptada por SUNAT.`
            : `SUNAT: ${data.sunat_mensaje ?? 'no se pudo enviar el comprobante.'}`,
    };
}

/** Baja el XML firmado o el CDR; va con el token, por eso no es un enlace. */
export async function descargarArchivo(comprobante, tipo) {
    const { data } = await api.get(`/comprobantes/${comprobante.id}/${tipo}`, { responseType: 'blob' });
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = tipo === 'xml' ? `${comprobante.nombre_archivo}.xml` : `R-${comprobante.nombre_archivo}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}
