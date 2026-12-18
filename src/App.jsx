// Punto de entrada: sesión, pantallas de acceso y protección de la sesión
import { useEffect, useState, useCallback, useRef } from 'react';
import { loadUserTheme } from './lib/theme.js';
import { HashRouter } from 'react-router-dom';
import { sb } from './lib/supabase.js';
import { state, setState } from './lib/state.js';
import { loadSettings, refreshBadges } from './lib/auth.js';
import { closeAllModals } from './lib/feedback.js';
import { idleExpired, clearActivity, startIdleWatch, stopIdleWatch } from './lib/idle.js';
import { translateError } from './lib/supabase.js';
import { FeedbackHost } from './components/FeedbackHost.jsx';
import { AuthScreen } from './AuthScreen.jsx';
import { Layout } from './Layout.jsx';

// Enlaces que manda Supabase por correo (recuperar contraseña, confirmar cuenta).
// Se leen antes de que el menú use la parte # de la dirección.
const urlInfo = new URLSearchParams((location.hash.startsWith('#/') ? '' : location.hash.slice(1)) + '&' + location.search.slice(1));
const flags = { recovery: urlInfo.get('type') === 'recovery', linkError: urlInfo.get('error_description') };
const isAuthHash = () => /access_token=|error_description=|type=recovery/.test(location.hash);
export const appUrl = () => location.origin + location.pathname;

const IDLE_NOTICE = '!La sesión se cerró por inactividad.';

async function loadProfile(user) {
  const { data } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
  return data;
}

export function App() {
  // view: loading | auth | app | fatal
  const [view, setView] = useState({ name: 'loading' });
  const booting = useRef(false);

  const showAuth = useCallback((mode = 'login', notice = '') => {
    stopIdleWatch();
    closeAllModals();
    setState({ profile: null });
    setView({ name: 'auth', mode, notice });
  }, []);

  const boot = useCallback(async () => {
    if (booting.current) return;
    booting.current = true;
    try {
      await loadSettings();
      const { data: { session } } = await sb.auth.getSession();
      setState({ session });
      if (flags.linkError) {
        const msg = /expired|invalid/i.test(flags.linkError) ? 'El enlace del correo ya venció o ya se usó. Pide uno nuevo.' : flags.linkError;
        flags.linkError = null;
        history.replaceState(null, '', appUrl());
        return showAuth('login', '!' + msg);
      }
      if (!session) return showAuth(flags.recovery ? 'reset' : 'login', flags.recovery ? '!El enlace ya no es válido. Pide uno nuevo.' : '');
      if (flags.recovery) return showAuth('newpass');
      if (idleExpired()) {
        clearActivity();
        await sb.auth.signOut();
        return showAuth('login', IDLE_NOTICE);
      }
      if (isAuthHash()) history.replaceState(null, '', appUrl() + '#/inicio');
      const profile = await loadProfile(session.user);
      if (!profile) {
        await sb.auth.signOut();
        return showAuth('login', '!No se encontró el perfil de esta cuenta. Revisa que la base de datos esté configurada (supabase/schema.sql).');
      }
      if (!profile.active) {
        await sb.auth.signOut();
        return showAuth('login', '!Tu cuenta todavía no está activa. Pide a un administrador que la active.');
      }
      setState({ profile });
      loadUserTheme(profile.id);
      startIdleWatch(async () => { await sb.auth.signOut(); showAuth('login', IDLE_NOTICE); });
      if (!location.hash || isAuthHash()) location.hash = '#/inicio';
      setView({ name: 'app' });
      refreshBadges();
    } catch (err) {
      setView({ name: 'fatal', message: translateError(err.message || String(err)) });
    } finally {
      booting.current = false;
    }
  }, [showAuth]);

  useEffect(() => {
    const { data: { subscription } } = sb.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') { flags.recovery = true; showAuth('newpass'); return; }
      if (event === 'SIGNED_IN' && !state.profile && !flags.recovery) setTimeout(boot, 0);
      if (event === 'SIGNED_OUT') { setState({ profile: null }); stopIdleWatch(); clearActivity(); }
    });
    boot();
    return () => subscription?.unsubscribe?.();
  }, [boot, showAuth]);

  const logout = useCallback(async () => { await sb.auth.signOut(); showAuth('login'); }, [showAuth]);

  let content;
  if (view.name === 'loading') content = <div className="loading">Cargando…</div>;
  else if (view.name === 'fatal') {
    content = (
      <div className="auth-main" style={{ minHeight: '100vh' }}>
        <div className="auth-card">
          <h2>No se pudo iniciar</h2>
          <div className="alert alert-danger">{view.message}</div>
          <p className="muted small">Si es la primera vez, revisa que hayas ejecutado supabase/schema.sql en tu proyecto de Supabase.</p>
          <button className="btn btn-primary" onClick={() => location.reload()}>Reintentar</button>
        </div>
      </div>
    );
  } else if (view.name === 'auth') {
    content = <AuthScreen key={view.mode + view.notice} mode={view.mode} notice={view.notice}
      onMode={(m, n = '') => setView({ name: 'auth', mode: m, notice: n })}
      onPasswordChanged={() => { flags.recovery = false; history.replaceState(null, '', appUrl() + '#/inicio'); boot(); }} />;
  } else {
    content = <HashRouter><Layout onLogout={logout} /></HashRouter>;
  }

  return <>{content}<FeedbackHost /></>;
}
