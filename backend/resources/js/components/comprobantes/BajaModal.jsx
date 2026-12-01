import { useState } from 'react';
import api from '../../lib/api';
import { useToast } from '../../lib/toast';
import { avisoDeBaja } from '../../lib/comprobantes';
import { Alert, Button, Input, Modal } from '../ui';

const dia = (v) => String(v).slice(0, 10).split('-').reverse().join('/');

/** Comunicar a SUNAT la baja de un comprobante aceptado. */
export default function BajaModal({ comprobante, onClose, onComunicada }) {
    const toast = useToast();
    const [motivo, setMotivo] = useState('');
    const [anularVenta, setAnularVenta] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const deVenta = comprobante.tipo === '01' || comprobante.tipo === '03';
    const porResumen = comprobante.serie.startsWith('B');

    const comunicar = async () => {
        setGuardando(true);
        try {
            const { data } = await api.post(`/comprobantes/${comprobante.id}/baja`, {
                motivo: motivo.trim(),
                anular_venta: deVenta && anularVenta,
            });
            const aviso = avisoDeBaja(data);
            toast[aviso.tipo](aviso.texto);
            onComunicada();
        } catch (err) {
            toast.error(err.response?.data?.message ?? 'No se pudo comunicar la baja.');
        } finally {
            setGuardando(false);
        }
    };

    return (
        <Modal
            open
            onClose={onClose}
            title={`Dar de baja ${comprobante.documento}`}
            size="md"
            footer={
                <>
                    <Button variant="secondary" onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button loading={guardando} disabled={motivo.trim().length < 3} onClick={comunicar}>
                        Enviar baja a SUNAT
                    </Button>
                </>
            }
        >
            <div className="space-y-3">
                <Alert variant="warning">
                    Va a SUNAT en {porResumen ? 'un resumen diario' : 'una comunicación de baja'} y no se puede deshacer. Úsala si
                    el comprobante no se entregó al cliente. Plazo: hasta el {dia(comprobante.baja_hasta)}.
                </Alert>
                <Input label="Motivo" value={motivo} maxLength={100} onChange={(e) => setMotivo(e.target.value)} />
                {deVenta && (
                    <label className="flex items-start gap-2 text-sm text-warm-900">
                        <input
                            type="checkbox"
                            checked={anularVenta}
                            onChange={(e) => setAnularVenta(e.target.checked)}
                            className="mt-0.5 h-4 w-4 accent-primary-600"
                        />
                        Anular también la venta (vuelve el stock y se quita el cobro)
                    </label>
                )}
            </div>
        </Modal>
    );
}
