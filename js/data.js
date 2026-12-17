// Consultas comunes y control de acciones sensibles
import { sb, check } from './supabase.js?v=mxrzm7hl';
import { state, isAdmin } from './state.js?v=mxrzm7hl';
import { promptDialog, confirmDialog, toast } from './ui.js?v=mxrzm7hl';

export const fetchAll = async (table, select = '*', order = 'name') =>
  check(await sb.from(table).select(select).order(order, { ascending: true }));

export const lookup = (rows, key = 'id', label = 'name') => Object.fromEntries((rows || []).map((r) => [r[key], r[label]]));

export async function profilesMap() {
  const { data } = await sb.from('profiles').select('id, full_name, email');
  return Object.fromEntries((data || []).map((p) => [p.id, p.full_name || p.email]));
}

// Acciones sensibles (eliminar, anular, modificar registros importantes).
// El administrador confirma con su contraseña. Los demás roles envían
// una solicitud de autorización que el administrador aprueba después.
export async function sensitiveAction({ action, entity, entityId, summary, payload = {}, run }) {
  if (isAdmin()) {
    const ok = await confirmDialog(`${summary}. Esta acción queda registrada en la auditoría.`, { okText: 'Continuar', danger: true });
    if (!ok) return false;
    const pass = await promptDialog('Confirma con tu contraseña', { label: 'Contraseña', type: 'password', okText: 'Autorizar' });
    if (pass === null) return false;
    const { reauth } = await import('./app.js?v=mxrzm7hl');
    await reauth(pass);
    await run();
    return true;
  }
  const reason = await promptDialog('Esta acción necesita autorización', { label: 'Motivo de la solicitud', okText: 'Enviar solicitud' });
  if (reason === null) return false;
  check(await sb.from('approval_requests').insert({
    action, entity, entity_id: String(entityId), summary,
    payload: { ...payload, reason }, requested_by: state.profile.id
  }));
  toast('Solicitud enviada. Un administrador debe aprobarla.');
  return false;
}

// Sube una imagen a Supabase Storage y devuelve la URL pública
export async function uploadImage(file, folder = 'products') {
  const { IMAGE_BUCKET } = await import('./config.js?v=mxrzm7hl');
  if (file.size > 3 * 1024 * 1024) throw new Error('La imagen pesa más de 3 MB. Usa una más liviana.');
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  check(await sb.storage.from(IMAGE_BUCKET).upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type }));
  return sb.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}

// Promociones vigentes en este momento con sus productos
export async function activePromotions() {
  const now = new Date().toISOString();
  const promos = check(await sb.from('promotions').select('*, promotion_products(product_id)').eq('active', true));
  return promos.filter((p) => (!p.starts_at || p.starts_at <= now) && (!p.ends_at || p.ends_at >= now));
}

// Supabase devuelve como máximo 1000 filas por consulta; esto trae todas por páginas.
// makeQuery() debe devolver una consulta nueva cada vez (sin .range ni .limit).
export async function fetchPaged(makeQuery, pageSize = 1000) {
  const out = [];
  for (let from = 0; ; from += pageSize) {
    const page = check(await makeQuery().range(from, from + pageSize - 1));
    out.push(...page);
    if (page.length < pageSize) break;
  }
  return out;
}
