// Estado global de la sesión. Los componentes lo leen con useAppState().
import { useSyncExternalStore } from 'react';

export const state = {
  session: null,
  profile: null,
  settings: null,
  lowStock: 0,
  pendingApprovals: 0
};

let version = 0;
const listeners = new Set();

// Cambia el estado y avisa a la interfaz
export function setState(patch) {
  Object.assign(state, patch);
  version++;
  listeners.forEach((l) => l());
}
export function useAppState() {
  useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => version);
  return state;
}

export const ROLE_LABEL = { admin: 'Administrador', supervisor: 'Supervisor', cajero: 'Cajero', vendedor: 'Vendedor' };

export const is = (...roles) => roles.includes(state.profile?.role);
export const isAdmin = () => is('admin');
export const isManager = () => is('admin', 'supervisor');
