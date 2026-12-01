import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import api from '../../lib/api';
import { useToast } from '../../lib/toast';
import { Alert, Button, Input, Modal, Select, Spinner } from '../ui';

const money = (n, moneda = 'PEN') =>
    new Intl.NumberFormat('es-PE', { style: 'currency', currency: moneda }).format(Number(n) || 0);

const conceptoVacio = () => ({ descripcion: '', monto: '', afectacion: 'gravado' });

const lineaDe = (d) => ({
    detalle_id: d.id,
    descripcion: d.descripcion,
    maximo: Number(d.cantidad),
    incluir: false,
    cantidad: String(Number(d.cantidad)),
    precio_unitario: String(+Number(d.precio_unitario).toFixed(4)),
    producto: d.producto_presentacion_id,
});

/** Las líneas del comprobante con lo que la nota ya corregía marcado. */
function marcarCorregidas(originales, deLaNota) {
    const lineas = originales.map(lineaDe);
    deLaNota.forEach((d) => {
        const linea = lineas.find(
            (l) => !l.incluir && l.producto === d.producto_presentacion_id && l.descripcion === d.descripcion,
        );
        if (linea) {
            Object.assign(linea, {
                incluir: true,
                cantidad: String(Number(d.cantidad)),
                precio_unitario: String(+Number(d.precio_unitario).toFixed(4)),
            });
        }
    });
    return lineas;
}

/**
 * Nota de crédito (tipo '07') o de débito ('08') sobre una boleta o factura
 * aceptada; con `editar` corrige una que aún no se envió. Se monta solo mientras
 * está abierta, así arranca siempre limpia.
 */
