import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'cn-auth' }
});

// Cliente aparte para crear cuentas nuevas sin cerrar la sesión del administrador
export function signupClient() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: 'cn-signup' }
  });
}

// Lanza un error legible si Supabase devolvió error
export function check({ data, error }) {
  if (error) throw new Error(translateError(error.message || String(error)));
  return data;
}

export function translateError(msg) {
  const map = [
    [/Invalid login credentials/i, 'Correo o contraseña incorrectos.'],
    [/Email not confirmed/i, 'Falta confirmar el correo. Revisa tu bandeja de entrada.'],
    [/User already registered/i, 'Ese correo ya tiene una cuenta.'],
    [/Password should be at least|Password should contain/i, 'La contraseña es muy débil: usa al menos 10 caracteres con mayúscula, minúscula, número y símbolo.'],
    [/weak password|pwned|known to be weak/i, 'Esa contraseña aparece en filtraciones conocidas. Elige otra.'],
    [/row-level security/i, 'No tienes permiso para hacer esto.'],
    [/duplicate key.*sku/i, 'Ya existe un producto con ese SKU.'],
    [/duplicate key.*barcode/i, 'Ya existe un producto con ese código de barras.'],
    [/duplicate key/i, 'Ese registro ya existe.'],
    [/violates foreign key/i, 'Este registro está en uso en otra parte del sistema.'],
    [/Failed to fetch|NetworkError/i, 'No hay conexión con el servidor.'],
    [/Email address .* is invalid/i, 'Ese correo no puede recibir mensajes: el dominio no existe o no acepta correos. Revisa que esté bien escrito.'],
    [/Email address not authorized/i, 'Supabase todavía no puede enviar correos a esa dirección. Hay que configurar un servicio de correo propio en Supabase (ver el README).'],
    [/rate limit/i, 'Demasiados intentos. Espera un momento y vuelve a intentar.']
  ];
  for (const [re, text] of map) if (re.test(msg)) return text;
  return msg;
}
