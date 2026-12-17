// Promociones y descuentos: porcentaje, monto, precio especial y "lleva N paga M"
import { useState, useEffect, useRef } from 'react';
import { sb, check } from '../lib/supabase.js';
import { money, num, fmtDate } from '../lib/format.js';
import { fetchAll } from '../lib/data.js';
import { useLoad } from '../lib/hooks.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { Tag, Loading } from '../components/Table.jsx';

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

export default function Promotions() {
  const { data: products } = useLoad(() => fetchAll('products', 'id, name, sku, price'), []);
  const selected = useRef(new Set());
  if (!products) return <Loading />;

  return (
    <CrudPage table="promotions" title="Promociones" singular="promoción" newLabel="Nueva promoción"
      select="*, promotion_products(product_id)" order="created_at"
      note="Las promociones vigentes se aplican solas en el punto de venta. Si un producto tiene varias, se usa la que da más descuento."
      columns={[
        { key: 'name', label: 'Promoción', render: (r) => <><strong>{r.name}</strong><div className="small muted">{describe(r)}</div></>, export: (r) => r.name },
        { key: 'type', label: 'Tipo', render: (r) => typeLabel[r.type], export: (r) => typeLabel[r.type] },
        { key: 'detail', label: 'Detalle', hidden: true, export: describe },
        { key: 'products', label: 'Productos', render: (r) => (r.applies_to_all ? 'Todos' : `${r.promotion_products.length}`), export: (r) => (r.applies_to_all ? 'Todos' : r.promotion_products.length) },
        { key: 'starts_at', label: 'Desde', render: (r) => (r.starts_at ? fmtDate(r.starts_at, true) : '—'), export: (r) => (r.starts_at ? fmtDate(r.starts_at, true) : '') },
        { key: 'ends_at', label: 'Hasta', render: (r) => (r.ends_at ? fmtDate(r.ends_at, true) : 'Sin límite'), export: (r) => (r.ends_at ? fmtDate(r.ends_at, true) : 'Sin límite') },
        { key: 'status', label: 'Estado', render: (r) => { const [t, k] = status(r); return <Tag kind={k}>{t}</Tag>; }, export: (r) => status(r)[0] }
      ]}
      fields={(row) => {
        selected.current = new Set((row?.promotion_products || []).map((x) => x.product_id));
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
      }}
      formExtra={() => <ProductPicker products={products} selected={selected.current} />}
      beforeSave={(v) => {
        if (v.type === 'porcentaje' && v.value > 100) throw new Error('El porcentaje no puede ser mayor a 100.');
        if (v.type === 'cantidad' && v.value >= v.min_quantity) throw new Error('En "lleva N paga M", M debe ser menor que N.');
        if (v.starts_at && v.ends_at && v.ends_at < v.starts_at) throw new Error('La fecha de fin es anterior a la de inicio.');
        if (!v.applies_to_all && !selected.current.size) throw new Error('Elige al menos un producto o marca "Aplicar a todos".');
        return v;
      }}
      afterSave={async (saved) => {
        if (!saved) return;
        check(await sb.from('promotion_products').delete().eq('promotion_id', saved.id));
        if (!saved.applies_to_all && selected.current.size) {
          check(await sb.from('promotion_products').insert([...selected.current].map((product_id) => ({ promotion_id: saved.id, product_id }))));
        }
      }} />
  );
}

// Selector de productos dentro del formulario de promoción
function ProductPicker({ products, selected }) {
  const ref = useRef(null);
  const [t, setT] = useState('');
  const [, force] = useState(0);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const all = ref.current.closest('form').querySelector('[name=applies_to_all]');
    const toggle = () => setHidden(all.checked);
    all.addEventListener('change', toggle);
    toggle();
    return () => all.removeEventListener('change', toggle);
  }, []);
  const s = t.toLowerCase();
  const list = products.filter((p) => !s || p.name.toLowerCase().includes(s) || String(p.sku || '').toLowerCase().includes(s));
  const flip = (id, on) => { if (on) selected.add(id); else selected.delete(id); force((x) => x + 1); };
  return (
    <div data-picker ref={ref} style={{ display: hidden ? 'none' : 'grid', gap: 8, marginTop: 12 }}>
      <div className="label-caps">Productos de la promoción</div>
      <input type="search" placeholder="Buscar producto" data-ps value={t} onChange={(e) => setT(e.target.value)} />
      <div data-pl style={{ maxHeight: 220, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 8, padding: 8, display: 'grid', gap: 4 }}>
        {list.length ? list.map((p) => (
          <label className="check" key={p.id}><input type="checkbox" value={p.id} checked={selected.has(p.id)} onChange={(e) => flip(p.id, e.target.checked)} /> {p.name} <span className="muted small">{money(p.price)}</span></label>
        )) : <span className="muted small">Sin productos</span>}
      </div>
      <div className="small muted" data-pc>{selected.size} seleccionado{selected.size === 1 ? '' : 's'}</div>
    </div>
  );
}
