// Productos: registro, imagen, precios, costos, existencias y alertas
import { useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { sb, check } from '../lib/supabase.js';
import { money, num } from '../lib/format.js';
import { toast, showError, openModal } from '../lib/feedback.js';
import { fetchAll, lookup } from '../lib/data.js';
import { is, isAdmin, isManager } from '../lib/state.js';
import { refreshBadges } from '../lib/auth.js';
import { useLoad } from '../lib/hooks.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { Tag, Loading } from '../components/Table.jsx';
import { Modal } from '../components/Modal.jsx';
import { FormFields, readFields, validate } from '../components/Form.jsx';

export function StockTag({ p }) {
  const s = Number(p.stock), m = Number(p.min_stock);
  if (s <= 0) return <Tag kind="danger">Agotado</Tag>;
  if (s <= m) return <Tag kind="warning">Stock bajo</Tag>;
  return <Tag kind="success">Disponible</Tag>;
}

// Días para vencer, o null si no vence pronto
export function expiryDays(p) {
  if (!p.expires_at) return null;
  const days = Math.floor((new Date(p.expires_at + 'T00:00:00') - new Date()) / 86400000);
  return days <= 30 ? days : null;
}
export function ExpiryTag({ p }) {
  const d = expiryDays(p);
  if (d === null) return null;
  return d < 0 ? <Tag kind="danger">Vencido</Tag> : <Tag kind="warning">{`Vence en ${d} d`}</Tag>;
}

export default function Products() {
  const [params] = useSearchParams();
  const { data: cat } = useLoad(async () => {
    const [cats, brands] = await Promise.all([fetchAll('categories'), fetchAll('brands')]);
    return { cats, brands, catName: lookup(cats), brandName: lookup(brands) };
  }, []);
  const initialStock = useRef(0);
  if (!cat) return <Loading />;
  const { cats, brands, catName, brandName } = cat;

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

  return (
    <CrudPage table="products" title="Productos" singular="producto" newLabel="Nuevo producto" order="name" ascending
      canCreate={() => isManager()} canEdit={() => isManager()} canDelete={() => isAdmin()}
      searchKeys={['name', 'sku', 'barcode', (r) => catName[r.category_id], (r) => brandName[r.brand_id]]}
      initialFilters={{ cat: '', state: params.get('filtro') === 'bajo' ? 'low' : '' }}
      filters={(f, set) => (
        <>
          <select data-filter="cat" value={f.cat} onChange={(e) => set({ cat: e.target.value })}>
            <option value="">Todas las categorías</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select data-local-filter="state" value={f.state} onChange={(e) => set({ state: e.target.value })}>
            <option value="">Todos</option>
            <option value="low">Stock bajo o agotado</option>
            <option value="expiring">Vencidos o por vencer</option>
            <option value="inactive">Inactivos</option>
          </select>
        </>
      )}
      clientFilter={(r, f) => {
        if (f.state === 'low') return r.active && Number(r.stock) <= Number(r.min_stock);
        if (f.state === 'inactive') return !r.active;
        if (f.state === 'expiring') return expiryDays(r) !== null;
        return true;
      }}
      applyFilters={(q, f) => (f.cat ? q.eq('category_id', f.cat) : q)}
      columns={[
        { key: 'image_url', label: '', exportable: false, render: (r) => (r.image_url ? <img className="thumb" src={r.image_url} alt="" loading="lazy" /> : <div className="thumb-empty" />) },
        { key: 'name', label: 'Producto', render: (r) => <><strong>{r.name}</strong><div className="small muted">{[catName[r.category_id], brandName[r.brand_id]].filter(Boolean).join(' · ')}</div></>, export: (r) => r.name },
        { key: 'sku', label: 'SKU', render: (r) => <span className="mono small">{r.sku || ''}</span>, export: (r) => r.sku || '' },
        { key: 'barcode', label: 'Código de barras', render: (r) => <span className="mono small">{r.barcode || ''}</span>, export: (r) => r.barcode || '' },
        { key: 'category', label: 'Categoría', hidden: true, export: (r) => catName[r.category_id] || '' },
        { key: 'brand', label: 'Marca', hidden: true, export: (r) => brandName[r.brand_id] || '' },
        { key: 'price', label: 'Precio', num: true, render: (r) => money(r.price), export: (r) => Number(r.price) },
        { key: 'cost', label: 'Costo', num: true, render: (r) => money(r.cost), export: (r) => Number(r.cost) },
        { key: 'margin', label: 'Margen', num: true, render: (r) => (Number(r.price) > 0 ? `${num((1 - r.cost / r.price) * 100, 1)}%` : '—'), export: (r) => (Number(r.price) > 0 ? Math.round((1 - r.cost / r.price) * 1000) / 10 : 0) },
        { key: 'stock', label: 'Existencia', num: true, render: (r) => <>{num(r.stock)} <span className="muted small">{r.unit}</span></>, export: (r) => Number(r.stock) },
        { key: 'min_stock', label: 'Mínimo', num: true, export: (r) => Number(r.min_stock), render: (r) => num(r.min_stock) },
        { key: 'status', label: 'Estado', render: (r) => <>{r.active ? <StockTag p={r} /> : <Tag>Inactivo</Tag>} <ExpiryTag p={r} /></>, export: (r) => (!r.active ? 'Inactivo' : Number(r.stock) <= 0 ? 'Agotado' : Number(r.stock) <= Number(r.min_stock) ? 'Stock bajo' : 'Disponible') },
        { key: 'expires_at', label: 'Vence', hidden: true, export: (r) => r.expires_at || '' }
      ]}
      fields={fields}
      extraActions={(r, reload) => (is('admin', 'supervisor', 'cajero') ? <button className="btn btn-sm" data-act="stock" onClick={() => adjustStock(r, reload)}>Existencia</button> : null)}
      beforeSave={async (values, row) => {
        const v = { ...values };
        if (!v.sku) v.sku = null;
        if (!v.barcode) v.barcode = null;
        if (!row) {
          // La existencia inicial se registra como entrada para que quede en el historial
          initialStock.current = Number(v.stock || 0);
          v.stock = 0;
        }
        return v;
      }}
      afterSave={async (saved, isNew) => {
        if (isNew && initialStock.current > 0) {
          check(await sb.rpc('adjust_stock', { p_product_id: saved.id, p_type: 'entrada', p_quantity: initialStock.current, p_reason: 'Existencia inicial' }));
        }
        initialStock.current = 0;
        refreshBadges();
      }} />
  );
}

function adjustStock(p, reload) {
  const fields = [
    { name: 'type', label: 'Tipo de movimiento', type: 'select', required: true, empty: false, options: [
      ['entrada', 'Entrada (suma)'], ['salida', 'Salida (resta)'], ...(isManager() ? [['ajuste', 'Ajuste (fija la existencia exacta)']] : [])] },
    { name: 'quantity', label: 'Cantidad', type: 'number', step: '0.01', min: 0, required: true },
    { name: 'reason', label: 'Motivo', required: true, full: true, placeholder: 'Ej. producto dañado, conteo físico, regalo' }
  ];
  openModal((close) => <StockModal p={p} fields={fields} close={close} />).then(async (changed) => {
    if (changed) { await reload(); refreshBadges(); }
  });
}

function StockModal({ p, fields, close }) {
  const ref = useRef(null);
  async function save() {
    if (!validate(ref.current)) return;
    const v = readFields(ref.current, fields);
    try {
      const newStock = check(await sb.rpc('adjust_stock', { p_product_id: p.id, p_type: v.type, p_quantity: v.quantity, p_reason: v.reason }));
      toast(`Existencia actualizada: ${num(newStock)}`);
      close(true);
    } catch (e) { showError(e); }
  }
  return (
    <Modal title={`Existencia de ${p.name}`} onClose={() => close(false)}
      footer={<><button className="btn" onClick={() => close(false)}>Cancelar</button><button className="btn btn-primary" data-save onClick={save}>Guardar movimiento</button></>}>
      <form ref={ref} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="muted small">Existencia actual: <strong>{num(p.stock)} {p.unit}</strong></p>
        <FormFields fields={fields} />
      </form>
    </Modal>
  );
}
