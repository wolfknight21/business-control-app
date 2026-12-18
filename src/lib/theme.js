// Color de botones y menú. Cada usuario elige el suyo y se guarda en este navegador.
// Solo colores oscuros: todos dejan la letra clara con contraste de 6 a 1 o más (la norma pide 4.5).
import { state } from './state.js';

export const THEMES = [
  ['negro', 'Negro', '#141413'], ['grafito', 'Grafito', '#3F3F46'], ['pizarra', 'Pizarra', '#334155'],
  ['marino', 'Azul marino', '#1E3A8A'], ['azul', 'Azul', '#1D4ED8'], ['petroleo', 'Verde petróleo', '#115E59'],
  ['bosque', 'Verde bosque', '#166534'], ['oliva', 'Oliva', '#4D5B23'], ['morado', 'Morado', '#6B21A8'],
  ['ciruela', 'Ciruela', '#86198F'], ['vino', 'Vino', '#9F1239'], ['terracota', 'Terracota', '#9A3412'], ['cafe', 'Café', '#78350F']
];
const LAST = 'cn-theme-last'; // para la pantalla de inicio de sesión
const key = (id) => `cn-theme-${id}`;
const hexOf = (id) => (THEMES.find((t) => t[0] === id) || THEMES[0])[2];

export function applyTheme(id) {
  document.documentElement.style.setProperty('--accent', hexOf(id));
}

export function currentTheme() {
  const id = state.profile?.id;
  return (id && localStorage.getItem(key(id))) || localStorage.getItem(LAST) || 'negro';
}

export function setTheme(id) {
  if (state.profile?.id) localStorage.setItem(key(state.profile.id), id);
  localStorage.setItem(LAST, id);
  applyTheme(id);
}

// Al entrar: el color de ese usuario, o negro si nunca eligió
export function loadUserTheme(userId) {
  const id = localStorage.getItem(key(userId)) || 'negro';
  localStorage.setItem(LAST, id);
  applyTheme(id);
}

applyTheme(localStorage.getItem(LAST) || 'negro');
