// Utilidades de interfaz: formato, modales, avisos y tablas
import { state } from './state.js?v=mxrzm7hl';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function money(n) {
  const sym = state.settings?.currency_symbol || 'Q';
  const v = Number(n || 0);
  return `${v < 0 ? '-' : ''}${sym}${Math.abs(v).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const num = (n, d = 2) => Number(n || 0).toLocaleString('es-GT', { maximumFractionDigits: d });
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function fmtDate(d, withTime = false) {
  if (!d) return '';
  const date = typeof d === 'string' && d.length === 10 ? new Date(d + 'T00:00:00') : new Date(d);
  return date.toLocaleString('es-GT', withTime
    ? { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export const today = () => toISODate(new Date());
export function toISODate(d) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}

export function $(sel, root = document) { return root.querySelector(sel); }
export function $$(sel, root = document) { return [...root.querySelectorAll(sel)]; }

export function debounce(fn, ms = 250) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// ---------- Avisos ----------
export function toast(msg, type = 'ok') {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'error' ? ' error' : '');
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), type === 'error' ? 6000 : 3500);
}

export function showError(err) {
  console.error(err);
  toast(err?.message || String(err), 'error');
}

// ---------- Modales ----------
// Abre un modal. body es HTML. Devuelve { dialog, close }.
export function modal({ title, body, footer = '', wide = false, onClose }) {
  const d = document.createElement('dialog');
  if (wide) d.classList.add('wide');
  d.innerHTML = `
    <div class="modal-head"><h3>${esc(title)}</h3><button class="btn btn-ghost btn-sm" data-close aria-label="Cerrar">Cerrar</button></div>
    <div class="modal-body">${body}</div>
    ${footer ? `<div class="modal-foot">${footer}</div>` : ''}`;
  document.body.appendChild(d);
  const close = () => { d.close(); };
  d.addEventListener('close', () => { d.remove(); onClose?.(); });
  d.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
  d.showModal();
  return { dialog: d, close };
}

export function confirmDialog(message, { okText = 'Confirmar', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const { dialog, close } = modal({
      title: 'Confirmar',
      body: `<p>${esc(message)}</p>`,
      footer: `<button class="btn" data-close>Cancelar</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okText)}</button>`,
      onClose: () => { if (!done) resolve(false); }
    });
    dialog.querySelector('[data-ok]').addEventListener('click', () => { done = true; resolve(true); close(); });
  });
}

export function promptDialog(message, { label = '', type = 'text', value = '', okText = 'Aceptar', required = true } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const { dialog, close } = modal({
      title: message,
      body: `<label class="field"><span>${esc(label)}</span><input name="v" type="${type}" value="${esc(value)}" ${required ? 'required' : ''} autocomplete="off"></label>`,
      footer: `<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>${esc(okText)}</button>`,
      onClose: () => { if (!done) resolve(null); }
    });
    const input = dialog.querySelector('input');
    const ok = () => {
      if (required && !input.value.trim()) { input.focus(); return; }
      done = true; resolve(input.value); close();
    };
    dialog.querySelector('[data-ok]').addEventListener('click', ok);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
    input.focus();
  });
}

// ---------- Formularios ----------
// fields: [{ name, label, type, options, required, full, step, placeholder, help }]
export function formFields(fields, values = {}) {
  return `<div class="form-grid">${fields.map((f) => fieldHtml(f, values[f.name])).join('')}</div>`;
}

function fieldHtml(f, v) {
  const val = v ?? f.default ?? '';
  const req = f.required ? 'required' : '';
  const cls = f.full ? 'field full' : 'field';
  if (f.type === 'checkbox') {
    return `<label class="check ${f.full ? 'full' : ''}"><input type="checkbox" name="${f.name}" ${val ? 'checked' : ''}> ${esc(f.label)}</label>`;
  }
  let input;
  if (f.type === 'select') {
    const opts = (f.options || []).map((o) => {
      const [ov, ol] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(ov)}" ${String(ov) === String(val) ? 'selected' : ''}>${esc(ol)}</option>`;
    }).join('');
    input = `<select name="${f.name}" ${req}>${f.empty !== false ? `<option value="">${esc(f.empty || 'Seleccionar')}</option>` : ''}${opts}</select>`;
  } else if (f.type === 'textarea') {
    input = `<textarea name="${f.name}" ${req} placeholder="${esc(f.placeholder || '')}">${esc(val)}</textarea>`;
  } else if (f.type === 'image') {
    input = `<div class="toolbar">
      ${val ? `<img src="${esc(val)}" class="thumb" alt="">` : '<div class="thumb-empty"></div>'}
      <input type="file" name="${f.name}__file" accept="image/*" class="grow">
      <input type="hidden" name="${f.name}" value="${esc(val)}">
    </div>`;
  } else {
    let shown = val;
    if (f.type === 'datetime-local' && val) shown = toLocalInput(val);
    input = `<input name="${f.name}" type="${f.type || 'text'}" value="${esc(shown)}" ${req}
      ${f.step ? `step="${f.step}"` : ''} ${f.min !== undefined ? `min="${f.min}"` : ''}
      placeholder="${esc(f.placeholder || '')}" autocomplete="off">`;
  }
  return `<label class="${cls}"><span>${esc(f.label)}${f.required ? ' *' : ''}</span>${input}${f.help ? `<small class="muted">${esc(f.help)}</small>` : ''}</label>`;
}

function toLocalInput(v) {
  const d = new Date(v);
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 16);
}

// Lee los valores de un formulario según la definición de campos
export function readFields(root, fields) {
  const out = {};
  for (const f of fields) {
    const el = root.querySelector(`[name="${f.name}"]`);
    if (!el) continue;
    if (f.type === 'checkbox') out[f.name] = el.checked;
    else if (f.type === 'number') out[f.name] = el.value === '' ? (f.nullable ? null : 0) : Number(el.value);
    else if (f.type === 'datetime-local') out[f.name] = el.value ? new Date(el.value).toISOString() : null;
    else if (f.type === 'date') out[f.name] = el.value || null;
    else if (f.type === 'select' && f.numeric) out[f.name] = el.value ? Number(el.value) : null;
    else out[f.name] = el.value.trim();
  }
  return out;
}

export function validate(root) {
  const bad = [...root.querySelectorAll('input, select, textarea')].find((el) => !el.checkValidity());
  if (bad) { bad.reportValidity(); return false; }
  return true;
}

// ---------- Tablas ----------
// columns: [{ key, label, num, render(row), export(row) }]
export function tableHtml(allColumns, rows, { actions, empty = 'No hay registros todavía.' } = {}) {
  const columns = allColumns.filter((c) => !c.hidden);
  if (!rows.length) return `<div class="table-wrap"><div class="empty">${esc(empty)}</div></div>`;
  const head = columns.map((c) => `<th class="${c.num ? 'num' : ''}">${esc(c.label)}</th>`).join('') + (actions ? '<th></th>' : '');
  const body = rows.map((r, i) => `<tr data-i="${i}">${columns.map((c) => {
    const v = c.render ? c.render(r) : esc(r[c.key]);
    return `<td class="${c.num ? 'num' : ''}">${v ?? ''}</td>`;
  }).join('')}${actions ? `<td class="actions">${actions(r)}</td>` : ''}</tr>`).join('');
  return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

// Valor plano de una columna para exportar
export function plainValue(c, r) {
  if (c.export) return c.export(r);
  const v = r[c.key];
  return v ?? '';
}

export function tag(text, kind = '') {
  return `<span class="tag ${kind ? 'tag-' + kind : ''}">${esc(text)}</span>`;
}
