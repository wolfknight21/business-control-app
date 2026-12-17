// Promociones y descuentos: porcentaje, monto, precio especial y "lleva N paga M"
import { sb, check } from '../supabase.js?v=mxrzcp1l';
import { crudPage } from '../crud.js?v=mxrzcp1l';
import { esc, money, num, fmtDate, tag } from '../ui.js?v=mxrzcp1l';
import { fetchAll } from '../data.js?v=mxrzcp1l';

const TYPES = [
  ['porcentaje', 'Descuento en porcentaje'],
  ['monto', 'Descuento fijo por unidad'],
  ['precio_especial', 'Precio especial'],
  ['cantidad', 'Por cantidad (lleva N, paga M)']
];
const typeLabel = Object.fromEntries(TYPES);

function describe(p) {
  const v = Number(p.value), m = Number(p.min_quantity || 1);
  const min = m > 1 && p.type !== 'cantidad' ? ` desde ${num(m)} unidades` : '';
  if (p.type === 'porcentaje') return `${num(v)}% de descuento${min}`;
  if (p.type === 'monto') return `${money(v)} menos por unidad${min}`;
  if (p.type === 'precio_especial') return `Precio de ${money(v)}${min}`;
  return `Lleva ${num(m)}, paga ${num(v)}`;
}

function status(p) {
  const now = new Date().toISOString();
  if (!p.active) return ['Inactiva', ''];
  if (p.starts_at && p.starts_at > now) return ['Programada', 'warning'];
  if (p.ends_at && p.ends_at < now) return ['Vencida', 'danger'];
  return ['Vigente', 'success'];
}

export async function render(root, { actions }) {
  const products = await fetchAll('products', 'id, name, sku, price');
  let selected = new Set();

  await crudPage(root, actions, {
    table: 'promotions', title: 'Promociones', singular: 'promoción', newLabel: 'Nueva promoción',
    select: '*, promotion_products(product_id)',
    order: 'created_at',
    note: 'Las promociones vigentes se aplican solas en el punto de venta. Si un producto tiene varias, se usa la que da más descuento.',
    columns: [
      { key: 'name', label: 'Promoción', render: (r) => `<strong>${esc(r.name)}</strong><div class="small muted">${esc(describe(r))}</div>`, export: (r) => r.name },
      { key: 'type', label: 'Tipo', render: (r) => esc(typeLabel[r.type]), export: (r) => typeLabel[r.type] },
      { key: 'detail', label: 'Detalle', hidden: true, export: describe },
      { key: 'products', label: 'Productos', render: (r) => (r.applies_to_all ? 'Todos' : `${r.promotion_products.length}`), export: (r) => (r.applies_to_all ? 'Todos' : r.promotion_products.length) },
      { key: 'starts_at', label: 'Desde', render: (r) => (r.starts_at ? fmtDate(r.starts_at, true) : '—'), export: (r) => (r.starts_at ? fmtDate(r.starts_at, true) : '') },
      { key: 'ends_at', label: 'Hasta', render: (r) => (r.ends_at ? fmtDate(r.ends_at, true) : 'Sin límite'), export: (r) => (r.ends_at ? fmtDate(r.ends_at, true) : 'Sin límite') },
      { key: 'status', label: 'Estado', render: (r) => tag(...status(r)), export: (r) => status(r)[0] }
    ],
    fields: (row) => {
      selected = new Set((row?.promotion_products || []).map((x) => x.product_id));
      setTimeout(() => mountPicker(products, selected), 0);
      return [
        { name: 'name', label: 'Nombre', required: true, full: true, placeholder: 'Ej. Fin de mes 10%' },
        { name: 'type', label: 'Tipo', type: 'select', options: TYPES, required: true, empty: false },
        { name: 'value', label: 'Valor', type: 'number', step: '0.01', min: 0, required: true, help: 'Porcentaje, monto, precio especial, o en "lleva N paga M" la cantidad M que se paga.' },
        { name: 'min_quantity', label: 'Cantidad mínima (N)', type: 'number', step: '1', min: 1, default: 1 },
        { name: 'active', label: 'Activa', type: 'checkbox', default: true },
        { name: 'starts_at', label: 'Empieza', type: 'datetime-local' },
        { name: 'ends_at', label: 'Termina', type: 'datetime-local', help: 'Déjalo vacío para que no tenga límite de tiempo.' },
        { name: 'applies_to_all', label: 'Aplicar a todos los productos', type: 'checkbox', full: true }
      ];
    },
    beforeSave: (v) => {
      if (v.type === 'porcentaje' && v.value > 100) throw new Error('El porcentaje no puede ser mayor a 100.');
      if (v.type === 'cantidad' && v.value >= v.min_quantity) throw new Error('En "lleva N paga M", M debe ser menor que N.');
      if (v.starts_at && v.ends_at && v.ends_at < v.starts_at) throw new Error('La fecha de fin es anterior a la de inicio.');
      if (!v.applies_to_all && !selected.size) throw new Error('Elige al menos un producto o marca "Aplicar a todos".');
      return v;
    },
    afterSave: async (saved) => {
      check(await sb.from('promotion_products').delete().eq('promotion_id', saved.id));
      if (!saved.applies_to_all && selected.size) {
        check(await sb.from('promotion_products').insert([...selected].map((product_id) => ({ promotion_id: saved.id, product_id }))));
      }
    }
  });
}

// Selector de productos dentro del formulario de promoción
function mountPicker(products, selected) {
  const dlg = document.querySelector('dialog[open] .modal-body');
  if (!dlg || dlg.querySelector('[data-picker]')) return;
  const box = document.createElement('div');
  box.dataset.picker = '';
  box.innerHTML = `
    <div class="label-caps">Productos de la promoción</div>
    <input type="search" placeholder="Buscar producto" data-ps>
    <div data-pl style="max-height:220px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:8px;display:grid;gap:4px"></div>
    <div class="small muted" data-pc></div>`;
  dlg.appendChild(box);
  const all = dlg.querySelector('[name=applies_to_all]');
  const draw = () => {
    const t = box.querySelector('[data-ps]').value.toLowerCase();
    box.querySelector('[data-pl]').innerHTML = products.filter((p) => !t || p.name.toLowerCase().includes(t) || String(p.sku || '').toLowerCase().includes(t))
      .map((p) => `<label class="check"><input type="checkbox" value="${p.id}" ${selected.has(p.id) ? 'checked' : ''}> ${esc(p.name)} <span class="muted small">${money(p.price)}</span></label>`).join('') || '<span class="muted small">Sin productos</span>';
    box.querySelector('[data-pc]').textContent = `${selected.size} seleccionado${selected.size === 1 ? '' : 's'}`;
  };
  box.querySelector('[data-ps]').addEventListener('input', draw);
  box.querySelector('[data-pl]').addEventListener('change', (e) => {
    const id = Number(e.target.value);
    if (e.target.checked) selected.add(id); else selected.delete(id);
    box.querySelector('[data-pc]').textContent = `${selected.size} seleccionado${selected.size === 1 ? '' : 's'}`;
  });
  const toggle = () => { box.style.display = all.checked ? 'none' : ''; };
  all.addEventListener('change', toggle);
  toggle();
  draw();
}
