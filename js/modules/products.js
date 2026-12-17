// Productos: registro, imagen, precios, costos, existencias y alertas
import { sb, check } from '../supabase.js?v=mxrzcp1l';
import { crudPage } from '../crud.js?v=mxrzcp1l';
import { esc, money, num, tag, modal, formFields, readFields, validate, toast, showError, fmtDate } from '../ui.js?v=mxrzcp1l';
import { fetchAll, lookup } from '../data.js?v=mxrzcp1l';
import { is, isAdmin, isManager } from '../state.js?v=mxrzcp1l';
import { refreshBadges } from '../app.js?v=mxrzcp1l';

export function stockTag(p) {
  const s = Number(p.stock), m = Number(p.min_stock);
  if (s <= 0) return tag('Agotado', 'danger');
  if (s <= m) return tag('Stock bajo', 'warning');
  return tag('Disponible', 'success');
}

export function expiryTag(p) {
  if (!p.expires_at) return '';
  const days = Math.floor((new Date(p.expires_at + 'T00:00:00') - new Date()) / 86400000);
  if (days < 0) return tag('Vencido', 'danger');
  if (days <= 30) return tag(`Vence en ${days} d`, 'warning');
  return '';
}

export async function render(root, { actions, params }) {
  const [cats, brands] = await Promise.all([fetchAll('categories'), fetchAll('brands')]);
  const catName = lookup(cats), brandName = lookup(brands);

  const fields = (row) => [
    { name: 'name', label: 'Nombre del producto', required: true, full: true },
    { name: 'sku', label: 'SKU (código interno)' },
    { name: 'barcode', label: 'Código de barras', help: 'Puedes escanearlo con el lector.' },
    { name: 'category_id', label: 'Categoría', type: 'select', numeric: true, options: cats.map((c) => [c.id, c.name]) },
    { name: 'brand_id', label: 'Marca', type: 'select', numeric: true, options: brands.map((b) => [b.id, b.name]) },
    { name: 'price', label: 'Precio de venta', type: 'number', step: '0.01', min: 0, required: true },
    { name: 'cost', label: 'Costo', type: 'number', step: '0.01', min: 0 },
    ...(row ? [] : [{ name: 'stock', label: 'Existencia inicial', type: 'number', step: '0.01', min: 0 }]),
    { name: 'min_stock', label: 'Existencia mínima (alerta)', type: 'number', step: '0.01', min: 0 },
    { name: 'unit', label: 'Unidad', default: 'unidad' },
    { name: 'expires_at', label: 'Fecha de vencimiento', type: 'date', nullable: true },
    { name: 'warranty_days', label: 'Garantía (días)', type: 'number', min: 0 },
    { name: 'active', label: 'Producto activo (se puede vender)', type: 'checkbox', default: true },
    { name: 'image_url', label: 'Fotografía', type: 'image', full: true },
    { name: 'description', label: 'Descripción', type: 'textarea', full: true }
  ];

  let initialStock = 0;
  await crudPage(root, actions, {
    table: 'products', title: 'Productos', singular: 'producto', newLabel: 'Nuevo producto',
    order: 'name', ascending: true,
    canCreate: () => isManager(),
    canEdit: () => isManager(),
    canDelete: () => isAdmin(),
    searchKeys: ['name', 'sku', 'barcode', (r) => catName[r.category_id], (r) => brandName[r.brand_id]],
    filters: `
      <select data-filter="cat"><option value="">Todas las categorías</option>${cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
      <select data-local-filter="state">
        <option value="">Todos</option>
        <option value="low" ${params.get('filtro') === 'bajo' ? 'selected' : ''}>Stock bajo o agotado</option>
        <option value="expiring">Vencidos o por vencer</option>
        <option value="inactive">Inactivos</option>
      </select>`,
    clientFilter: (r, rt) => {
      const st = rt.querySelector('[data-local-filter=state]').value;
      if (st === 'low') return r.active && Number(r.stock) <= Number(r.min_stock);
      if (st === 'inactive') return !r.active;
      if (st === 'expiring') return !!expiryTag(r);
      return true;
    },
    applyFilters: (q, r) => {
      const cat = r.querySelector('[data-filter=cat]').value;
      if (cat) q = q.eq('category_id', cat);
      return q;
    },
    columns: [
      { key: 'image_url', label: '', exportable: false, render: (r) => (r.image_url ? `<img class="thumb" src="${esc(r.image_url)}" alt="" loading="lazy">` : '<div class="thumb-empty"></div>') },
      { key: 'name', label: 'Producto', render: (r) => `<strong>${esc(r.name)}</strong><div class="small muted">${esc([catName[r.category_id], brandName[r.brand_id]].filter(Boolean).join(' · '))}</div>`, export: (r) => r.name },
      { key: 'sku', label: 'SKU', render: (r) => `<span class="mono small">${esc(r.sku || '')}</span>` , export: (r) => r.sku || '' },
      { key: 'barcode', label: 'Código de barras', render: (r) => `<span class="mono small">${esc(r.barcode || '')}</span>`, export: (r) => r.barcode || '' },
      { key: 'category', label: 'Categoría', hidden: true, export: (r) => catName[r.category_id] || '' },
      { key: 'brand', label: 'Marca', hidden: true, export: (r) => brandName[r.brand_id] || '' },
      { key: 'price', label: 'Precio', num: true, render: (r) => money(r.price), export: (r) => Number(r.price) },
      { key: 'cost', label: 'Costo', num: true, render: (r) => money(r.cost), export: (r) => Number(r.cost) },
      { key: 'margin', label: 'Margen', num: true, render: (r) => (Number(r.price) > 0 ? `${num((1 - r.cost / r.price) * 100, 1)}%` : '—'), export: (r) => (Number(r.price) > 0 ? Math.round((1 - r.cost / r.price) * 1000) / 10 : 0) },
      { key: 'stock', label: 'Existencia', num: true, render: (r) => `${num(r.stock)} <span class="muted small">${esc(r.unit)}</span>`, export: (r) => Number(r.stock) },
      { key: 'min_stock', label: 'Mínimo', num: true, export: (r) => Number(r.min_stock), render: (r) => num(r.min_stock) },
      { key: 'status', label: 'Estado', render: (r) => `${r.active ? stockTag(r) : tag('Inactivo')} ${expiryTag(r)}`, export: (r) => (!r.active ? 'Inactivo' : Number(r.stock) <= 0 ? 'Agotado' : Number(r.stock) <= Number(r.min_stock) ? 'Stock bajo' : 'Disponible') },
      { key: 'expires_at', label: 'Vence', hidden: true, export: (r) => r.expires_at || '' }
    ],
    fields,
    extraActions: () => (is('admin', 'supervisor', 'cajero') ? '<button class="btn btn-sm" data-act="stock">Existencia</button>' : ''),
    onAction: async (act, row, reload) => { if (act === 'stock') adjustStock(row, reload); },
    beforeSave: async (values, row) => {
      const v = { ...values };
      if (!v.sku) v.sku = null;
      if (!v.barcode) v.barcode = null;
      if (!row) {
        // La existencia inicial se registra como entrada para que quede en el historial
        initialStock = Number(v.stock || 0);
        v.stock = 0;
      }
      return v;
    },
    afterSave: async (saved, isNew) => {
      if (isNew && initialStock > 0) {
        check(await sb.rpc('adjust_stock', { p_product_id: saved.id, p_type: 'entrada', p_quantity: initialStock, p_reason: 'Existencia inicial' }));
      }
      initialStock = 0;
      refreshBadges();
    }
  });

}

