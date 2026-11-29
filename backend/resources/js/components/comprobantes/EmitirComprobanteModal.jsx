import { useState } from 'react';
import api from '../../lib/api';
import { useToast } from '../../lib/toast';
import { Button, Input, Modal, Select } from '../ui';

/** Boleta o factura para una venta que se hizo con nota de venta. */
export default function EmitirComprobanteModal({ venta, onClose, onEmitido }) {
    const toast = useToast();
    const conRuc = venta.cliente?.tipo_documento === 'RUC';
    const [tipo, setTipo] = useState(conRuc ? '01' : '03');
    const [vence, setVence] = useState('');
    const [guardando, setGuardando] = useState(false);
    const credito = tipo === '01' && venta.tipo_pago === 'credito';

    const emitir = async () => {
        setGuardando(true);
        try {
            const { data } = await api.post('/comprobantes', {
                nota_venta_id: venta.id,
                tipo,
                fecha_vencimiento: credito ? vence || null : null,
            });
            toast.success(`${data.tipo_nombre} ${data.documento} generada. Falta enviarla a SUNAT.`);
            onEmitido();
        } catch (err) {
            toast.error(err.response?.data?.message ?? 'No se pudo generar el comprobante.');
        } finally {
            setGuardando(false);
        }
    };

    return (
        <Modal
            open
            onClose={onClose}
            title={`Facturar venta ${venta.serie}-${venta.numero}`}
            mensaje={`${venta.cliente?.nombre ?? 'Clientes varios'}. Se emite con fecha de hoy.`}
            size="sm"
            footer={
                <>
                    <Button variant="secondary" onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button loading={guardando} disabled={credito && !vence} onClick={emitir}>
                        Generar
                    </Button>
                </>
            }
        >
            <div className="space-y-3">
                <Select
                    label="Comprobante"
                    value={tipo}
                    onChange={(e) => setTipo(e.target.value)}
                    options={[
                        { value: '03', label: 'Boleta' },
                        { value: '01', label: 'Factura' },
                    ]}
                />
                {credito && (
                    <Input label="Vence el" type="date" value={vence} onChange={(e) => setVence(e.target.value)} />
                )}
            </div>
        </Modal>
    );
}
