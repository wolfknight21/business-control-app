// Compras a proveedores: facturas, costos, cantidades recibidas y gastos asociados
import { useState } from 'react';
import { sb, check } from '../lib/supabase.js';
import { money, num, fmtDate, round2, today } from '../lib/format.js';
import { toast, showError, openModal } from '../lib/feedback.js';
import { fetchAll, lookup } from '../lib/data.js';
import { refreshBadges } from '../lib/auth.js';
import { useLoad, useDebounced } from '../lib/hooks.js';
import { PageActions } from '../Layout.jsx';
import { Table, Loading } from '../components/Table.jsx';
import { ExportButtons } from '../components/ExportButtons.jsx';
import { Modal } from '../components/Modal.jsx';

export default function Purchases() {
  const [term, setTerm] = useState('');
  const q = useDebounced(term);
  const [from, setFrom] = useState(today().slice(0, 4) + '-01-01');
  const [to, setTo] = useState(today());
  const { data: base } = useLoad(async () => {
    const [suppliers, products] = await Promise.all([fetchAll('suppliers'), fetchAll('products', 'id, name, sku, barcode, cost, stock, unit')]);
    return { suppliers, products, supName: lookup(suppliers) };
  }, []);
  const { data: rows, reload } = useLoad(async () => {
    let query = sb.from('purchases').select('*').order('purchase_date', { ascending: false }).order('id', { ascending: false }).limit(3000);
    if (from) query = query.gte('purchase_date', from);
    if (to) query = query.lte('purchase_date', to);
    return check(await query);
  }, [from, to]);

  if (!base) return <Loading />;
  const { suppliers, products, supName } = base;
  const columns = [
    { key: 'id', label: 'Compra', render: (r) => <span className="mono">#{r.id}</span>, export: (r) => r.id },
    { key: 'purchase_date', label: 'Fecha', render: (r) => fmtDate(r.purchase_date), export: (r) => r.purchase_date },
    { key: 'supplier', label: 'Proveedor', render: (r) => supName[r.supplier_id] || 'Sin proveedor', export: (r) => supName[r.supplier_id] || '' },
    { key: 'invoice_number', label: 'Factura' },
    { key: 'subtotal', label: 'Mercadería', num: true, render: (r) => money(r.subtotal), export: (r) => Number(r.subtotal) },
    { key: 'extra_costs', label: 'Gastos asociados', num: true, render: (r) => money(r.extra_costs), export: (r) => Number(r.extra_costs) },
    { key: 'total', label: 'Total', num: true, render: (r) => <strong>{money(r.total)}</strong>, export: (r) => Number(r.total) }
  ];
  const t = q.trim().toLowerCase();
  const filtered = (rows || []).filter((r) => !t || String(supName[r.supplier_id] || '').toLowerCase().includes(t) || String(r.invoice_number).toLowerCase().includes(t));

  async function newPurchase() {
    const id = await openModal((close) => <NewPurchase suppliers={suppliers} products={products} close={close} />);
    if (id) { toast(`Compra #${id} registrada. Las existencias ya se actualizaron.`); await reload(); refreshBadges(); }
  }

  return (
    <>
      <PageActions><button className="btn btn-primary" data-new onClick={newPurchase}>Registrar compra</button></PageActions>
      <div className="toolbar">
        <input type="search" className="grow" placeholder="Buscar por proveedor o factura" data-q value={term} onChange={(e) => setTerm(e.target.value)} />
        <input type="date" data-from value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" data-to value={to} onChange={(e) => setTo(e.target.value)} />
        <span className="spacer" />
        <ExportButtons getData={() => ({ title: 'Compras', columns, rows: filtered })} />
      </div>
      <div data-list>
        {rows ? <Table columns={columns} rows={filtered} empty="No hay compras en este periodo."
          actions={(r) => <button className="btn btn-sm" data-view onClick={() => detail(r, supName).catch(showError)}>Detalle</button>} /> : <Loading />}
      </div>
    </>
  );
}

async function detail(p, supName) {
  const items = check(await sb.from('purchase_items').select('*').eq('purchase_id', p.id));
  openModal((close) => (
    <Modal title={`Compra #${p.id}`} wide onClose={close}>
      <div className="grid grid-3">
        <div><span className="label-caps">Proveedor</span><div>{supName[p.supplier_id] || 'Sin proveedor'}</div></div>
        <div><span className="label-caps">Factura</span><div>{p.invoice_number || '—'}</div></div>
        <div><span className="label-caps">Fecha</span><div>{fmtDate(p.purchase_date)}</div></div>
      </div>
      <Table rows={items} columns={[
        { key: 'product_name', label: 'Producto' },
        { key: 'quantity', label: 'Cantidad', num: true, render: (r) => num(r.quantity) },
        { key: 'unit_cost', label: 'Costo unitario', num: true, render: (r) => money(r.unit_cost) },
        { key: 'total', label: 'Total', num: true, render: (r) => money(r.total) }
      ]} />
      <div className="totals" style={{ maxWidth: 320, marginLeft: 'auto' }}>
        <div><span>Mercadería</span><span>{money(p.subtotal)}</span></div>
        <div><span>Gastos asociados</span><span>{money(p.extra_costs)}</span></div>
        <div className="grand"><span>Total</span><span>{money(p.total)}</span></div>
      </div>
      {p.notes && <p className="small muted">{p.notes}</p>}
    </Modal>
  ));
}

const productLabel = (p) => `${p.name}${p.sku ? ' · ' + p.sku : ''}`;

function NewPurchase({ suppliers, products, close }) {
  const [lines, setLines] = useState([]); // { product, quantity, unit_cost }
  const [search, setSearch] = useState('');
  const [sup, setSup] = useState('');
  const [inv, setInv] = useState('');
  const [date, setDate] = useState(today());
  const [extra, setExtra] = useState('0');
  const [notes, setNotes] = useState('');
  const [upd, setUpd] = useState(true);
  const [busy, setBusy] = useState(false);

  function pick(value) {
    const v = value.trim().toLowerCase();
    if (!v) return false;
    const p = products.find((x) => productLabel(x).toLowerCase() === v || x.barcode === value.trim() || (x.sku || '').toLowerCase() === v);
    if (!p) return false;
    const ex = lines.find((l) => l.product.id === p.id);
    setLines(ex ? lines.map((l) => (l === ex ? { ...l, quantity: Number(l.quantity) + 1 } : l)) : [...lines, { product: p, quantity: 1, unit_cost: Number(p.cost) }]);
    setSearch('');
    return true;
  }
  const setLine = (line, patch) => setLines(lines.map((l) => (l === line ? { ...l, ...patch } : l)));
  const sub = round2(lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unit_cost), 0));

  async function save() {
    if (!lines.length) { toast('Agrega al menos un producto.', 'error'); return; }
    if (lines.some((l) => !(Number(l.quantity) > 0))) { toast('Todas las cantidades deben ser mayores a cero.', 'error'); return; }
    setBusy(true);
    try {
      const id = check(await sb.rpc('create_purchase', { p_purchase: {
        supplier_id: sup, invoice_number: inv, purchase_date: date, extra_costs: Number(extra || 0), notes, update_costs: upd,
        items: lines.map((l) => ({ product_id: l.product.id, quantity: Number(l.quantity), unit_cost: Number(l.unit_cost) }))
      } }));
      close(id);
    } catch (err) { showError(err); setBusy(false); }
  }

  return (
    <Modal title="Registrar compra" wide onClose={() => close(null)}
      footer={<><button className="btn" onClick={() => close(null)}>Cancelar</button><button className="btn btn-primary" data-ok disabled={busy} onClick={save}>Guardar compra</button></>}>
      <div className="form-grid">
        <label className="field"><span>Proveedor</span>
          <select data-sup value={sup} onChange={(e) => setSup(e.target.value)}>
            <option value="">Sin proveedor</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="field"><span>No. de factura</span><input data-inv value={inv} onChange={(e) => setInv(e.target.value)} /></label>
        <label className="field"><span>Fecha</span><input type="date" data-date value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="field"><span>Gastos asociados (flete, descarga, etc.)</span><input type="number" min="0" step="0.01" data-extra value={extra} onChange={(e) => setExtra(e.target.value)} /></label>
      </div>
      <label className="field"><span>Agregar producto</span>
        <input type="search" placeholder="Buscar por nombre, SKU o código" data-ps list="purchase-products" value={search}
          onChange={(e) => { setSearch(e.target.value); if (products.some((p) => productLabel(p) === e.target.value)) pick(e.target.value); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); pick(search); } }} />
      </label>
      <datalist id="purchase-products">{products.map((p) => <option key={p.id} value={productLabel(p)} />)}</datalist>
      <div data-lines>
        {lines.length ? (
          <div className="table-wrap"><table>
            <thead><tr><th>Producto</th><th className="num">Cantidad recibida</th><th className="num">Costo unitario</th><th className="num">Total</th><th /></tr></thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.product.id}>
                  <td>{l.product.name}<div className="small muted">Existencia actual {num(l.product.stock)}</div></td>
                  <td className="num"><input type="number" min="0.01" step="0.01" data-f="quantity" style={{ width: 100, textAlign: 'right' }} value={l.quantity} onChange={(e) => setLine(l, { quantity: e.target.value })} /></td>
                  <td className="num"><input type="number" min="0" step="0.01" data-f="unit_cost" style={{ width: 110, textAlign: 'right' }} value={l.unit_cost} onChange={(e) => setLine(l, { unit_cost: e.target.value })} /></td>
                  <td className="num mono">{money(Number(l.quantity) * Number(l.unit_cost))}</td>
                  <td className="actions"><button className="btn btn-sm btn-ghost" data-rm onClick={() => setLines(lines.filter((x) => x !== l))}>Quitar</button></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <div className="empty">Busca y agrega los productos que llegaron.</div>}
      </div>
      <label className="check"><input type="checkbox" data-upd checked={upd} onChange={(e) => setUpd(e.target.checked)} /> Actualizar el costo de los productos con el costo de esta compra</label>
      <label className="field"><span>Notas</span><textarea data-notes value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
      <div className="totals" style={{ maxWidth: 320, marginLeft: 'auto' }} data-tot>
        <div><span>Mercadería</span><span>{money(sub)}</span></div>
        <div><span>Gastos asociados</span><span>{money(Number(extra || 0))}</span></div>
        <div className="grand"><span>Total</span><span>{money(sub + Number(extra || 0))}</span></div>
      </div>
    </Modal>
  );
}