function adjustStock(p, reload) {
  const fields = [
    { name: 'type', label: 'Tipo de movimiento', type: 'select', required: true, empty: false, options: [
      ['entrada', 'Entrada (suma)'], ['salida', 'Salida (resta)'], ...(isManager() ? [['ajuste', 'Ajuste (fija la existencia exacta)']] : [])] },
    { name: 'quantity', label: 'Cantidad', type: 'number', step: '0.01', min: 0, required: true },
    { name: 'reason', label: 'Motivo', required: true, full: true, placeholder: 'Ej. producto dañado, conteo físico, regalo' }
  ];
  const { dialog, close } = modal({
    title: `Existencia de ${p.name}`,
    body: `<p class="muted small">Existencia actual: <strong>${num(p.stock)} ${esc(p.unit)}</strong></p>${formFields(fields)}`,
    footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-save>Guardar movimiento</button>'
  });
  dialog.querySelector('[data-save]').addEventListener('click', async () => {
    if (!validate(dialog)) return;
    const v = readFields(dialog, fields);
    try {
      const newStock = check(await sb.rpc('adjust_stock', { p_product_id: p.id, p_type: v.type, p_quantity: v.quantity, p_reason: v.reason }));
      toast(`Existencia actualizada: ${num(newStock)}`);
      close();
      await reload();
      refreshBadges();
    } catch (e) { showError(e); }
  });
}

export { fmtDate };
