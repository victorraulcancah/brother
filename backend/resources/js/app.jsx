import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './lib/auth';
import { ToastProvider } from './lib/toast';
import ProtectedRoute from './components/ProtectedRoute';
import ProveedorAccesos from './components/accesos/ProveedorAccesos';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import TableroModulo from './pages/TableroModulo';
import Roles from './pages/Roles';
import Usuarios from './pages/Usuarios';
import Empresa from './pages/Empresa';
import Productos from './pages/Productos';
import Categorias from './pages/Categorias';
import Marcas from './pages/Marcas';
import SubMarcas from './pages/SubMarcas';
import UnidadesMedida from './pages/UnidadesMedida';
import Almacenes from './pages/Almacenes';
import Existencias from './pages/Existencias';
import Movimientos from './pages/Movimientos';
import Transferencias from './pages/Transferencias';
import Ajustes from './pages/Ajustes';
import TomasInventario from './pages/TomasInventario';
import Prestamos from './pages/Prestamos';
import Proveedores from './pages/Proveedores';
import OrdenesCompra from './pages/OrdenesCompra';
import CrearOrdenCompra from './pages/CrearOrdenCompra';
import Compras from './pages/Compras';
import CrearCompra from './pages/CrearCompra';
import RecepcionesCompra from './pages/RecepcionesCompra';
import Clientes from './pages/Clientes';
import NotasVenta from './pages/NotasVenta';
import CrearVenta from './pages/CrearVenta';
import Pedidos from './pages/Pedidos';
import CrearPedido from './pages/CrearPedido';
import MetodosDePago from './pages/MetodosDePago';
import MiCaja from './pages/MiCaja';
import Cajas from './pages/Cajas';
import MovimientosCaja from './pages/MovimientosCaja';
import CierresCaja from './pages/CierresCaja';
import MotivosMovimiento from './pages/MotivosMovimiento';
import CuentasPorCobrar from './pages/CuentasPorCobrar';
import CuentasPorPagar from './pages/CuentasPorPagar';
import Utilidades from './pages/Utilidades';
import Ganancias from './pages/Ganancias';
import EnConstruccion from './pages/EnConstruccion';
import Comprobantes from './pages/Comprobantes';
import EditarComprobante from './pages/EditarComprobante';
import GuiasRemision from './pages/GuiasRemision';
import EditarGuia from './pages/EditarGuia';
import DisenoDocumentos from './pages/DisenoDocumentos';

const routes = [
    // La raíz lleva al escritorio; sin esto caía en el comodín "*" y mostraba
    // "En construcción" al entrar por la URL base o al volver del login.
    { path: '/', element: <Navigate to="/dashboard" replace /> },
    { path: '/dashboard', element: <Dashboard /> },
    // El `key` hace que cada tablero arranque limpio al pasar de un módulo a otro.
    ...['ventas', 'catalogo', 'compras', 'inventario', 'tesoreria', 'reportes', 'gestion'].map((modulo) => ({
        path: `/${modulo}/tablero`,
        element: <TableroModulo key={modulo} modulo={modulo} />,
        soloAdmin: modulo === 'gestion',
    })),
    { path: '/roles', element: <Roles />, soloAdmin: true },
    { path: '/usuarios', element: <Usuarios />, soloAdmin: true },
    { path: '/empresa', element: <Empresa />, soloAdmin: true },
    { path: '/productos', element: <Productos /> },
    { path: '/categorias', element: <Categorias /> },
    { path: '/marcas', element: <Marcas /> },
    { path: '/sub-marcas', element: <SubMarcas /> },
    { path: '/unidades-medida', element: <UnidadesMedida /> },
    { path: '/almacenes', element: <Almacenes /> },
    { path: '/existencias', element: <Existencias /> },
    { path: '/kardex', element: <Movimientos /> },
    // Alias del nombre anterior, para no romper enlaces guardados.
    { path: '/movimientos', element: <Movimientos /> },
    { path: '/transferencias', element: <Transferencias /> },
    { path: '/ajustes', element: <Ajustes /> },
    { path: '/tomas-inventario', element: <TomasInventario /> },
    { path: '/prestamos', element: <Prestamos /> },
    { path: '/proveedores', element: <Proveedores /> },
    { path: '/ordenes-compra', element: <OrdenesCompra /> },
    { path: '/ordenes-compra/nueva', element: <CrearOrdenCompra /> },
    { path: '/ordenes-compra/:id/editar', element: <CrearOrdenCompra /> },
    { path: '/compras', element: <Compras /> },
    { path: '/compras/nueva', element: <CrearCompra /> },
    { path: '/compras/:id/editar', element: <CrearCompra /> },
    { path: '/recepciones-compra', element: <RecepcionesCompra /> },
    { path: '/clientes', element: <Clientes /> },
    { path: '/notas-venta', element: <NotasVenta /> },
    { path: '/comprobantes', element: <Comprobantes /> },
    { path: '/comprobantes/:id/editar', element: <EditarComprobante /> },
    { path: '/guias-remision', element: <GuiasRemision /> },
    { path: '/guias-remision/nueva', element: <EditarGuia /> },
    { path: '/guias-remision/:id/editar', element: <EditarGuia /> },
    { path: '/diseno-documentos', element: <DisenoDocumentos />, soloAdmin: true },
    { path: '/notas-venta/nueva', element: <CrearVenta /> },
    { path: '/notas-venta/:id/editar', element: <CrearVenta /> },
    { path: '/pedidos', element: <Pedidos /> },
    { path: '/pedidos/nuevo', element: <CrearPedido /> },
    { path: '/pedidos/:id/editar', element: <CrearPedido /> },
    { path: '/metodos-de-pago', element: <MetodosDePago /> },
    { path: '/mi-caja', element: <MiCaja /> },
    { path: '/cajas', element: <Cajas /> },
    { path: '/movimientos-caja', element: <MovimientosCaja /> },
    { path: '/cierres-caja', element: <CierresCaja /> },
    { path: '/motivos-movimiento', element: <MotivosMovimiento /> },
    { path: '/cuentas-por-cobrar', element: <CuentasPorCobrar /> },
    { path: '/cuentas-por-pagar', element: <CuentasPorPagar /> },
    { path: '/reportes/utilidades', element: <Utilidades /> },
    { path: '/reportes/ganancias', element: <Ganancias /> },
];

/** Las vistas por su ruta: los accesos rápidos del menú montan en el fondo la del botón elegido. */
const vistas = Object.fromEntries(routes.map(({ path, element }) => [path, element]));

createRoot(document.getElementById('root')).render(
    <StrictMode>
        <BrowserRouter>
            <ToastProvider>
                <AuthProvider>
                    <ProveedorAccesos vistas={vistas}>
                    <Routes>
                    <Route path="/login" element={<Login />} />
                    {routes.map(({ path, element, soloAdmin }) => (
                        <Route
                            key={path}
                            path={path}
                            element={<ProtectedRoute soloAdmin={soloAdmin}>{element}</ProtectedRoute>}
                        />
                    ))}
                        {/* Rutas del menú aún sin página: muestran "En construcción"
                            (con sidebar) en vez de botar al login. Si el usuario no
                            está autenticado, ProtectedRoute lo manda a /login. */}
                        <Route
                            path="*"
                            element={
                                <ProtectedRoute>
                                    <EnConstruccion />
                                </ProtectedRoute>
                            }
                        />
                    </Routes>
                    </ProveedorAccesos>
                </AuthProvider>
            </ToastProvider>
        </BrowserRouter>
    </StrictMode>,
);
