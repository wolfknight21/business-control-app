// Punto de entrada: sesión, navegación y protección de la sesión
import { sb, check, translateError } from './supabase.js?v=mxrzm7hl';
import { state, ROLE_LABEL, is } from './state.js?v=mxrzm7hl';
import { esc, toast, showError, $ } from './ui.js?v=mxrzm7hl';
import { installErrorHandlers, logError } from './logger.js?v=mxrzm7hl';

installErrorHandlers();

// Enlaces que manda Supabase por correo (recuperar contraseña, confirmar cuenta).
// Se leen antes de que el menú use la parte # de la dirección.
const urlInfo = new URLSearchParams((location.hash.startsWith('#/') ? '' : location.hash.slice(1)) + '&' + location.search.slice(1));
let recoveryMode = urlInfo.get('type') === 'recovery';
const authLinkError = urlInfo.get('error_description');
const isAuthHash = () => /access_token=|error_description=|type=recovery/.test(location.hash);
const appUrl = () => location.origin + location.pathname;

const app = document.getElementById('app');

// ---------- Menú y permisos por rol ----------
// roles: quién puede entrar a cada pantalla
const ROUTES = [
  { group: 'Operación' },
  { path: 'inicio', label: 'Inicio', roles: ['admin', 'supervisor', 'cajero', 'vendedor'], mod: 'dashboard' },
  { path: 'vender', label: 'Punto de venta', roles: ['admin', 'supervisor', 'cajero', 'vendedor'], mod: 'pos' },
  { path: 'ventas', label: 'Ventas', roles: ['admin', 'supervisor', 'cajero', 'vendedor'], mod: 'sales' },
  { path: 'facturas', label: 'Facturas', roles: ['admin', 'supervisor', 'cajero'], mod: 'invoices' },
  { path: 'caja', label: 'Caja', roles: ['admin', 'supervisor', 'cajero'], mod: 'cash' },
  { path: 'devoluciones', label: 'Devoluciones', roles: ['admin', 'supervisor', 'cajero', 'vendedor'], mod: 'returns' },
  { group: 'Inventario' },
  { path: 'productos', label: 'Productos', roles: ['admin', 'supervisor', 'cajero', 'vendedor'], mod: 'products', badge: 'lowStock' },
  { path: 'movimientos', label: 'Entradas y salidas', roles: ['admin', 'supervisor', 'cajero'], mod: 'movements' },
  { path: 'catalogos', label: 'Categorías y marcas', roles: ['admin', 'supervisor'], mod: 'catalogs' },
  { path: 'promociones', label: 'Promociones', roles: ['admin', 'supervisor'], mod: 'promotions' },
  { group: 'Compras y gastos' },
  { path: 'compras', label: 'Compras', roles: ['admin', 'supervisor', 'cajero'], mod: 'purchases' },
  { path: 'proveedores', label: 'Proveedores', roles: ['admin', 'supervisor', 'cajero'], mod: 'suppliers' },
  { path: 'gastos', label: 'Gastos', roles: ['admin', 'supervisor', 'cajero'], mod: 'expenses' },
  { group: 'Personas' },
  { path: 'clientes', label: 'Clientes', roles: ['admin', 'supervisor', 'cajero', 'vendedor'], mod: 'customers' },
  { path: 'usuarios', label: 'Usuarios y roles', roles: ['admin', 'supervisor'], mod: 'users' },
  { group: 'Análisis' },
  { path: 'reportes', label: 'Reportes', roles: ['admin', 'supervisor', 'cajero'], mod: 'reports' },
  { group: 'Administración' },
  { path: 'autorizaciones', label: 'Autorizaciones', roles: ['admin'], mod: 'approvals', badge: 'pendingApprovals' },
  { path: 'auditoria', label: 'Historial y auditoría', roles: ['admin'], mod: 'audit' },
  { path: 'respaldos', label: 'Copias de seguridad', roles: ['admin'], mod: 'backups' },
  { path: 'configuracion', label: 'Configuración', roles: ['admin'], mod: 'settings' }
];

const allowed = () => ROUTES.filter((r) => r.path && is(...r.roles));

// ---------- Configuración del negocio ----------
export async function loadSettings() {
  const { data } = await sb.from('business_settings').select('*').eq('id', 1).maybeSingle();
  state.settings = data || { business_name: 'Mi Negocio', currency_symbol: 'Q', tax_name: 'IVA', tax_rate: 12, prices_include_tax: true, session_timeout_min: 15, max_login_attempts: 5 };
  return state.settings;
}

// ---------- Inicio de sesión ----------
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

