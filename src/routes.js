// Menú y permisos por rol. roles: quién puede entrar a cada pantalla.
import { lazy } from 'react';

export const ROUTES = [
  { group: 'Operación' },
  { path: 'inicio', label: 'Inicio', roles: ['admin', 'supervisor', 'cajero', 'vendedor'], page: lazy(() => import('./pages/Dashboard.jsx')) },
  { path: 'vender', label: 'Punto de venta', roles: ['admin', 'supervisor', 'cajero', 'vendedor'], page: lazy(() => import('./pages/Pos.jsx')) },
  { path: 'ventas', label: 'Ventas', roles: ['admin', 'supervisor', 'cajero', 'vendedor'], page: lazy(() => import('./pages/Sales.jsx')) },
  { path: 'facturas', label: 'Facturas', roles: ['admin', 'supervisor', 'cajero'], page: lazy(() => import('./pages/Invoices.jsx')) },
  { path: 'caja', label: 'Caja', roles: ['admin', 'supervisor', 'cajero'], page: lazy(() => import('./pages/Cash.jsx')) },
  { path: 'devoluciones', label: 'Devoluciones', roles: ['admin', 'supervisor', 'cajero', 'vendedor'], page: lazy(() => import('./pages/Returns.jsx')) },
  { group: 'Inventario' },
  { path: 'productos', label: 'Productos', roles: ['admin', 'supervisor', 'cajero', 'vendedor'], page: lazy(() => import('./pages/Products.jsx')), badge: 'lowStock' },
  { path: 'movimientos', label: 'Entradas y salidas', roles: ['admin', 'supervisor', 'cajero'], page: lazy(() => import('./pages/Movements.jsx')) },
  { path: 'catalogos', label: 'Categorías y marcas', roles: ['admin', 'supervisor'], page: lazy(() => import('./pages/Catalogs.jsx')) },
  { path: 'promociones', label: 'Promociones', roles: ['admin', 'supervisor'], page: lazy(() => import('./pages/Promotions.jsx')) },
  { group: 'Compras y gastos' },
  { path: 'compras', label: 'Compras', roles: ['admin', 'supervisor', 'cajero'], page: lazy(() => import('./pages/Purchases.jsx')) },
  { path: 'proveedores', label: 'Proveedores', roles: ['admin', 'supervisor', 'cajero'], page: lazy(() => import('./pages/Suppliers.jsx')) },
  { path: 'gastos', label: 'Gastos', roles: ['admin', 'supervisor', 'cajero'], page: lazy(() => import('./pages/Expenses.jsx')) },
  { group: 'Personas' },
  { path: 'clientes', label: 'Clientes', roles: ['admin', 'supervisor', 'cajero', 'vendedor'], page: lazy(() => import('./pages/Customers.jsx')) },
  { path: 'usuarios', label: 'Usuarios y roles', roles: ['admin', 'supervisor'], page: lazy(() => import('./pages/Users.jsx')) },
  { group: 'Análisis' },
  { path: 'reportes', label: 'Reportes', roles: ['admin', 'supervisor', 'cajero'], page: lazy(() => import('./pages/Reports.jsx')) },
  { group: 'Administración' },
  { path: 'autorizaciones', label: 'Autorizaciones', roles: ['admin'], page: lazy(() => import('./pages/Approvals.jsx')), badge: 'pendingApprovals' },
  { path: 'auditoria', label: 'Historial y auditoría', roles: ['admin'], page: lazy(() => import('./pages/Audit.jsx')) },
  { path: 'respaldos', label: 'Copias de seguridad', roles: ['admin'], page: lazy(() => import('./pages/Backups.jsx')) },
  { path: 'configuracion', label: 'Configuración', roles: ['admin'], page: lazy(() => import('./pages/Settings.jsx')) }
];

// Grupo al que pertenece cada pantalla (para el texto sobre el título)
let group = '';
for (const r of ROUTES) { if (r.group) group = r.group; else r.groupLabel = group; }