export default function NotaElectronicaModal({ comprobante, tipo, editar, onClose, onCreada }) {
    const toast = useToast();
    const credito = tipo === '07';

    const [catalogos, setCatalogos] = useState(null);
    const [origen, setOrigen] = useState(null);
    const [lineas, setLineas] = useState([]);
    const [motivo, setMotivo] = useState('');
    const [descripcion, setDescripcion] = useState('');
    const [conceptos, setConceptos] = useState([conceptoVacio()]);
    const [guardando, setGuardando] = useState(false);

    useEffect(() => {
        let vivo = true;
        Promise.all([
            api.get('/comprobantes/catalogos'),
            api.get(`/comprobantes/${comprobante.id}`),
            editar ? api.get(`/comprobantes/${editar.id}`) : null,
        ])
            .then(([cat, det, nota]) => {
                if (!vivo) return;
                const motivos = credito ? cat.data.motivos_credito : cat.data.motivos_debito;
                const antes = nota?.data;
                setCatalogos(cat.data);
                setOrigen(det.data);
                setMotivo(antes?.motivo_codigo ?? motivos[0].codigo);
                // Si el detalle del motivo es solo su nombre, el campo queda vacío.
                const propio = antes && antes.motivo_descripcion !== motivos.find((m) => m.codigo === antes.motivo_codigo)?.nombre;
                setDescripcion(propio ? antes.motivo_descripcion : '');
                const anulaTodo = antes && cat.data.motivos_credito_totales.includes(antes.motivo_codigo);
                setLineas(
                    antes && credito && !anulaTodo
                        ? marcarCorregidas(det.data.detalles, antes.detalles)
                        : det.data.detalles.map(lineaDe),
                );
                if (antes && !credito) {
                    setConceptos(
                        antes.detalles.map((d) => ({
                            descripcion: d.descripcion,
                            monto: String(Number(d.total)),
                            afectacion: d.afectacion,
                        })),
                    );
                }
            })
            .catch(() => {
                toast.error('No se pudo cargar el comprobante.');
                onClose();
            });
        return () => {
            vivo = false;
        };
        // Solo al abrir: onClose y toast cambian en cada render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [comprobante.id]);

    const total = Boolean(catalogos) && credito && catalogos.motivos_credito_totales.includes(motivo);

    const items = credito
        ? lineas
              .filter((l) => l.incluir)
              .map((l) => ({
                  detalle_id: l.detalle_id,
                  cantidad: Number(l.cantidad) || 0,
                  precio_unitario: Number(l.precio_unitario) || 0,
              }))
        : conceptos.map((c) => ({ ...c, monto: Number(c.monto) || 0 }));

    const importe = total
        ? Number(origen.total)
        : items.reduce((acc, i) => acc + (credito ? i.cantidad * i.precio_unitario : i.monto), 0);

    const cambiarLinea = (id, cambio) =>
        setLineas((prev) => prev.map((l) => (l.detalle_id === id ? { ...l, ...cambio } : l)));
    const cambiarConcepto = (i, cambio) =>
        setConceptos((prev) => prev.map((c, n) => (n === i ? { ...c, ...cambio } : c)));

    const guardar = async () => {
        setGuardando(true);
        try {
            const cuerpo = { motivo, descripcion: descripcion.trim() || null, items: total ? [] : items };
            const { data } = editar
                ? await api.put(`/comprobantes/${editar.id}`, cuerpo)
                : await api.post(`/comprobantes/${comprobante.id}/notas`, { tipo, ...cuerpo });
            toast.success(
                editar
                    ? `${data.tipo_nombre} ${data.documento} corregida y XML generado de nuevo. Falta enviarla a SUNAT.`
                    : `${data.tipo_nombre} ${data.documento} generada. Falta enviarla a SUNAT.`,
            );
            onCreada();
        } catch (err) {
            toast.error(err.response?.data?.message ?? 'No se pudo guardar la nota.');
        } finally {
            setGuardando(false);
        }
    };

    return (
        <Modal
            open
            onClose={onClose}
            title={
                editar
                    ? `Editar ${editar.tipo_nombre.toLowerCase()} ${editar.documento}`
                    : `${credito ? 'Nota de crédito' : 'Nota de débito'} de ${comprobante.documento}`
            }
            size="xl"
            footer={
                <>
                    <Button variant="secondary" onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button loading={guardando} disabled={!catalogos || importe <= 0} onClick={guardar}>
                        {editar ? 'Guardar' : 'Generar'} por {money(importe, origen?.moneda)}
                    </Button>
                </>
            }
        >
            {!catalogos ? (
                <div className="flex justify-center py-10">
                    <Spinner size="lg" className="text-primary-600" />
                </div>
            ) : (
                <div className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Select
                            label="Motivo"
                            value={motivo}
                            onChange={(e) => setMotivo(e.target.value)}
                            options={(credito ? catalogos.motivos_credito : catalogos.motivos_debito).map((m) => ({
                                value: m.codigo,
                                label: m.nombre,
                            }))}
                        />
                        <Input
                            label="Detalle del motivo (opcional)"
                            value={descripcion}
                            maxLength={250}
                            onChange={(e) => setDescripcion(e.target.value)}
                        />
                    </div>

                    {credito && (
                        <Alert variant={total ? 'warning' : 'info'}>
                            {total
                                ? 'Cuando SUNAT la acepte, la venta se anula: vuelve el stock y se quita el cobro de caja.'
                                : 'Esta nota corrige importes ante SUNAT: no devuelve stock ni dinero de caja.'}
                        </Alert>
                    )}

                    {credito && !total && (
                        <div className="space-y-2">
                            {lineas.map((l) => (
                                <div
                                    key={l.detalle_id}
                                    className="grid grid-cols-2 items-end gap-3 rounded-lg border border-edge p-3 sm:grid-cols-[1fr_7rem_8rem]"
                                >
                                    <label className="col-span-2 flex items-center gap-2 text-sm text-warm-900 sm:col-span-1">
                                        <input
                                            type="checkbox"
                                            checked={l.incluir}
                                            onChange={(e) => cambiarLinea(l.detalle_id, { incluir: e.target.checked })}
                                            className="h-4 w-4 accent-primary-600"
                                        />
                                        {l.descripcion}
                                    </label>
                                    <Input
                                        label="Cantidad"
                                        type="number"
                                        min="0"
                                        max={l.maximo}
                                        step="0.01"
                                        disabled={!l.incluir}
                                        value={l.cantidad}
                                        onChange={(e) => cambiarLinea(l.detalle_id, { cantidad: e.target.value })}
                                    />
                                    <Input
                                        label="Importe c/u"
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        disabled={!l.incluir}
                                        value={l.precio_unitario}
                                        onChange={(e) => cambiarLinea(l.detalle_id, { precio_unitario: e.target.value })}
                                    />
                                </div>
                            ))}
                        </div>
                    )}

                    {!credito && (
                        <div className="space-y-2">
                            {conceptos.map((c, i) => (
                                <div
                                    key={i}
                                    className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_8rem_9rem_auto]"
                                >
                                    <div className="col-span-2 sm:col-span-1">
                                        <Input
                                            label="Concepto"
                                            value={c.descripcion}
                                            maxLength={250}
                                            onChange={(e) => cambiarConcepto(i, { descripcion: e.target.value })}
                                        />
                                    </div>
                                    <Input
                                        label="Monto"
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={c.monto}
                                        onChange={(e) => cambiarConcepto(i, { monto: e.target.value })}
                                    />
                                    <Select
                                        label="Impuesto"
                                        value={c.afectacion}
                                        onChange={(e) => cambiarConcepto(i, { afectacion: e.target.value })}
                                        options={[
                                            { value: 'gravado', label: 'Gravado' },
                                            { value: 'exonerado', label: 'Exonerado' },
                                            { value: 'inafecto', label: 'Inafecto' },
                                        ]}
                                    />
                                    <Button
                                        variant="ghost"
                                        aria-label="Quitar concepto"
                                        disabled={conceptos.length === 1}
                                        onClick={() => setConceptos((prev) => prev.filter((_, n) => n !== i))}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </div>
                            ))}
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setConceptos((prev) => [...prev, conceptoVacio()])}
                            >
                                <Plus className="h-4 w-4" /> Otro concepto
                            </Button>
                        </div>
                    )}
                </div>
            )}
        </Modal>
    );
}
