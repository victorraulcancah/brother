import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Ban, Download, Edit, FileArchive, FileMinus, FilePlus, Printer, RefreshCw, Send } from 'lucide-react';
import api, { asList } from '../lib/api';
import { useTiempoReal } from '../lib/tiempoReal';
import {
    avisoDeBaja,
    bajaEnCurso,
    descargarArchivo,
    enviarASunat,
    ESTADOS_SUNAT,
    estaAceptado,
    puedeDarBaja,
    sePuedeEnviar,
} from '../lib/comprobantes';
import { useToast } from '../lib/toast';
import Layout from '../components/Layout';
import PageHeader from '../components/PageHeader';
import PdfViewerModal from '../components/PdfViewerModal';
import NotaElectronicaModal from '../components/comprobantes/NotaElectronicaModal';
import BajaModal from '../components/comprobantes/BajaModal';
import { Alert, Badge, Button, DataTable, Modal, ConResumen } from '../components/ui';
import { cifrasDe } from '../lib/resumenes';
import { claseAccion } from '../components/ui/acciones';

const money = (n, moneda = 'PEN') =>
    new Intl.NumberFormat('es-PE', { style: 'currency', currency: moneda }).format(Number(n) || 0);

/** 'AAAA-MM-DD' sin pasar por Date: así no se corre un día por la zona horaria. */
const fecha = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—');

const estadoDe = (c) => ESTADOS_SUNAT[c.estado] ?? { label: c.estado, variant: 'gray' };

