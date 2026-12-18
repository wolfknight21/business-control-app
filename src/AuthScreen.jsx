// Entrar, crear cuenta, recuperar y cambiar contraseña
import { useState } from 'react';
import { passwordProblem } from './lib/password.js';
import { PasswordHint } from './components/PasswordHint.jsx';
import { sb, check, translateError } from './lib/supabase.js';
import { state, useAppState } from './lib/state.js';
import { toast } from './lib/feedback.js';
import { logError } from './lib/logger.js';
import { clearActivity } from './lib/idle.js';
import { appUrl } from './App.jsx';

const LOCK_KEY = 'cn-login-lock';
const LOCK_MINUTES = 15;

function lockInfo(email) {
  const all = JSON.parse(localStorage.getItem(LOCK_KEY) || '{}');
  return { all, rec: all[email.toLowerCase()] || { fails: 0, until: 0 } };
}
function saveLock(email, rec) {
  const { all } = lockInfo(email);
  all[email.toLowerCase()] = rec;
  localStorage.setItem(LOCK_KEY, JSON.stringify(all));
}

async function doLogin(email, password) {
  const max = state.settings?.max_login_attempts || 5;
  const { rec } = lockInfo(email);
  if (rec.until > Date.now()) {
    const min = Math.ceil((rec.until - Date.now()) / 60000);
    throw new Error(`Demasiados intentos fallidos. Vuelve a intentar en ${min} minuto${min === 1 ? '' : 's'}.`);
  }
  clearActivity();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    rec.fails += 1;
    if (rec.fails >= max) { rec.until = Date.now() + LOCK_MINUTES * 60000; rec.fails = 0; }
    saveLock(email, rec);
    logError(new Error('Intento de acceso fallido'), { email, fails: rec.fails });
    const left = max - rec.fails;
    throw new Error(rec.until > Date.now()
      ? `Demasiados intentos fallidos. El acceso queda bloqueado ${LOCK_MINUTES} minutos.`
      : `${translateError(error.message)} Te quedan ${left} intento${left === 1 ? '' : 's'}.`);
  }
  saveLock(email, { fails: 0, until: 0 });
}

const TITLES = { login: 'Entrar', signup: 'Crear cuenta', reset: 'Recuperar contraseña', newpass: 'Nueva contraseña' };
const HELP = {
  signup: 'La primera cuenta queda como administrador. Las siguientes esperan a que un administrador las active.',
  reset: 'Te mandamos un enlace a tu correo para cambiar la contraseña.',
  newpass: 'Escribe tu nueva contraseña.',
  login: 'Usa el correo y la contraseña que te dio el administrador.'
};

export function AuthScreen({ mode, notice: initialNotice, onMode, onPasswordChanged }) {
  const { settings } = useAppState();
  const [notice, setNotice] = useState(initialNotice || '');
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState('');
  const isNew = mode === 'signup' || mode === 'newpass';

  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const bad = [...form.querySelectorAll('input')].find((i) => !i.checkValidity());
    if (bad) { bad.reportValidity(); return; }
    const v = Object.fromEntries(new FormData(form));
    if (isNew) {
      const problem = passwordProblem(v.password, { email: v.email || '' });
      if (problem) { setNotice('!' + problem); return; }
    }
    setBusy(true);
    try {
      if (mode === 'login') await doLogin(v.email.trim(), v.password);
      else if (mode === 'signup') {
        const res = check(await sb.auth.signUp({ email: v.email.trim(), password: v.password, options: { data: { full_name: v.full_name.trim() }, emailRedirectTo: appUrl() } }));
        if (!res.session) onMode('login', 'Cuenta creada. Revisa tu correo para confirmarla y luego entra.');
      } else if (mode === 'reset') {
        check(await sb.auth.resetPasswordForEmail(v.email.trim(), { redirectTo: appUrl() }));
        onMode('login', 'Si el correo existe, te llegará un enlace para cambiar la contraseña.');
      } else if (mode === 'newpass') {
        check(await sb.auth.updateUser({ password: v.password }));
        localStorage.removeItem(LOCK_KEY);
        toast('Contraseña actualizada.');
        onPasswordChanged();
      }
    } catch (err) {
      setNotice('!' + err.message);
      setBusy(false);
    }
  }

  const link = (m, text) => <a href="#" data-mode={m} onClick={(e) => { e.preventDefault(); onMode(m); }}>{text}</a>;
  return (
    <div className="auth">
      <aside className="auth-side">
        <div className="label-caps">{settings?.business_name || 'Mi Negocio'}</div>
        <h1>Ventas, inventario y caja en un solo lugar.</h1>
        <div className="label-caps">Control de Negocio</div>
      </aside>
      <main className="auth-main">
        <form className="auth-card" id="auth-form" noValidate onSubmit={submit}>
          <div>
            <h2>{TITLES[mode]}</h2>
            <p className="muted small">{HELP[mode]}</p>
          </div>
          {notice && <div className={`alert ${notice.startsWith('!') ? 'alert-danger' : 'alert-success'}`}>{notice.replace(/^!/, '')}</div>}
          {mode === 'signup' && <label className="field"><span>Nombre completo</span><input name="full_name" required autoComplete="name" /></label>}
          {mode !== 'newpass' && <label className="field"><span>Correo</span><input name="email" type="email" required autoComplete="email" autoFocus /></label>}
          {mode !== 'reset' && <label className="field"><span>Contraseña</span><input name="password" type="password" required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} autoFocus={mode === 'newpass'} value={pw} onChange={(e) => setPw(e.target.value)} /></label>}
          {isNew && <PasswordHint value={pw} />}
          <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={busy}>{TITLES[mode]}</button>
          <div className="toolbar small">
            {mode === 'login'
              ? <>{link('signup', 'Crear cuenta')}<span className="spacer" />{link('reset', 'Olvidé mi contraseña')}</>
              : mode !== 'newpass' ? link('login', 'Volver a entrar') : null}
          </div>
        </form>
      </main>
    </div>
  );
}
