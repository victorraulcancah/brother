import { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, Edit, Trash2 } from 'lucide-react';
import api, { asList } from '../lib/api';
import { opcionesAlmacen } from '../lib/almacenes';
import { useToast } from '../lib/toast';
import Layout from '../components/Layout';
import PageHeader, { CreateButton } from '../components/PageHeader';
import { Alert, Badge, Button, DataTable, Input, Modal, Select, ConResumen } from '../components/ui';
import { cifrasDe } from '../lib/resumenes';
import { claseAccion } from '../components/ui/acciones';

const emptyForm = { almacen_id: '', estado: 'en_proceso', observaciones: '' };

const estadoInfo = {
    en_proceso: { label: 'En proceso', variant: 'blue' },
    cerrado: { label: 'Cerrada', variant: 'green' },
};

export default function TomasInventario() {
    const toast = useToast();
    const [tomas, setTomas] = useState([]);
    const [almacenes, setAlmacenes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(emptyForm);
    const [formErrors, setFormErrors] = useState({});
    const [saving, setSaving] = useState(false);

    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [tomasRes, almRes] = await Promise.all([
                api.get('/tomas-inventario'),
                api.get('/almacenes'),
            ]);
            setTomas(asList(tomasRes));
            setAlmacenes(asList(almRes));
        } catch {
            setError('No se pudieron cargar las tomas de inventario.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const openCreate = () => {
        setEditing(null);
        setForm(emptyForm);
        setFormErrors({});
        setModalOpen(true);
    };

    const openEdit = (toma) => {
        setEditing(toma);
        setForm({
            almacen_id: String(toma.almacen_id ?? toma.almacen?.id ?? ''),
            estado: toma.estado ?? 'en_proceso',
            observaciones: toma.observaciones ?? '',
        });
        setFormErrors({});
        setModalOpen(true);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSaving(true);
        setFormErrors({});

        try {
            if (editing) {
                await api.put(`/tomas-inventario/${editing.id}`, {
                    estado: form.estado,
                    observaciones: form.observaciones,
                });
                toast.success('Toma actualizada correctamente.');
            } else {
                await api.post('/tomas-inventario', {
                    almacen_id: form.almacen_id,
                    observaciones: form.observaciones,
                });
                toast.success('Toma registrada correctamente.');
            }
            setModalOpen(false);
            await load();
        } catch (err) {
            if (err.response?.status === 422) {
                const validation = err.response.data?.errors ?? {};
                setFormErrors(
                    Object.fromEntries(Object.entries(validation).map(([k, v]) => [k, v[0]])),
                );
            } else {
                toast.error('No se pudo guardar la toma.');
            }
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async () => {
        setDeleting(true);
        try {
            await api.delete(`/tomas-inventario/${deleteTarget.id}`);
            toast.success('Toma eliminada.');
            setDeleteTarget(null);
            await load();
        } catch {
            toast.error('No se pudo eliminar la toma.');
        } finally {
            setDeleting(false);
        }
    };

    const columns = [
        {
            key: 'id',
            label: '#',
            render: (row) => <Badge variant="blue">#{String(row.id).padStart(3, '0')}</Badge>,
        },
        {
            key: 'almacen',
            label: 'Almacén',
            render: (row) => (
                <span className="inline-flex items-center gap-2 font-medium text-warm-900">
                    <ClipboardCheck className="h-4 w-4 text-primary-600" />
                    {row.almacen?.nombre ?? '—'}
                </span>
            ),
        },
        {
            key: 'fecha',
            label: 'Fecha',
            render: (row) =>
                row.fecha ? (
                    <span className="text-gray-700">
                        {new Date(row.fecha).toLocaleString('es-PE', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                        })}
                    </span>
                ) : (
                    <span className="text-gray-400">—</span>
                ),
        },
        {
            key: 'estado',
            label: 'Estado',
            render: (row) => {
                const info = estadoInfo[row.estado] ?? { label: row.estado ?? '—', variant: 'gray' };
                return <Badge variant={info.variant}>{info.label}</Badge>;
            },
        },
        {
            key: 'observaciones',
            label: 'Observaciones',
            render: (row) => row.observaciones ?? <span className="text-gray-400">—</span>,
        },
        {
            type: 'actions',
            width: '104px',
            key: 'actions',
            label: 'Acciones',
            actions: (row) => (
                <>
                    <button
                        aria-label="Editar"
                        onClick={() => openEdit(row)}
                        className={claseAccion('editar')}
                    >
                        <Edit className="h-4 w-4" />
                    </button>
                    <button
                        aria-label="Eliminar"
                        onClick={() => setDeleteTarget(row)}
                        className={claseAccion('eliminar')}
                    >
                        <Trash2 className="h-4 w-4" />
                    </button>
                </>
            ),
        },
    ];

    return (
        <Layout>
            <PageHeader
                title="Tomas de inventario"
                actions={<CreateButton onClick={openCreate}>Nueva toma</CreateButton>}
            />

            {error && <Alert variant="error" className="mb-4">{error}</Alert>}

            <ConResumen cifras={cifrasDe.tomas(tomas)} cargando={loading}>
                <DataTable
                    columns={columns}
                    rows={tomas}
                    filtros={[
                        {
                            key: 'estado',
                            label: 'Estado',
                            opciones: [{ value: 'en_proceso', label: 'En proceso' }, { value: 'cerrado', label: 'Cerrada' }],
                            coincide: (r, v) => r.estado === v,
                        },
                        {
                            key: 'almacen',
                            label: 'Almacén',
                            opciones: almacenes.map((a) => ({ value: String(a.id), label: a.nombre })),
                            coincide: (r, v) => String(r.almacen_id ?? r.almacen?.id) === v,
                        },
                    ]}
                    loading={loading}
                    searchPlaceholder="Buscar tomas..."
                />
            </ConResumen>

            {/* Modal crear/editar */}
            <Modal
                open={modalOpen}
                onClose={() => setModalOpen(false)}
                title={editing ? 'Editar toma' : 'Nueva toma'}
                footer={
                    <>
                        <Button variant="secondary" onClick={() => setModalOpen(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" form="toma-form" loading={saving}>
                            {editing ? 'Guardar cambios' : 'Registrar toma'}
                        </Button>
                    </>
                }
            >
                <form id="toma-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
                    {editing ? (
                        <Select
                            label="Estado"
                            name="estado"
                            value={form.estado}
                            onChange={(e) => setForm((prev) => ({ ...prev, estado: e.target.value }))}
                            options={Object.entries(estadoInfo).map(([value, info]) => ({
                                value,
                                label: info.label,
                            }))}
                            error={formErrors.estado}
                        />
                    ) : (
                        <Select
                            label="Almacén"
                            name="almacen_id"
                            value={form.almacen_id}
                            onChange={(e) =>
                                setForm((prev) => ({ ...prev, almacen_id: e.target.value }))
                            }
                            options={[
                                { value: '', label: 'Seleccione un almacén' },
                                ...opcionesAlmacen(almacenes, form.almacen_id),
                            ]}
                            error={formErrors.almacen_id}
                        />
                    )}
                    <Input
                        label="Observaciones"
                        name="observaciones"
                        placeholder="Opcional"
                        value={form.observaciones}
                        onChange={(e) => setForm((prev) => ({ ...prev, observaciones: e.target.value }))}
                    />
                </form>
            </Modal>

            {/* Modal eliminar */}
            <Modal
                open={Boolean(deleteTarget)}
                onClose={() => setDeleteTarget(null)}
                title="Eliminar toma"
                mensaje={`¿Seguro que deseas eliminar la toma #${deleteTarget?.id}?`}
                size="sm"
                footer={
                    <>
                        <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
                            Cancelar
                        </Button>
                        <Button variant="danger" loading={deleting} onClick={handleDelete}>
                            Eliminar
                        </Button>
                    </>
                }
            >
                <Alert variant="warning">
                    La toma se eliminará de forma permanente.
                </Alert>
            </Modal>
        </Layout>
    );
}
