// Estructura principal: menú lateral, barra superior y pantalla actual
import { Suspense, useState, useEffect, createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAppState, is, ROLE_LABEL } from './lib/state.js';
import { ROUTES } from './routes.js';
import { Avatar } from './components/Avatar.jsx';
import { openProfile } from './components/Profile.jsx';
import { Loading } from './components/Table.jsx';

const ActionsSlot = createContext(null);

// Botones de la pantalla actual, arriba a la derecha
export function PageActions({ children }) {
  const el = useContext(ActionsSlot);
  return el ? createPortal(children, el) : null;
}

export function Layout({ onLogout }) {
  const s = useAppState();
  const { profile: p, settings } = s;
  const [navOpen, setNavOpen] = useState(false);
  const [actionsEl, setActionsEl] = useState(null);
  const location = useLocation();
  const allowed = ROUTES.filter((r) => r.path && is(...r.roles));
  const current = allowed.find((r) => location.pathname === '/' + r.path);

  useEffect(() => { setNavOpen(false); }, [location.pathname]);

  // En pantallas angostas el menú es un panel que se abre encima. Se cierra solo
  // al cambiar el tamaño de la ventana o girar el teléfono, y con la tecla Esc.
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 960px)');
    const close = () => setNavOpen(false);
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    mq.addEventListener('change', close);
    window.addEventListener('keydown', onKey);
    return () => { mq.removeEventListener('change', close); window.removeEventListener('keydown', onKey); };
  }, []);
  useEffect(() => { document.body.classList.toggle('no-scroll', navOpen); }, [navOpen]);
  useEffect(() => { if (current) document.title = `${current.label} · ${settings.business_name || 'Control de Negocio'}`; }, [current, settings.business_name]);

  // Menú agrupado, solo con las pantallas que el rol puede ver
  const nav = [];
  let pendingGroup = null;
  for (const r of ROUTES) {
    if (r.group) { pendingGroup = r.group; continue; }
    if (!is(...r.roles)) continue;
    if (pendingGroup) { nav.push(<div key={'g-' + pendingGroup} className="nav-group label-caps">{pendingGroup}</div>); pendingGroup = null; }
    const count = r.badge ? s[r.badge] : 0;
    nav.push(<NavLink key={r.path} to={'/' + r.path} onClick={() => setNavOpen(false)}>{r.label}{count ? <span className="count">{count}</span> : null}</NavLink>);
  }

  return (
    <div className={`shell${navOpen ? ' nav-open' : ''}`} id="shell">
      <aside className="sidebar">
        <button className="btn btn-sm nav-close" aria-label="Cerrar menú" onClick={() => setNavOpen(false)}>Cerrar ✕</button>
        <div className="brand">
          {settings.logo_url ? <img src={settings.logo_url} alt="" /> : <div className="brand-mark">{(settings.business_name || 'CN').slice(0, 2).toUpperCase()}</div>}
          <div className="brand-name">{settings.business_name}</div>
        </div>
        <nav className="nav" id="nav">{nav}</nav>
        <div className="sidebar-foot"><button className="btn btn-sm" id="logout" onClick={onLogout}>Cerrar sesión</button></div>
      </aside>
      {navOpen && <div className="nav-backdrop" data-nav-backdrop onClick={() => setNavOpen(false)} />}
      <div className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button className="btn btn-sm menu-btn" aria-label="Abrir menú" aria-expanded={navOpen} onClick={() => setNavOpen((v) => !v)}>☰ Menú</button>
            <div>
              <div className="label-caps" id="crumb">{current?.groupLabel}</div>
              <h2 id="page-title">{current?.label}</h2>
            </div>
          </div>
          <div className="topbar-right">
            <div className="toolbar" id="page-actions" ref={setActionsEl} />
            <button className="user-box" id="user-box" title="Mi perfil" onClick={openProfile}>
              <Avatar profile={p} size={36} />
              <span className="user-box-text"><strong>{p.full_name || p.email}</strong><span className="label-caps">{ROLE_LABEL[p.role]}</span></span>
            </button>
          </div>
        </header>
        <section className="content" id="view">
          <ActionsSlot.Provider value={actionsEl}>
            <Suspense fallback={<Loading />}>
              <Routes>
                {allowed.map((r) => <Route key={r.path} path={'/' + r.path} element={<div className="view-root"><r.page /></div>} />)}
                <Route path="*" element={<Navigate to="/inicio" replace />} />
              </Routes>
            </Suspense>
          </ActionsSlot.Provider>
        </section>
      </div>
    </div>
  );
}
