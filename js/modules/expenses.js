// Gastos del negocio
import { sb, check } from '../supabase.js?v=mxrzcp1l';
import { crudPage } from '../crud.js?v=mxrzcp1l';
import { esc, money, fmtDate, toast } from '../ui.js?v=mxrzcp1l';
import { isAdmin } from '../state.js?v=mxrzcp1l';

export const EXPENSE_CATEGORIES = [
  ['alquiler', 'Alquiler'], ['electricidad', 'Electricidad'], ['agua', 'Agua'], ['internet', 'Internet y teléfono'],
  ['transporte', 'Transporte'], ['servicios', 'Servicios'], ['mantenimiento', 'Mantenimiento'], ['salarios', 'Salarios'], ['otros', 'Otros']
];
const catLabel = Object.fromEntries(EXPENSE_CATEGORIES);

export async function render(root, { actions }) {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  await crudPage(root, actions, {
    table: 'expenses', title: 'Gastos', singular: 'gasto', newLabel: 'Registrar gasto',
    order: 'expense_date', labelKey: 'description',
    canDelete: () => true,
    canEdit: () => isAdmin(),
    filters: `
      <select data-filter="cat"><option value="">Todas las categorías</option>${EXPENSE_CATEGORIES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
      <input type="date" data-filter="from" value="${first}" title="Desde">
      <input type="date" data-filter="to" title="Hasta">`,
    applyFilters: (q, root) => {
      const cat = root.querySelector('[data-filter=cat]').value;
      const from = root.querySelector('[data-filter=from]').value;
      const to = root.querySelector('[data-filter=to]').value;
      if (cat) q = q.eq('category', cat);
      if (from) q = q.gte('expense_date', from);
      if (to) q = q.lte('expense_date', to);
      return q;
    },
    columns: [
      { key: 'expense_date', label: 'Fecha', render: (r) => fmtDate(r.expense_date), export: (r) => r.expense_date },
      { key: 'category', label: 'Categoría', render: (r) => esc(catLabel[r.category] || r.category), export: (r) => catLabel[r.category] || r.category },
      { key: 'description', label: 'Descripción' },
      { key: 'paid_from_cash', label: 'De caja', render: (r) => (r.paid_from_cash ? 'Sí' : 'No'), export: (r) => (r.paid_from_cash ? 'Sí' : 'No') },
      { key: 'amount', label: 'Monto', num: true, render: (r) => money(r.amount), export: (r) => Number(r.amount) }
    ],
    fields: [
      { name: 'category', label: 'Categoría', type: 'select', options: EXPENSE_CATEGORIES, required: true },
      { name: 'amount', label: 'Monto', type: 'number', step: '0.01', min: 0, required: true },
      { name: 'expense_date', label: 'Fecha', type: 'date', required: true, default: new Date().toISOString().slice(0, 10) },
      { name: 'paid_from_cash', label: 'Se pagó con dinero de la caja abierta', type: 'checkbox' },
      { name: 'description', label: 'Descripción', full: true }
    ],
    // Si el gasto sale de la caja, se registra el movimiento de efectivo
    beforeSave: async (values, row) => {
      if (!row && values.paid_from_cash) {
        const { data: session } = await sb.from('cash_sessions').select('id').eq('status', 'abierta').order('opened_at', { ascending: false }).limit(1).maybeSingle();
        if (!session) throw new Error('No hay una caja abierta. Abre la caja o desmarca "Se pagó con dinero de la caja".');
        values.__session = session.id;
      }
      const { __session, ...clean } = values;
      if (__session) {
        check(await sb.from('cash_movements').insert({ session_id: __session, type: 'gasto', amount: clean.amount, description: `${catLabel[clean.category]}: ${clean.description || ''}`.trim() }));
        toast('Gasto descontado de la caja.');
      }
      return clean;
    }
  });
}
