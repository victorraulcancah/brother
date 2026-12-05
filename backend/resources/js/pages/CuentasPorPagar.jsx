import { useCallback, useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import api, { asList } from '../lib/api';
import { useTiempoReal } from '../lib/tiempoReal';
import Layout from '../components/Layout';
import PageHeader from '../components/PageHeader';
import PagosCuentaModal from '../components/PagosCuentaModal';
import { Alert, Badge, Button, DataTable, ConResumen } from '../components/ui';
import { cifrasDe } from '../lib/resumenes';

const ESTADOS = [
    { value: '', label: 'Todos los estados' },
    { value: 'pendiente', label: 'Pendiente' },
    { value: 'parcial', label: 'Parcial' },
    { value: 'pagado', label: 'Pagado' },
    { value: 'anulado', label: 'Anulado' },
];

const money = (n) =>
    new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(Number(n) || 0);

const fecha = (v) => (v ? new Date(v).toLocaleDateString('es-PE') : '—');

const estadoBadge = (estado) => {
    const map = { pendiente: 'red', parcial: 'amber', pagado: 'green', anulado: 'gray' };
    return <Badge variant={map[estado] ?? 'gray'}>{estado ?? '—'}</Badge>;
};

export default function CuentasPorPagar() {
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [pagoCuenta, setPagoCuenta] = useState(null);

    const load = useCallback(async ({ silencioso = false } = {}) => {
        // Al refrescarse solo no se vuelve a mostrar "cargando".
        if (!silencioso) setLoading(true);
        setError(null);
        try {
            setRows(asList(await api.get('/cuentas-por-pagar')));
        } catch {
            if (!silencioso) setError('No se pudieron cargar las cuentas por pagar.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    useTiempoReal(['cuentas', 'compras'], load);

    const columns = [
        { key: 'id', label: '#', render: (row) => <Badge variant="blue">{String(row.id).padStart(2, '0')}</Badge> },
        {
            key: 'proveedor',
            label: 'Proveedor',
            render: (row) => row.proveedor?.nombre ?? <span className="text-gray-400">—</span>,
        },
        { key: 'fecha_vencimiento', label: 'Vence', render: (row) => fecha(row.fecha_vencimiento) },
        { key: 'monto_total', label: 'Total', align: 'right', render: (row) => money(row.monto_total) },
        {
            key: 'monto_pagado',
            label: 'Pagado',
            align: 'right',
            render: (row) => <span className="text-green-600">{money(row.monto_pagado)}</span>,
        },
        {
            key: 'saldo',
            label: 'Saldo',
            align: 'right',
            render: (row) => <span className="font-medium text-red-600">{money(row.saldo)}</span>,
        },
        { key: 'estado', label: 'Estado', render: (row) => estadoBadge(row.estado) },
        {
            key: 'acciones',
            label: 'Acciones',
            type: 'actions',
            align: 'right',
            actions: (row) => (
                <Button size="sm" variant="secondary" onClick={() => setPagoCuenta(row)}>
                    <Wallet className="h-4 w-4" /> Pagos
                </Button>
            ),
        },
    ];

    return (
        <Layout>
            <PageHeader
                title="Cuentas por Pagar"
            />

            {error && <Alert variant="error" className="mb-4">{error}</Alert>}

            <ConResumen cifras={cifrasDe.porPagar(rows)} cargando={loading}>
                <DataTable
                    columns={columns}
                    rows={rows}
                    filtros={[
                        {
                            key: 'estado',
                            label: 'Estado',
                            opciones: ESTADOS.filter((e) => e.value),
                            coincide: (r, v) => r.estado === v,
                        },
                    ]}
                    loading={loading}
                    searchPlaceholder="Buscar por proveedor..."
                    emptyMessage="No hay cuentas por pagar registradas."
                />
            </ConResumen>

            <PagosCuentaModal
                open={!!pagoCuenta}
                cuenta={pagoCuenta}
                tipo="pagar"
                onClose={() => setPagoCuenta(null)}
                onSaved={(updated) => {
                    setPagoCuenta(updated);
                    load();
                }}
            />
        </Layout>
    );
}
