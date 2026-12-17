// Sesión: configuración, perfil, contraseña y contadores del menú
import { sb } from './supabase.js';
import { state, setState, is } from './state.js';
import { logError } from './logger.js';

const DEFAULT_SETTINGS = { business_name: 'Mi Negocio', currency_symbol: 'Q', tax_name: 'IVA', tax_rate: 12, prices_include_tax: true, session_timeout_min: 15, max_login_attempts: 5 };

export async function loadSettings() {
  const { data } = await sb.from('business_settings').select('*').eq('id', 1).maybeSingle();
  setState({ settings: data || DEFAULT_SETTINGS });
  return state.settings;
}

// Pide la contraseña otra vez antes de una acción sensible
export async function reauth(password) {
  const { error } = await sb.auth.signInWithPassword({ email: state.profile.email, password });
  if (error) throw new Error('Contraseña incorrecta.');
}

// Contadores del menú: stock bajo y autorizaciones pendientes
export async function refreshBadges() {
  try {
    const { data } = await sb.from('products').select('stock, min_stock').eq('active', true);
    const patch = { lowStock: (data || []).filter((p) => Number(p.stock) <= Number(p.min_stock)).length };
    if (is('admin')) {
      const { count } = await sb.from('approval_requests').select('id', { count: 'exact', head: true }).eq('status', 'pendiente');
      patch.pendingApprovals = count || 0;
    }
    setState(patch);
  } catch (e) { logError(e, { source: 'refreshBadges' }); }
}

// Actualiza el perfil del usuario activo (nombre o foto)
export async function saveMyProfile({ full_name = null, avatar_url = null }) {
  const { error } = await sb.rpc('update_my_profile', { p_full_name: full_name, p_avatar_url: avatar_url });
  if (error) throw new Error(error.message);
  const p = { ...state.profile };
  if (full_name) p.full_name = full_name;
  if (avatar_url !== null) p.avatar_url = avatar_url;
  setState({ profile: p });
}
