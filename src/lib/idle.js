// Cierre de sesión por inactividad.
// La última actividad se guarda en el navegador. Así cuenta también el tiempo con
// la pestaña cerrada, la computadora suspendida o varias pestañas abiertas.
import { state } from './state.js';
import { toast } from './feedback.js';

export const ACTIVITY_KEY = 'cn-last-activity';
let timer = null, watching = false, lastWrite = 0, warned = false, onExpire = null;

const limit = () => Math.max(1, Number(state.settings?.session_timeout_min || 15)) * 60000;
const lastActivity = () => Number(localStorage.getItem(ACTIVITY_KEY) || 0);

export function idleExpired() {
  const last = lastActivity();
  return last > 0 && Date.now() - last > limit();
}
export const clearActivity = () => localStorage.removeItem(ACTIVITY_KEY);

function mark() {
  const now = Date.now();
  if (now - lastWrite < 5000) return;
  lastWrite = now; warned = false;
  localStorage.setItem(ACTIVITY_KEY, String(now));
}

function check() {
  if (!state.profile || !timer) return;
  const left = limit() - (Date.now() - lastActivity());
  if (left <= 0) { stopIdleWatch(); clearActivity(); onExpire?.(); }
  else if (left <= 60000 && !warned) { warned = true; toast('Tu sesión se cerrará en 1 minuto si no hay actividad.'); }
}

export function startIdleWatch(expire) {
  onExpire = expire;
  if (!watching) {
    ['click', 'keydown', 'mousemove', 'touchstart', 'scroll'].forEach((ev) => document.addEventListener(ev, mark, { passive: true }));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    watching = true;
  }
  lastWrite = 0; mark();
  clearInterval(timer);
  timer = setInterval(check, 15000);
}

export function stopIdleWatch() {
  clearInterval(timer);
  timer = null;
}
