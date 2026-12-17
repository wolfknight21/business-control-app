// Formato de montos, números y fechas
import { state } from './state.js';

export function money(n) {
  const sym = state.settings?.currency_symbol || 'Q';
  const v = Number(n || 0);
  return `${v < 0 ? '-' : ''}${sym}${Math.abs(v).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const num = (n, d = 2) => Number(n || 0).toLocaleString('es-GT', { maximumFractionDigits: d });
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function fmtDate(d, withTime = false) {
  if (!d) return '';
  const date = typeof d === 'string' && d.length === 10 ? new Date(d + 'T00:00:00') : new Date(d);
  return date.toLocaleString('es-GT', withTime
    ? { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function toISODate(d) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}
export const today = () => toISODate(new Date());

export function toLocalInput(v) {
  if (!v) return '';
  const d = new Date(v);
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 16);
}
