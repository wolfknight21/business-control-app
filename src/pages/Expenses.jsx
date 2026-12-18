// Gastos del negocio
import { sb, check } from '../lib/supabase.js';
import { money, fmtDate, today } from '../lib/format.js';
import { toast } from '../lib/feedback.js';
import { isAdmin } from '../lib/state.js';
import { useLoad } from '../lib/hooks.js';
import { catName, loadExpenseCategories } from '../lib/expense-categories.js';
import { CrudPage } from '../components/CrudPage.jsx';


// Si el gasto sale de la caja, se registra el movimiento de efectivo
async function beforeSave(values, row) {
  const clean = { ...values };
  if (!row && clean.paid_from_cash) {
    const { data: session } = await sb.from('cash_sessions').select('id').eq('status', 'abierta').order('opened_at', { ascending: false }).limit(1).maybeSingle();
    if (!session) throw new Error('No hay una caja abierta. Abre la caja o desmarca "Se pagó con dinero de la caja".');
    check(await sb.from('cash_movements').insert({ session_id: session.id, type: 'gasto', amount: clean.amount, description: `${catName(clean.category)}: ${clean.description || ''}`.trim() }));
    toast('Gasto descontado de la caja.');
  }
  return clean;
}

export default function Expenses() {
  const first = today().slice(0, 8) + '01';
  const { data: cats } = useLoad(loadExpenseCategories, []);
  const options = cats?.options || [];
  return (
    <CrudPage table="expenses" title="Gastos" singular="gasto" newLabel="Registrar gasto" order="expense_date" labelKey="description"
      canDelete={() => true} canEdit={() => isAdmin()}
      initialFilters={{ cat: '', from: first, to: '' }}
      filters={(f, set) => (
        <>
          <select data-filter="cat" value={f.cat} onChange={(e) => set({ cat: e.target.value })}>
            <option value="">Todas las categorías</option>
            {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <input type="date" data-filter="from" value={f.from} title="Desde" onChange={(e) => set({ from: e.target.value })} />
          <input type="date" data-filter="to" value={f.to} title="Hasta" onChange={(e) => set({ to: e.target.value })} />
        </>
      )}
      applyFilters={(q, f) => {
        if (f.cat) q = q.eq('category', f.cat);
        if (f.from) q = q.gte('expense_date', f.from);
        if (f.to) q = q.lte('expense_date', f.to);
        return q;
      }}
      columns={[
        { key: 'expense_date', label: 'Fecha', render: (r) => fmtDate(r.expense_date), export: (r) => r.expense_date },
        { key: 'category', label: 'Categoría', render: (r) => catName(r.category), export: (r) => catName(r.category) },
        { key: 'description', label: 'Descripción' },
        { key: 'paid_from_cash', label: 'De caja', render: (r) => (r.paid_from_cash ? 'Sí' : 'No'), export: (r) => (r.paid_from_cash ? 'Sí' : 'No') },
        { key: 'amount', label: 'Monto', num: true, render: (r) => money(r.amount), export: (r) => Number(r.amount) }
      ]}
      fields={async (row) => {
        // Se vuelve a leer por si el administrador agregó una categoría hace un momento
        const fresh = (await loadExpenseCategories()).options;
        // Un gasto viejo puede tener una categoría que ya se eliminó: se conserva para no perderla al editar
        if (row?.category && !fresh.some(([v]) => v === row.category)) fresh.push([row.category, catName(row.category)]);
        return [
        { name: 'category', label: 'Categoría', type: 'select', options: fresh, required: true, help: isAdmin() ? 'Las categorías se agregan o cambian en Configuración.' : '' },
        { name: 'amount', label: 'Monto', type: 'number', step: '0.01', min: 0, required: true },
        { name: 'expense_date', label: 'Fecha', type: 'date', required: true, default: today() },
        { name: 'paid_from_cash', label: 'Se pagó con dinero de la caja abierta', type: 'checkbox' },
        { name: 'description', label: 'Descripción', full: true }
        ];
      }}
      beforeSave={beforeSave} />
  );
}
