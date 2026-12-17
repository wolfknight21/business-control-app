// Registro de errores: guarda la información técnica en la tabla error_log
import { sb } from './supabase.js?v=mxrzm7hl';

let lastSent = 0;

export async function logError(err, context = {}) {
  try {
    // Evita llenar la tabla si algo falla en bucle
    if (Date.now() - lastSent < 2000) return;
    lastSent = Date.now();
    await sb.from('error_log').insert({
      message: String(err?.message || err).slice(0, 1000),
      stack: String(err?.stack || '').slice(0, 4000),
      context,
      url: location.href,
      user_agent: navigator.userAgent
    });
  } catch { /* si no se puede registrar, no hay nada más que hacer */ }
}

export function installErrorHandlers() {
  window.addEventListener('error', (e) => logError(e.error || e.message, { source: 'window.error' }));
  window.addEventListener('unhandledrejection', (e) => logError(e.reason, { source: 'unhandledrejection' }));
}
