import api from './api';

/** Cómo se muestra el estado de una guía frente a SUNAT. */
export const ESTADOS_GUIA = {
    pendiente: { label: 'Por enviar', variant: 'amber' },
    enviando: { label: 'Enviando', variant: 'blue' },
    en_proceso: { label: 'En proceso SUNAT', variant: 'blue' },
    aceptado: { label: 'Aceptada', variant: 'green' },
    observado: { label: 'Con observaciones', variant: 'green' },
    rechazado: { label: 'Rechazada', variant: 'red' },
    error: { label: 'Error de envío', variant: 'red' },
};

export const MODALIDADES = [
    { value: '02', label: 'Transporte privado' },
    { value: '01', label: 'Transporte público' },
];

export const sePuedeEnviarGuia = (g) => g.estado === 'pendiente' || g.estado === 'error';
export const esperaRespuesta = (g) => g.estado === 'en_proceso' || g.estado === 'enviando';

/** El aviso que corresponde a cómo quedó una guía tras enviarla o consultarla. */
export function avisoDeGuia(g) {
    if (g.estado === 'aceptado' || g.estado === 'observado') return { tipo: 'success', texto: `Guía ${g.documento} aceptada por SUNAT.` };
    if (esperaRespuesta(g)) return { tipo: 'info', texto: `SUNAT está procesando la guía ${g.documento}: consúltala en un momento.` };
    return { tipo: 'error', texto: `SUNAT: ${g.sunat_mensaje ?? 'no se pudo enviar la guía.'}` };
}

/** Baja el XML firmado o la constancia (CDR) de una guía. */
export async function descargarDeGuia(guia, tipo) {
    const { data } = await api.get(`/guias-remision/${guia.id}/${tipo}`, { responseType: 'blob' });
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = tipo === 'xml' ? `${guia.nombre_archivo}.xml` : `R-${guia.nombre_archivo}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}

let ubigeos = null;

/** Los distritos del Perú como opciones de búsqueda (se piden una sola vez). */
export async function opcionesUbigeo() {
    ubigeos ??= api.get('/ubigeos').then(({ data }) =>
        data.map((u) => ({
            value: u.codigo,
            label: `${u.distrito}, ${u.provincia}`,
            detalle: `${u.departamento} · ${u.codigo}`,
            keywords: `${u.codigo} ${u.departamento}`,
        })),
    );
    try {
        return await ubigeos;
    } catch (e) {
        ubigeos = null;
        throw e;
    }
}
