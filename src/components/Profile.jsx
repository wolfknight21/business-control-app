// Perfil del usuario activo: foto, nombre y contraseña
import { useState, useMemo } from 'react';
import { passwordProblem } from '../lib/password.js';
import { PasswordHint } from './PasswordHint.jsx';
import { ThemePicker } from './ThemePicker.jsx';
import { sb, check } from '../lib/supabase.js';
import { useAppState, ROLE_LABEL } from '../lib/state.js';
import { toast, showError, openModal } from '../lib/feedback.js';
import { uploadImage } from '../lib/data.js';
import { saveMyProfile } from '../lib/auth.js';
import { Avatar } from './Avatar.jsx';
import { Modal } from './Modal.jsx';

// Bloque para cambiar la foto del usuario activo
export function PhotoBlock() {
  const { profile: p } = useAppState();
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : undefined), [file]);

  async function save() {
    setBusy(true);
    try {
      const url = await uploadImage(file, 'avatars');
      await saveMyProfile({ avatar_url: url });
      setFile(null);
      toast('Foto de perfil actualizada.');
    } catch (e) { showError(e); }
    setBusy(false);
  }
  async function remove() {
    try { await saveMyProfile({ avatar_url: '' }); toast('Foto quitada.'); } catch (e) { showError(e); }
  }

  return (
    <div className="profile-photo">
      <div data-avatar-preview><Avatar profile={p} size={96} src={preview} /></div>
      <div className="grid" style={{ gap: 8 }}>
        <div><strong>{p.full_name || p.email}</strong><div className="label-caps">{ROLE_LABEL[p.role]} · {p.email}</div></div>
        <label className="btn btn-sm" style={{ width: 'max-content' }}>Elegir foto
          <input type="file" accept="image/*" data-avatar-file hidden onChange={(e) => setFile(e.target.files[0] || null)} />
        </label>
        <div className="toolbar">
          <button className="btn btn-sm btn-primary" data-avatar-save disabled={!file || busy} onClick={save}>Guardar foto</button>
          {p.avatar_url && <button className="btn btn-sm btn-ghost" data-avatar-remove onClick={remove}>Quitar foto</button>}
        </div>
      </div>
    </div>
  );
}

function ProfileModal({ close }) {
  const { profile: p } = useAppState();
  const [name, setName] = useState(p.full_name || '');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');

  async function saveName() {
    if (!name.trim()) return;
    try { await saveMyProfile({ full_name: name.trim() }); toast('Nombre actualizado.'); } catch (e) { showError(e); }
  }
  async function savePass() {
    const problem = passwordProblem(p1, { email: p.email || '' });
    if (problem) { toast(problem, 'error'); return; }
    if (p1 !== p2) { toast('Las contraseñas no coinciden.', 'error'); return; }
    try { check(await sb.auth.updateUser({ password: p1 })); setP1(''); setP2(''); toast('Contraseña cambiada.'); } catch (e) { showError(e); }
  }

  const hr = <hr style={{ border: 0, borderTop: '1px solid var(--line)', width: '100%' }} />;
  return (
    <Modal title="Mi perfil" onClose={close} footer={<button className="btn" onClick={close}>Cerrar</button>}>
      <PhotoBlock />
      {hr}
      <label className="field"><span>Nombre completo</span><input data-name value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="toolbar"><span className="spacer" /><button className="btn btn-sm" data-save-name onClick={saveName}>Guardar nombre</button></div>
      {hr}
      <div className="form-grid">
        <label className="field"><span>Nueva contraseña</span><input type="password" data-p1 autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} /></label>
        <label className="field"><span>Repetir contraseña</span><input type="password" data-p2 autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></label>
      </div>
      {p1 && <PasswordHint value={p1} />}
      <div className="toolbar"><span className="spacer" /><button className="btn btn-sm" data-save-pass onClick={savePass}>Cambiar contraseña</button></div>
      {hr}
      <div className="field"><span>Color de botones y menú</span></div>
      <ThemePicker />
    </Modal>
  );
}

export function openProfile() {
  return openModal((close) => <ProfileModal close={close} />);
}