function renderAuth(mode = 'login', notice = '') {
  const biz = state.settings?.business_name || 'Mi Negocio';
  const titles = { login: 'Entrar', signup: 'Crear cuenta', reset: 'Recuperar contraseña', newpass: 'Nueva contraseña' };
  app.innerHTML = `
  <div class="auth">
    <aside class="auth-side">
      <div class="label-caps">${esc(biz)}</div>
      <h1>Ventas, inventario y caja en un solo lugar.</h1>
      <div class="label-caps">Control de Negocio</div>
    </aside>
    <main class="auth-main">
      <form class="auth-card" id="auth-form" novalidate>
        <div>
          <h2>${titles[mode]}</h2>
          <p class="muted small">${mode === 'signup'
            ? 'La primera cuenta queda como administrador. Las siguientes esperan a que un administrador las active.'
            : mode === 'reset' ? 'Te mandamos un enlace a tu correo para cambiar la contraseña.'
            : mode === 'newpass' ? 'Escribe tu nueva contraseña.'
            : 'Usa el correo y la contraseña que te dio el administrador.'}</p>
        </div>
        ${notice ? `<div class="alert ${notice.startsWith('!') ? 'alert-danger' : 'alert-success'}">${esc(notice.replace(/^!/, ''))}</div>` : ''}
        ${mode === 'signup' ? '<label class="field"><span>Nombre completo</span><input name="full_name" required autocomplete="name"></label>' : ''}
        ${mode !== 'newpass' ? '<label class="field"><span>Correo</span><input name="email" type="email" required autocomplete="email"></label>' : ''}
        ${mode !== 'reset' ? `<label class="field"><span>Contraseña</span><input name="password" type="password" required minlength="6" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}"></label>` : ''}
        <button class="btn btn-primary btn-lg btn-block" type="submit">${titles[mode]}</button>
        <div class="toolbar small">
          ${mode === 'login'
            ? '<a href="#" data-mode="signup">Crear cuenta</a><span class="spacer"></span><a href="#" data-mode="reset">Olvidé mi contraseña</a>'
            : mode !== 'newpass' ? '<a href="#" data-mode="login">Volver a entrar</a>' : ''}
        </div>
      </form>
    </main>
  </div>`;

  app.querySelectorAll('[data-mode]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); renderAuth(a.dataset.mode); }));
  const form = $('#auth-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const bad = [...form.querySelectorAll('input')].find((i) => !i.checkValidity());
    if (bad) { bad.reportValidity(); return; }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    const v = Object.fromEntries(new FormData(form));
    try {
      if (mode === 'login') await doLogin(v.email.trim(), v.password);
      else if (mode === 'signup') {
        const res = check(await sb.auth.signUp({ email: v.email.trim(), password: v.password, options: { data: { full_name: v.full_name.trim() }, emailRedirectTo: appUrl() } }));
        if (!res.session) renderAuth('login', 'Cuenta creada. Revisa tu correo para confirmarla y luego entra.');
      } else if (mode === 'reset') {
        check(await sb.auth.resetPasswordForEmail(v.email.trim(), { redirectTo: appUrl() }));
        renderAuth('login', 'Si el correo existe, te llegará un enlace para cambiar la contraseña.');
      } else if (mode === 'newpass') {
        check(await sb.auth.updateUser({ password: v.password }));
        recoveryMode = false;
        localStorage.removeItem(LOCK_KEY);
        history.replaceState(null, '', appUrl() + '#/inicio');
        toast('Contraseña actualizada.');
        boot();
      }
    } catch (err) {
      renderAuth(mode, '!' + err.message);
    }
  });
  form.querySelector('input')?.focus();
}

async function doLogin(email, password) {
  const max = state.settings?.max_login_attempts || 5;
  const { rec } = lockInfo(email);
  if (rec.until > Date.now()) {
    const min = Math.ceil((rec.until - Date.now()) / 60000);
    throw new Error(`Demasiados intentos fallidos. Vuelve a intentar en ${min} minuto${min === 1 ? '' : 's'}.`);
  }
  localStorage.removeItem('cn-last-activity');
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

// Pide la contraseña otra vez antes de una acción sensible
export async function reauth(password) {
  const { error } = await sb.auth.signInWithPassword({ email: state.profile.email, password });
  if (error) throw new Error('Contraseña incorrecta.');
}

// ---------- Cierre de sesión por inactividad ----------
// La última actividad se guarda en el navegador. Así cuenta también el tiempo con
// la pestaña cerrada, la computadora suspendida o varias pestañas abiertas.
const ACTIVITY_KEY = 'cn-last-activity';
let idleTimer, idleWatching = false, lastWrite = 0, warned = false;
const idleLimit = () => Math.max(1, Number(state.settings?.session_timeout_min || 15)) * 60000;
const lastActivity = () => Number(localStorage.getItem(ACTIVITY_KEY) || 0);
export function idleExpired() {
  const last = lastActivity();
  return last > 0 && Date.now() - last > idleLimit();
}
function markActivity() {
  const now = Date.now();
  if (now - lastWrite < 5000) return;
  lastWrite = now; warned = false;
  localStorage.setItem(ACTIVITY_KEY, String(now));
}
async function idleLogout() {
  clearInterval(idleTimer); idleTimer = null;
  localStorage.removeItem(ACTIVITY_KEY);
  document.querySelectorAll('dialog').forEach((d) => d.close());
  await sb.auth.signOut();
  renderAuth('login', '!La sesión se cerró por inactividad.');
}
function checkIdle() {
  if (!state.profile) return;
  const left = idleLimit() - (Date.now() - lastActivity());
  if (left <= 0) idleLogout();
  else if (left <= 60000 && !warned) { warned = true; toast('Tu sesión se cerrará en 1 minuto si no hay actividad.', 'warn'); }
}
function startIdleWatch() {
  if (!idleWatching) {
    ['click', 'keydown', 'mousemove', 'touchstart', 'scroll'].forEach((ev) => document.addEventListener(ev, markActivity, { passive: true }));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkIdle(); });
    idleWatching = true;
  }
  lastWrite = 0; markActivity();
  clearInterval(idleTimer);
  idleTimer = setInterval(checkIdle, 15000);
}

// ---------- Estructura principal ----------
function renderShell() {
  const p = state.profile;
  const s = state.settings;
  app.innerHTML = `
  <div class="shell" id="shell">
    <aside class="sidebar">
      <div class="brand">
        ${s.logo_url ? `<img src="${esc(s.logo_url)}" alt="">` : `<div class="brand-mark">${esc((s.business_name || 'CN').slice(0, 2).toUpperCase())}</div>`}
        <div class="brand-name">${esc(s.business_name)}</div>
      </div>
      <nav class="nav" id="nav"></nav>
      <div class="sidebar-foot">
        <button class="btn btn-sm" id="logout">Cerrar sesión</button>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <div class="topbar-left">
          <button class="btn btn-sm menu-btn" id="menu-btn" aria-label="Abrir menú">Menú</button>
          <div>
            <div class="label-caps" id="crumb"></div>
            <h2 id="page-title"></h2>
          </div>
        </div>
        <div class="topbar-right">
          <div class="toolbar" id="page-actions"></div>
          <button class="user-box" id="user-box" title="Mi perfil"></button>
        </div>
      </header>
      <section class="content" id="view"></section>
    </div>
  </div>`;
  renderNav();
  renderUserBox();
  $('#user-box').addEventListener('click', async () => (await import('./profile.js?v=mxrzm7hl')).openProfile());
  $('#logout').addEventListener('click', async () => { await sb.auth.signOut(); renderAuth('login'); });
  $('#menu-btn').addEventListener('click', () => $('#shell').classList.toggle('nav-open'));
  $('#shell').addEventListener('click', (e) => {
    if (e.target.closest('.nav a')) $('#shell').classList.remove('nav-open');
  });
}

// Usuario activo arriba a la derecha
export async function renderUserBox() {
  const box = $('#user-box');
  if (!box) return;
  const { avatarHtml } = await import('./profile.js?v=mxrzm7hl');
  const p = state.profile;
  box.innerHTML = `${avatarHtml(p, 36)}<span class="user-box-text"><strong>${esc(p.full_name || p.email)}</strong><span class="label-caps">${ROLE_LABEL[p.role]}</span></span>`;
}

function renderNav() {
  const nav = $('#nav');
  if (!nav) return;
  const current = currentPath();
  let html = '';
  let pendingGroup = null;
  for (const r of ROUTES) {
    if (r.group) { pendingGroup = r.group; continue; }
    if (!is(...r.roles)) continue;
    if (pendingGroup) { html += `<div class="nav-group label-caps">${pendingGroup}</div>`; pendingGroup = null; }
    const count = r.badge ? state[r.badge] : 0;
    html += `<a href="#/${r.path}" class="${current === r.path ? 'active' : ''}">${r.label}${count ? `<span class="count">${count}</span>` : ''}</a>`;
  }
  nav.innerHTML = html;
}

// Contadores del menú: stock bajo y autorizaciones pendientes
export async function refreshBadges() {
  try {
    const { data } = await sb.from('products').select('stock, min_stock').eq('active', true);
    state.lowStock = (data || []).filter((p) => Number(p.stock) <= Number(p.min_stock)).length;
    if (is('admin')) {
      const { count } = await sb.from('approval_requests').select('id', { count: 'exact', head: true }).eq('status', 'pendiente');
      state.pendingApprovals = count || 0;
    }
    renderNav();
  } catch (e) { logError(e, { source: 'refreshBadges' }); }
}

// ---------- Navegación ----------
const currentPath = () => (location.hash.replace(/^#\/?/, '').split('?')[0] || 'inicio');

let renderToken = 0;
async function route() {
  if (!state.profile || isAuthHash()) return;
  const path = currentPath();
  const r = allowed().find((x) => x.path === path);
  if (!r) { location.hash = '#/inicio'; return; }
  renderNav();
  const token = ++renderToken;
  const view = $('#view');
  const group = (() => { let g = ''; for (const x of ROUTES) { if (x.group) g = x.group; if (x === r) return g; } return ''; })();
  $('#crumb').textContent = group;
  $('#page-title').textContent = r.label;
  $('#page-actions').innerHTML = '';
  view.innerHTML = '<div class="loading">Cargando…</div>';
  document.title = `${r.label} · ${state.settings.business_name}`;
  try {
    const mod = await import(`./modules/${r.mod}.js?v=mxrzm7hl`);
    if (token !== renderToken) return;
    // Cada pantalla recibe su propio contenedor: al cambiar de pantalla queda desconectado
    const holder = document.createElement('div');
    holder.className = 'view-root';
    view.replaceChildren(holder);
    await mod.render(holder, { actions: $('#page-actions'), params: new URLSearchParams(location.hash.split('?')[1] || '') });
  } catch (err) {
    if (token !== renderToken) return;
    logError(err, { route: path });
    view.innerHTML = `<div class="alert alert-danger">No se pudo cargar esta pantalla: ${esc(err.message)}</div>`;
  }
}

window.addEventListener('hashchange', route);

// ---------- Arranque ----------
async function loadProfile(user) {
  const { data, error } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (error) throw error;
  return data;
}

let booting = false;
export async function boot() {
  if (booting) return;
  booting = true;
  try {
    await loadSettings();
    const { data: { session } } = await sb.auth.getSession();
    state.session = session;
    if (authLinkError) {
      history.replaceState(null, '', appUrl());
      renderAuth('login', '!' + (/expired|invalid/i.test(authLinkError) ? 'El enlace del correo ya venció o ya se usó. Pide uno nuevo.' : authLinkError));
      return;
    }
    if (!session) { state.profile = null; renderAuth(recoveryMode ? 'reset' : 'login', recoveryMode ? '!El enlace ya no es válido. Pide uno nuevo.' : ''); return; }
    if (recoveryMode) { renderAuth('newpass'); return; }
    if (idleExpired()) {
      localStorage.removeItem(ACTIVITY_KEY);
      await sb.auth.signOut();
      renderAuth('login', '!La sesión se cerró por inactividad.');
      return;
    }
    if (isAuthHash()) history.replaceState(null, '', appUrl() + '#/inicio');
    const profile = await loadProfile(session.user);
    if (!profile) {
      await sb.auth.signOut();
      renderAuth('login', '!No se encontró el perfil de esta cuenta. Revisa que la base de datos esté configurada (supabase/schema.sql).');
      return;
    }
    if (!profile.active) {
      await sb.auth.signOut();
      renderAuth('login', '!Tu cuenta todavía no está activa. Pide a un administrador que la active.');
      return;
    }
    state.profile = profile;
    renderShell();
    startIdleWatch();
    if (!location.hash) location.hash = '#/inicio';
    await route();
    refreshBadges();
  } catch (err) {
    logError(err, { source: 'boot' });
    app.innerHTML = `<div class="auth-main" style="min-height:100vh"><div class="auth-card">
      <h2>No se pudo conectar</h2>
      <div class="alert alert-danger">${esc(translateError(err.message || String(err)))}</div>
      <p class="muted small">Si es la primera vez, revisa que hayas ejecutado supabase/schema.sql en tu proyecto de Supabase.</p>
      <button class="btn btn-primary" onclick="location.reload()">Reintentar</button></div></div>`;
  } finally {
    booting = false;
  }
}

sb.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') { recoveryMode = true; renderAuth('newpass'); return; }
  if (event === 'SIGNED_IN' && !state.profile && !recoveryMode) setTimeout(boot, 0);
  if (event === 'SIGNED_OUT') { state.profile = null; clearInterval(idleTimer); idleTimer = null; localStorage.removeItem(ACTIVITY_KEY); }
});

boot().catch(showError);
