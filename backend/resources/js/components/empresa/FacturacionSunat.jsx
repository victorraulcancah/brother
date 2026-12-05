import { useCallback, useEffect, useState } from 'react';
import { FlaskConical, Save, ShieldCheck } from 'lucide-react';
import api from '../../lib/api';
import { useToast } from '../../lib/toast';
import { Alert, Button, cn, Input, Spinner } from '../ui';

const MODOS = [
    {
        id: 'beta',
        nombre: 'Modo pruebas',
        icono: FlaskConical,
        ayuda: 'Se envía al servidor de pruebas de SUNAT, sin valor legal. Solo necesita el certificado y el ubigeo: el usuario de pruebas lo pone el sistema.',
    },
    {
        id: 'produccion',
        nombre: 'Producción',
        icono: ShieldCheck,
        ayuda: 'Los comprobantes tienen valor legal. Necesita tu certificado, el ubigeo y el usuario y la clave SOL.',
    },
];

const Seccion = ({ titulo, children }) => (
    <section className="rounded-xl border border-edge p-4">
        <h2 className="mb-3 text-xs font-bold uppercase tracking-wide text-warm-500">{titulo}</h2>
        {children}
    </section>
);

const fecha = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—');

/** Firma electrónica y datos de SUNAT con los que se emiten los comprobantes. */
export default function FacturacionSunat() {
    const toast = useToast();
    const [datos, setDatos] = useState(null);
    const [form, setForm] = useState(null);
    const [certificado, setCertificado] = useState(null);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState(null);

    const cargarEn = useCallback((respuesta) => {
        setDatos(respuesta);
        setForm({
            entorno: respuesta.entorno,
            ubigeo: respuesta.ubigeo ?? '',
            usuario_sol: respuesta.usuario_sol ?? '',
            clave_sol: '',
            gre_client_id: respuesta.gre_client_id ?? '',
            gre_client_secret: '',
            certificado_clave: '',
            series: respuesta.series.map((s) => ({ ...s, numero_actual: String(s.numero_actual) })),
        });
        setCertificado(null);
    }, []);

    useEffect(() => {
        api.get('/facturacion/configuracion')
            .then((res) => cargarEn(res.data))
            .catch((err) => setError(err.response?.data?.message ?? 'No se pudo cargar la configuración.'));
    }, [cargarEn]);

    if (error) return <Alert variant="error">{error}</Alert>;
    if (!form) {
        return (
            <div className="flex justify-center py-12">
                <Spinner size="lg" className="text-primary-600" />
            </div>
        );
    }

    const cambiar = (campo) => (e) => setForm((prev) => ({ ...prev, [campo]: e.target.value }));
    const cambiarSerie = (tipo, cambio) =>
        setForm((prev) => ({ ...prev, series: prev.series.map((s) => (s.tipo === tipo ? { ...s, ...cambio } : s)) }));
    const modo = MODOS.find((m) => m.id === form.entorno);

    const guardar = async (e) => {
        e.preventDefault();
        const cuerpo = new FormData();
        ['entorno', 'ubigeo', 'usuario_sol', 'clave_sol', 'gre_client_id', 'gre_client_secret', 'certificado_clave'].forEach((campo) =>
            cuerpo.append(campo, form[campo]),
        );
        if (certificado) cuerpo.append('certificado', certificado);
        form.series.forEach((s, i) => {
            cuerpo.append(`series[${i}][tipo]`, s.tipo);
            cuerpo.append(`series[${i}][serie]`, s.serie);
            cuerpo.append(`series[${i}][numero_actual]`, s.numero_actual || 0);
        });

        setGuardando(true);
        try {
            const res = await api.post('/facturacion/configuracion', cuerpo, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            cargarEn(res.data);
            toast.success('Datos de SUNAT guardados.');
        } catch (err) {
            toast.error(err.response?.data?.message ?? 'No se pudo guardar la configuración.');
        } finally {
            setGuardando(false);
        }
    };

    return (
        <form onSubmit={guardar} className="space-y-4">
            {datos.pendientes.length > 0 && (
                <Alert variant="warning">
                    Para emitir en {datos.entorno === 'produccion' ? 'producción' : 'modo pruebas'} falta:{' '}
                    {datos.pendientes.join(', ')}.
                </Alert>
            )}
            {datos.advertencias.map((a) => (
                <Alert key={a} variant="info">{a}</Alert>
            ))}

            <Seccion titulo="Modo de trabajo">
                <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Modo de trabajo">
                    {MODOS.map((m) => (
                        <button
                            key={m.id}
                            type="button"
                            role="radio"
                            aria-checked={form.entorno === m.id}
                            onClick={() => setForm((prev) => ({ ...prev, entorno: m.id }))}
                            className={cn(
                                'flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-3 text-sm font-semibold transition',
                                form.entorno === m.id
                                    ? 'border-primary-600 bg-primary-50 text-primary-700 ring-1 ring-primary-600'
                                    : 'border-edge text-gray-500 hover:bg-gray-50',
                            )}
                        >
                            <m.icono className="h-4 w-4" />
                            {m.nombre}
                        </button>
                    ))}
                </div>
                <p className="mt-2 text-xs text-warm-500">{modo.ayuda}</p>
                {form.entorno !== datos.entorno && (
                    <p className="mt-1 text-xs font-semibold text-amber-600">El cambio de modo se aplica al guardar.</p>
                )}
            </Seccion>

            <Seccion titulo="Firma electrónica (certificado digital)">
                <p className="mb-3 text-sm text-warm-900">
                    {datos.certificado
                        ? `${datos.certificado.titular ?? 'Certificado cargado'}${
                              datos.certificado.rucs ? ` · RUC ${datos.certificado.rucs}` : ''
                          } · vence ${fecha(datos.certificado.vence)}`
                        : 'Todavía no se ha subido la firma electrónica.'}
                </p>
                <div className="grid gap-4 md:grid-cols-2">
                    <label className="block text-sm font-medium text-gray-700">
                        {datos.certificado ? 'Reemplazar archivo (.pfx, .p12 o .pem)' : 'Subir archivo (.pfx, .p12 o .pem)'}
                        <input
                            // Al guardar se limpia el campo.
                            key={datos.certificado?.vence ?? 'nuevo'}
                            type="file"
                            accept=".pfx,.p12,.pem"
                            onChange={(e) => setCertificado(e.target.files?.[0] ?? null)}
                            className="mt-1 block w-full text-sm text-gray-600 file:mr-3 file:rounded-md file:border-0 file:bg-primary-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-700"
                        />
                    </label>
                    <Input
                        label="Contraseña de la firma (.pfx / .p12)"
                        type="password"
                        autoComplete="new-password"
                        value={form.certificado_clave}
                        onChange={cambiar('certificado_clave')}
                    />
                </div>
            </Seccion>

            <Seccion titulo="Datos de SUNAT">
                <div className="grid gap-4 md:grid-cols-3">
                    <Input
                        label="Ubigeo (6 dígitos)"
                        inputMode="numeric"
                        maxLength={6}
                        value={form.ubigeo}
                        onChange={cambiar('ubigeo')}
                    />
                    <Input label="Usuario SOL" autoComplete="off" value={form.usuario_sol} onChange={cambiar('usuario_sol')} />
                    <Input
                        label={datos.tiene_clave ? 'Clave SOL (guardada)' : 'Clave SOL'}
                        type="password"
                        autoComplete="new-password"
                        placeholder={datos.tiene_clave ? 'Escribe solo para cambiarla' : ''}
                        value={form.clave_sol}
                        onChange={cambiar('clave_sol')}
                    />
                </div>
                <p className="mt-2 text-xs text-warm-500">
                    El RUC, la razón social y la dirección salen de la pestaña Datos de la empresa. El usuario y la clave
                    SOL solo se usan en producción.
                </p>
            </Seccion>

            <Seccion titulo="Guías de remisión (API de SUNAT)">
                <div className="grid gap-4 md:grid-cols-2">
                    <Input
                        label="GRE Client ID"
                        autoComplete="off"
                        value={form.gre_client_id}
                        onChange={cambiar('gre_client_id')}
                    />
                    <Input
                        label={datos.tiene_gre_secret ? 'GRE Client Secret (guardado)' : 'GRE Client Secret'}
                        type="password"
                        autoComplete="new-password"
                        placeholder={datos.tiene_gre_secret ? 'Escribe solo para cambiarlo' : ''}
                        value={form.gre_client_secret}
                        onChange={cambiar('gre_client_secret')}
                    />
                </div>
                <p className="mt-2 text-xs text-warm-500">
                    Las guías van por la API nueva de SUNAT. El Client ID y el Client Secret se generan en SUNAT
                    Operaciones en Línea › Empresas › Credenciales de API SUNAT, y se usan junto con el usuario y la
                    clave SOL. SUNAT no tiene ambiente de pruebas para guías: en modo pruebas se generan y firman, pero
                    no se envían.
                </p>
                {datos.pendientes_guias?.length > 0 && (
                    <p className="mt-2 text-xs font-semibold text-amber-600">
                        Para enviar guías falta: {datos.pendientes_guias.join(' y ')}.
                    </p>
                )}
            </Seccion>

            <Seccion titulo="Series y último número emitido">
                <div className="grid gap-x-6 gap-y-3 lg:grid-cols-2">
                    {form.series.map((s) => (
                        <div key={s.tipo} className="grid grid-cols-[1fr_5.5rem_7rem] items-center gap-3">
                            <span className="text-sm text-warm-900">{s.nombre}</span>
                            <Input
                                aria-label={`Serie de ${s.nombre}`}
                                maxLength={4}
                                value={s.serie}
                                onChange={(e) => cambiarSerie(s.tipo, { serie: e.target.value.toUpperCase() })}
                            />
                            <Input
                                aria-label={`Último número de ${s.nombre}`}
                                type="number"
                                min="0"
                                value={s.numero_actual}
                                onChange={(e) => cambiarSerie(s.tipo, { numero_actual: e.target.value })}
                            />
                        </div>
                    ))}
                </div>
                <p className="mt-3 text-xs text-warm-500">
                    Si ya emitías comprobantes en otro sistema, escribe el último número usado antes de pasar a producción.
                </p>
            </Seccion>

            <div className="flex justify-end">
                <Button type="submit" loading={guardando}>
                    <Save className="h-4 w-4" /> Guardar datos de SUNAT
                </Button>
            </div>
        </form>
    );
}
