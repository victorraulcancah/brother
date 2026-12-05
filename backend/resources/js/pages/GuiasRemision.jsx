import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Edit, FileArchive, Printer, RefreshCw, Send } from 'lucide-react';
import api, { asList } from '../lib/api';
import { useToast } from '../lib/toast';
import { useTiempoReal } from '../lib/tiempoReal';
import { avisoDeGuia, descargarDeGuia, ESTADOS_GUIA, esperaRespuesta, sePuedeEnviarGuia } from '../lib/guias';
import { cifrasDe } from '../lib/resumenes';
import Layout from '../components/Layout';
import PageHeader, { CreateButton } from '../components/PageHeader';
import PdfViewerModal from '../components/PdfViewerModal';
import { Alert, Badge, ConResumen, DataTable } from '../components/ui';
import { claseAccion } from '../components/ui/acciones';

const fecha = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—');
const estadoDe = (g) => ESTADOS_GUIA[g.estado] ?? { label: g.estado, variant: 'gray' };

export default function GuiasRemision() {
    const navigate = useNavigate();
    const toast = useToast();
    const [guias, setGuias] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [ocupada, setOcupada] = useState(null);
    const [verPdf, setVerPdf] = useState(null);

    const load = useCallback(async ({ silencioso = false } = {}) => {
        if (!silencioso) setLoading(true);
        setError(null);
        try {
            setGuias(asList(await api.get('/guias-remision')));
        } catch {
            if (!silencioso) setError('No se pudieron cargar las guías de remisión.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    useTiempoReal(['comprobantes'], load);

    /** Enviar a SUNAT, o preguntar por una que ya está en proceso. */
    const aSunat = async (g, accion) => {
        setOcupada(g.id);
        try {
            const { data } = await api.post(`/guias-remision/${g.id}/${accion}`);
            const aviso = avisoDeGuia(data);
            toast[aviso.tipo](aviso.texto);
        } catch (err) {
            toast.error(err.response?.data?.message ?? 'No se pudo comunicar con SUNAT.');
        } finally {
            setOcupada(null);
            load();
        }
    };

    const descargar = (g, tipo) => descargarDeGuia(g, tipo).catch(() => toast.error('No se pudo descargar el archivo.'));

    const columns = [
        {
            key: 'documento',
            label: 'Guía',
            width: '140px',
            getSearchValue: (row) => row.documento,
            render: (row) => (
                <span className="inline-flex items-center gap-1.5">
                    <Badge variant="blue">{row.documento}</Badge>
                    {row.entorno === 'beta' && <Badge variant="gray">Prueba</Badge>}
                </span>
            ),
        },
        { key: 'fecha_traslado', label: 'Traslado', width: '95px', render: (row) => fecha(row.fecha_traslado), getSearchValue: (row) => fecha(row.fecha_traslado) },
        { key: 'destinatario_nombre', label: 'Destinatario', width: '170px' },
        { key: 'motivo_nombre', label: 'Motivo', width: '130px' },
        { key: 'llegada_direccion', label: 'Llegada', width: '170px' },
        {
            key: 'peso_bruto',
            label: 'Peso',
            width: '80px',
            align: 'right',
            searchable: false,
            render: (row) => `${Number(row.peso_bruto).toLocaleString('es-PE')} kg`,
        },
        {
            key: 'estado',
            label: 'SUNAT',
            width: '130px',
            getSearchValue: (row) => estadoDe(row).label,
            render: (row) => <Badge variant={estadoDe(row).variant}>{estadoDe(row).label}</Badge>,
        },
        {
            type: 'actions',
            key: 'actions',
            label: 'Acciones',
            width: '210px',
            actions: (row) => (
                <>
                    <button aria-label="Ver PDF" title="Ver PDF" onClick={() => setVerPdf(row)} className={claseAccion('documento')}>
                        <Printer />
                    </button>
                    {row.editable && (
                        <button
                            aria-label="Editar"
                            title="Editar antes de enviar (con vista previa)"
                            disabled={ocupada !== null}
                            onClick={() => navigate(`/guias-remision/${row.id}/editar`)}
                            className={claseAccion('editar')}
                        >
                            <Edit />
                        </button>
                    )}
                    {sePuedeEnviarGuia(row) && (
                        <button
                            aria-label="Enviar a SUNAT"
                            title={row.entorno === 'beta' ? 'En modo pruebas las guías no se envían' : 'Enviar a SUNAT'}
                            disabled={ocupada !== null}
                            onClick={() => aSunat(row, 'enviar')}
                            className={claseAccion('confirmar')}
                        >
                            <Send />
                        </button>
                    )}
                    {esperaRespuesta(row) && (
                        <button
                            aria-label="Consultar en SUNAT"
                            title="Consultar en SUNAT"
                            disabled={ocupada !== null}
                            onClick={() => aSunat(row, 'consultar')}
                            className={claseAccion('confirmar')}
                        >
                            <RefreshCw />
                        </button>
                    )}
                    <button aria-label="Descargar XML" title="Descargar XML" onClick={() => descargar(row, 'xml')} className={claseAccion('ver')}>
                        <Download />
                    </button>
                    {row.tiene_cdr && (
                        <button
                            aria-label="Descargar CDR"
                            title="Descargar la constancia de SUNAT (CDR)"
                            onClick={() => descargar(row, 'cdr')}
                            className={claseAccion('ver')}
                        >
                            <FileArchive />
                        </button>
                    )}
                </>
            ),
        },
    ];

    return (
        <Layout>
            <PageHeader
                title="Guías de remisión"
                actions={<CreateButton onClick={() => navigate('/guias-remision/nueva')}>Nueva guía</CreateButton>}
            />

            {error && <Alert variant="error" className="mb-4">{error}</Alert>}

            <ConResumen cifras={cifrasDe.guias(guias)} cargando={loading}>
                <DataTable
                    columns={columns}
                    rows={guias}
                    loading={loading}
                    searchPlaceholder="Buscar guías..."
                    emptyMessage="Aún no hay guías de remisión. Créala desde una venta, un traslado o con «Nueva guía»."
                    filtros={[
                        {
                            key: 'estado',
                            label: 'SUNAT',
                            opciones: Object.entries(ESTADOS_GUIA).map(([value, e]) => ({ value, label: e.label })),
                            coincide: (r, v) => r.estado === v,
                        },
                    ]}
                />
            </ConResumen>

            <PdfViewerModal
                open={Boolean(verPdf)}
                onClose={() => setVerPdf(null)}
                tipo="guia-remision"
                id={verPdf?.id}
                nombre={verPdf?.documento}
                titulo="Guía de remisión"
                formatos={['a4', 'ticket']}
            />
        </Layout>
    );
}