export default function Comprobantes() {
    const toast = useToast();
    const navigate = useNavigate();
    const [filas, setFilas] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [enviando, setEnviando] = useState(null);
    const [verPdf, setVerPdf] = useState(null);
    const [nota, setNota] = useState(null); // { comprobante, tipo } y, al corregir, { editar }
    const [detalle, setDetalle] = useState(null);
    const [baja, setBaja] = useState(null); // el comprobante que se va a dar de baja

    const load = useCallback(async ({ silencioso = false } = {}) => {
        setError(null);
        try {
            setFilas(asList(await api.get('/comprobantes')));
        } catch {
            if (!silencioso) setError('No se pudieron cargar los comprobantes.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    useTiempoReal(['comprobantes', 'ventas'], load);

    const enviar = async (c) => {
        setEnviando(c.id);
        try {
            const { ok, mensaje } = await enviarASunat(c);
            toast[ok ? 'success' : 'error'](mensaje);
        } catch (err) {
            toast.error(err.response?.data?.message ?? 'No se pudo enviar el comprobante.');
        } finally {
            setEnviando(null);
            load();
        }
    };

    /** Reenvía la baja que no salió o pregunta por su ticket. */
    const seguirBaja = async (c) => {
        setEnviando(c.id);
        try {
            const { data } = await api.post(`/bajas/${c.ultima_baja.id}/seguir`);
            const aviso = avisoDeBaja(data);
            toast[aviso.tipo](aviso.texto);
        } catch (err) {
            toast.error(err.response?.data?.message ?? 'No se pudo consultar la baja.');
        } finally {
            setEnviando(null);
            load();
        }
    };

    const descargar = (c, tipo) =>
        descargarArchivo(c, tipo).catch(() => toast.error('No se pudo descargar el archivo.'));

    /** Una boleta o factura se edita entera con su vista previa; una nota, en su formulario. */
    const editar = (c) => {
        if (c.tipo === '01' || c.tipo === '03') {
            navigate(`/comprobantes/${c.id}/editar`);
        } else {
            setNota({ comprobante: c.afectado, tipo: c.tipo, editar: c });
        }
    };

    const columns = [
        {
            key: 'documento',
            label: 'Documento',
            width: '148px',
            render: (row) => (
                <span className="inline-flex items-center gap-1.5">
                    <Badge variant="blue">{row.documento}</Badge>
                    {row.entorno === 'beta' && <Badge variant="gray">Prueba</Badge>}
                </span>
            ),
            getSearchValue: (row) => row.documento,
        },
        { key: 'tipo_nombre', label: 'Tipo', width: '105px' },
        {
            key: 'fecha_emision',
            label: 'Fecha',
            width: '92px',
            getSearchValue: (row) => fecha(row.fecha_emision),
            render: (row) => fecha(row.fecha_emision),
        },
        { key: 'cliente_nombre', label: 'Cliente', width: '127px' },
        {
            key: 'afectado',
            label: 'Modifica',
            width: '75px',
            getSearchValue: (row) => row.afectado?.documento,
            render: (row) => row.afectado?.documento ?? '—',
        },
        {
            key: 'total',
            label: 'Total',
            width: '85px',
            align: 'right',
            searchable: false,
            render: (row) => <span className="font-semibold">{money(row.total, row.moneda)}</span>,
        },
        {
            key: 'estado',
            label: 'SUNAT',
            width: '120px',
            getSearchValue: (row) => estadoDe(row).label,
            render: (row) =>
                bajaEnCurso(row) ? (
                    <Badge variant="amber">Baja en proceso</Badge>
                ) : (
                    <Badge variant={estadoDe(row).variant}>{estadoDe(row).label}</Badge>
                ),
        },
        {
            type: 'actions',
            key: 'actions',
            label: 'Acciones',
            width: '256px',
            actions: (row) => (
                <>
                    <button aria-label="Ver PDF" title="Ver PDF" onClick={() => setVerPdf(row)} className={claseAccion('documento')}>
                        <Printer />
                    </button>
                    {row.editable && (
                        <button
                            aria-label="Editar antes de enviar"
                            title="Editar antes de enviar (con vista previa; el XML se genera de nuevo)"
                            disabled={enviando !== null}
                            onClick={() => editar(row)}
                            className={claseAccion('editar')}
                        >
                            <Edit />
                        </button>
                    )}
                    {sePuedeEnviar(row) && (
                        <button
                            aria-label="Enviar a SUNAT"
                            title="Enviar a SUNAT"
                            disabled={enviando !== null}
                            onClick={() => enviar(row)}
                            className={claseAccion('confirmar')}
                        >
                            <Send />
                        </button>
                    )}
                    <button aria-label="Descargar XML" title="Descargar XML" onClick={() => descargar(row, 'xml')} className={claseAccion('ver')}>
                        <Download />
                    </button>
                    {row.tiene_cdr && (
                        <button
                            aria-label="Descargar CDR"
                            title="Descargar la respuesta de SUNAT (CDR)"
                            onClick={() => descargar(row, 'cdr')}
                            className={claseAccion('ver')}
                        >
                            <FileArchive />
                        </button>
                    )}
                    {bajaEnCurso(row) && (
                        <button
                            aria-label="Consultar la baja"
                            title="Consultar la baja en SUNAT"
                            disabled={enviando !== null}
                            onClick={() => seguirBaja(row)}
                            className={claseAccion('confirmar')}
                        >
                            <RefreshCw />
                        </button>
                    )}
                    {puedeDarBaja(row) && (
                        <button
                            aria-label="Dar de baja"
                            title="Dar de baja ante SUNAT"
                            disabled={enviando !== null}
                            onClick={() => setBaja(row)}
                            className={claseAccion('baja')}
                        >
                            <Ban />
                        </button>
                    )}
                    {estaAceptado(row) && !bajaEnCurso(row) && (row.tipo === '01' || row.tipo === '03') && (
                        <>
                            <button
                                aria-label="Nota de crédito"
                                title="Nota de crédito"
                                onClick={() => setNota({ comprobante: row, tipo: '07' })}
                                className={claseAccion('anular')}
                            >
                                <FileMinus />
                            </button>
                            <button
                                aria-label="Nota de débito"
                                title="Nota de débito"
                                onClick={() => setNota({ comprobante: row, tipo: '08' })}
                                className={claseAccion('eliminar')}
                            >
                                <FilePlus />
                            </button>
                        </>
                    )}
                </>
            ),
        },
    ];

    const porEnviar = filas.filter(sePuedeEnviar).length;

    return (
        <Layout>
            <PageHeader title="Comprobantes electrónicos" />

            {error && <Alert variant="error" className="mb-4">{error}</Alert>}
            {porEnviar > 0 && (
                <Alert variant="warning" className="mb-3">
                    {porEnviar === 1 ? 'Hay 1 comprobante' : `Hay ${porEnviar} comprobantes`} por enviar a SUNAT. El plazo
                    de envío es corto: confírmalo con tu contador.
                </Alert>
            )}

            <ConResumen cifras={cifrasDe.comprobantes(filas)} cargando={loading}>
                <DataTable
                    columns={columns}
                    rows={filas}
                    loading={loading}
                    searchPlaceholder="Buscar comprobantes..."
                    emptyMessage="Aún no hay comprobantes electrónicos"
                    onRowClick={setDetalle}
                    filtros={[
                        {
                            key: 'tipo_nombre',
                            label: 'Tipo',
                            opciones: ['Factura', 'Boleta', 'Nota de crédito', 'Nota de débito'].map((t) => ({ value: t, label: t })),
                            coincide: (r, v) => r.tipo_nombre === v,
                        },
                        {
                            key: 'estado',
                            label: 'SUNAT',
                            opciones: Object.entries(ESTADOS_SUNAT).map(([value, e]) => ({ value, label: e.label })),
                            coincide: (r, v) => r.estado === v,
                        },
                    ]}
                />
            </ConResumen>

            <Modal
                open={Boolean(detalle)}
                onClose={() => setDetalle(null)}
                title={detalle ? `${detalle.tipo_nombre} ${detalle.documento}` : ''}
                size="lg"
                footer={<Button variant="secondary" onClick={() => setDetalle(null)}>Cerrar</Button>}
            >
                {detalle && (
                    <dl className="divide-y divide-slate-100 text-sm">
                        {[
                            ['Cliente', `${detalle.cliente_nombre} (${detalle.cliente_num_doc})`],
                            ['Fecha', fecha(detalle.fecha_emision)],
                            ['Venta', detalle.nota_venta ? `${detalle.nota_venta.serie}-${detalle.nota_venta.numero}` : null],
                            ['Modifica', detalle.afectado?.documento],
                            ['Motivo', detalle.motivo_descripcion],
                            ['Gravado', money(detalle.op_gravadas, detalle.moneda)],
                            ['Exonerado', money(detalle.op_exoneradas, detalle.moneda)],
                            ['Inafecto', money(detalle.op_inafectas, detalle.moneda)],
                            ['IGV', money(detalle.igv, detalle.moneda)],
                            ['Total', money(detalle.total, detalle.moneda)],
                            ['Estado', estadoDe(detalle).label],
                            ['Respuesta SUNAT', [detalle.sunat_codigo, detalle.sunat_mensaje].filter(Boolean).join(' · ')],
                            ['Observaciones', (detalle.sunat_notas ?? []).join(' · ')],
                            ['Baja', detalle.ultima_baja && `${detalle.ultima_baja.identificador} · ${detalle.ultima_baja.motivo}`],
                            [
                                'Respuesta de la baja',
                                [detalle.ultima_baja?.sunat_codigo, detalle.ultima_baja?.sunat_mensaje].filter(Boolean).join(' · '),
                            ],
                        ]
                            .filter(([, valor]) => valor)
                            .map(([nombre, valor]) => (
                                <div key={nombre} className="flex justify-between gap-4 py-1.5">
                                    <dt className="text-slate-500">{nombre}</dt>
                                    <dd className="text-right font-medium text-slate-900">{valor}</dd>
                                </div>
                            ))}
                    </dl>
                )}
            </Modal>

            {nota && (
                <NotaElectronicaModal
                    comprobante={nota.comprobante}
                    tipo={nota.tipo}
                    editar={nota.editar}
                    onClose={() => setNota(null)}
                    onCreada={() => {
                        setNota(null);
                        load();
                    }}
                />
            )}

            {baja && (
                <BajaModal
                    comprobante={baja}
                    onClose={() => setBaja(null)}
                    onComunicada={() => {
                        setBaja(null);
                        load();
                    }}
                />
            )}

            <PdfViewerModal
                open={Boolean(verPdf)}
                onClose={() => setVerPdf(null)}
                tipo="comprobante"
                id={verPdf?.id}
                nombre={verPdf?.documento}
                titulo={verPdf?.tipo_nombre ?? 'Comprobante'}
                formatos={['a4', 'ticket']}
            />
        </Layout>
    );
}
