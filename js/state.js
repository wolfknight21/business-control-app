// Estado global de la sesión
export const state = {
  session: null,
  profile: null,
  settings: null,
  lowStock: 0,
  pendingApprovals: 0
};

export const ROLE_LABEL = { admin: 'Administrador', supervisor: 'Supervisor', cajero: 'Cajero', vendedor: 'Vendedor' };

export const is = (...roles) => roles.includes(state.profile?.role);
export const isAdmin = () => is('admin');
export const isManager = () => is('admin', 'supervisor');
