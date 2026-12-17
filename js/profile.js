// Perfil del usuario activo: foto, nombre y contraseña
import { sb, check } from './supabase.js?v=mxrzm7hl';
import { state, ROLE_LABEL } from './state.js?v=mxrzm7hl';
import { esc, modal, toast, showError } from './ui.js?v=mxrzm7hl';
import { uploadImage } from './data.js?v=mxrzm7hl';

export function initials(p) {
  const n = (p?.full_name || p?.email || '?').trim().split(/\s+/);
  return ((n[0]?.[0] || '') + (n[1]?.[0] || '')).toUpperCase() || '?';
}

export function avatarHtml(p, size = 36) {
  const st = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px`;
  return p?.avatar_url
    ? `<img class="avatar" src="${esc(p.avatar_url)}" alt="" style="${st}">`
    : `<span class="avatar avatar-empty" style="${st}">${esc(initials(p))}</span>`;
}

// Lee la foto elegida y la muestra antes de guardar
function previewFile(input, target, p) {
  input.addEventListener('change', () => {
    const f = input.files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    target.innerHTML = avatarHtml({ ...p, avatar_url: url }, 96);
  });
}

// Bloque reutilizable para cambiar la foto del usuario activo
export function photoBlock() {
  const p = state.profile;
  return `
    <div class="profile-photo">
      <div data-avatar-preview>${avatarHtml(p, 96)}</div>
      <div class="grid" style="gap:8px">
        <div><strong>${esc(p.full_name || p.email)}</strong><div class="label-caps">${ROLE_LABEL[p.role]} · ${esc(p.email)}</div></div>
        <label class="btn btn-sm" style="width:max-content">Elegir foto<input type="file" accept="image/*" data-avatar-file hidden></label>
        <div class="toolbar">
          <button class="btn btn-sm btn-primary" data-avatar-save disabled>Guardar foto</button>
          ${p.avatar_url ? '<button class="btn btn-sm btn-ghost" data-avatar-remove>Quitar foto</button>' : ''}
        </div>
      </div>
    </div>`;
}

export function bindPhotoBlock(root, onDone) {
  const file = root.querySelector('[data-avatar-file]');
  const save = root.querySelector('[data-avatar-save]');
  previewFile(file, root.querySelector('[data-avatar-preview]'), state.profile);
  file.addEventListener('change', () => { save.disabled = !file.files.length; });
  save.addEventListener('click', async () => {
    save.disabled = true;
    try {
      const url = await uploadImage(file.files[0], 'avatars');
      await saveMyProfile({ avatar_url: url });
      toast('Foto de perfil actualizada.');
      onDone?.();
    } catch (e) { showError(e); save.disabled = false; }
  });
  root.querySelector('[data-avatar-remove]')?.addEventListener('click', async () => {
    try { await saveMyProfile({ avatar_url: '' }); toast('Foto quitada.'); onDone?.(); } catch (e) { showError(e); }
  });
}

export async function saveMyProfile({ full_name = null, avatar_url = null }) {
  check(await sb.rpc('update_my_profile', { p_full_name: full_name, p_avatar_url: avatar_url }));
  if (full_name) state.profile.full_name = full_name;
  if (avatar_url !== null) state.profile.avatar_url = avatar_url;
  const { renderUserBox } = await import('./app.js?v=mxrzm7hl');
  renderUserBox();
}

export function openProfile() {
  const p = state.profile;
  const { dialog, close } = modal({
    title: 'Mi perfil',
    body: `
      ${photoBlock()}
      <hr style="border:0;border-top:1px solid var(--line);width:100%">
      <label class="field"><span>Nombre completo</span><input data-name value="${esc(p.full_name)}"></label>
      <div class="toolbar"><span class="spacer"></span><button class="btn btn-sm" data-save-name>Guardar nombre</button></div>
      <hr style="border:0;border-top:1px solid var(--line);width:100%">
      <div class="form-grid">
        <label class="field"><span>Nueva contraseña</span><input type="password" data-p1 minlength="6" autocomplete="new-password"></label>
        <label class="field"><span>Repetir contraseña</span><input type="password" data-p2 minlength="6" autocomplete="new-password"></label>
      </div>
      <div class="toolbar"><span class="spacer"></span><button class="btn btn-sm" data-save-pass>Cambiar contraseña</button></div>`,
    footer: '<button class="btn" data-close>Cerrar</button>'
  });
  bindPhotoBlock(dialog, () => { close(); openProfile(); });
  dialog.querySelector('[data-save-name]').addEventListener('click', async () => {
    const v = dialog.querySelector('[data-name]').value.trim();
    if (!v) return;
    try { await saveMyProfile({ full_name: v }); toast('Nombre actualizado.'); } catch (e) { showError(e); }
  });
  dialog.querySelector('[data-save-pass]').addEventListener('click', async () => {
    const a = dialog.querySelector('[data-p1]').value, b = dialog.querySelector('[data-p2]').value;
    if (a.length < 6) { toast('La contraseña debe tener al menos 6 caracteres.', 'error'); return; }
    if (a !== b) { toast('Las contraseñas no coinciden.', 'error'); return; }
    try {
      check(await sb.auth.updateUser({ password: a }));
      dialog.querySelector('[data-p1]').value = dialog.querySelector('[data-p2]').value = '';
      toast('Contraseña cambiada.');
    } catch (e) { showError(e); }
  });
}
