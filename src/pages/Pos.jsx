// Punto de venta: agregar productos, descuentos, totales, cobro y comprobante
import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { sb, check } from '../lib/supabase.js';
import { useAppState, is } from '../lib/state.js';
import { money, num, round2 } from '../lib/format.js';
import { toast, showError, openModal } from '../lib/feedback.js';
import { fetchAll, activePromotions } from '../lib/data.js';
import { refreshBadges } from '../lib/auth.js';
import { promoFor, computeTotals } from '../lib/pricing.js';
import { useLoad, useDebounced } from '../lib/hooks.js';
import { Loading } from '../components/Table.jsx';
import { Modal } from '../components/Modal.jsx';
import { showReceipt } from '../components/Receipt.jsx';

const DEFAULT_CUSTOMER = { id: null, name: 'Consumidor final', nit: 'CF' };

async function loadPos() {
  const [products, cats, promos, customers, session] = await Promise.all([
    sb.from('products').select('*').eq('active', true).order('name').then(check),
    fetchAll('categories'),
    activePromotions(),
    sb.from('customers').select('id, name, nit').order('name').then(check),
    sb.from('cash_sessions').select('id').eq('status', 'abierta').limit(1).maybeSingle().then((r) => r.data)
  ]);
  return { products, cats, promos, customers, session };
}

export default function Pos() {
  const { settings } = useAppState();
  const { data, setData } = useLoad(loadPos, []);
  const [term, setTerm] = useState('');
  const q = useDebounced(term, 120);
  const [category, setCategory] = useState('');
  const [cart, setCart] = useState([]); // { product, qty, price, discount, promo }
  const [extra, setExtra] = useState({ type: 'monto', value: '0' });
  const [customer, setCustomer] = useState(DEFAULT_CUSTOMER);
  const [method, setMethod] = useState('efectivo');
  const [paid, setPaid] = useState('');
  const [busy, setBusy] = useState(false);
  const searchRef = useRef(null);
  useEffect(() => { if (data) searchRef.current?.focus(); }, [!!data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <Loading />;
  const { products, cats, promos, customers, session } = data;

  const withPromo = (l) => ({ ...l, ...promoFor(l.product, l.qty, promos) });
  function add(p, qty = 1) {
    const line = cart.find((l) => l.product.id === p.id);
    if ((line ? line.qty : 0) + qty > Number(p.stock)) { toast(`Solo hay ${num(p.stock)} de ${p.name}.`, 'error'); return; }
    setCart(line
      ? cart.map((l) => (l === line ? withPromo({ ...l, qty: l.qty + qty }) : l))
      : [...cart, withPromo({ product: p, qty, price: Number(p.price), discount: 0, promo: null })]);
  }
  function setQty(line, n) {
    if (n <= 0) { setCart(cart.filter((l) => l !== line)); return; }
    if (n > Number(line.product.stock)) { toast(`Solo hay ${num(line.product.stock)} de ${line.product.name}.`, 'error'); n = Number(line.product.stock); }
    setCart(cart.map((l) => (l === line ? withPromo({ ...l, qty: n }) : l)));
  }

  const sub = cart.reduce((s, l) => s + l.qty * l.price - l.discount, 0);
  const extraAmt = round2(extra.type === 'porcentaje' ? sub * Number(extra.value || 0) / 100 : Number(extra.value || 0));
  const t = computeTotals(cart, extraAmt, settings);
  const change = Math.max(0, Number(paid || 0) - t.total);

  const term_ = q.trim().toLowerCase();
  const list = products.filter((p) => (!category || String(p.category_id) === category)
    && (!term_ || [p.name, p.sku, p.barcode].some((v) => String(v || '').toLowerCase().includes(term_)))).slice(0, 120);

  // Lector de códigos de barras: escribe el código y presiona Enter
  function onScan(e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = term.trim();
    if (!code) return;
    const exact = products.find((p) => p.barcode === code || (p.sku && p.sku.toLowerCase() === code.toLowerCase()));
    const matches = products.filter((p) => p.name.toLowerCase().includes(code.toLowerCase()));
    const pick = exact || (matches.length === 1 ? matches[0] : null);
    if (pick) { add(pick); setTerm(''); }
    else toast('No se encontró un producto con ese código.', 'error');
  }

  async function pickCustomer() {
    const c = await openModal((close) => <CustomerPicker customers={customers} close={close} />);
    if (c) setCustomer(c);
  }

  async function charge() {
    if (!cart.length) { toast('Agrega al menos un producto.', 'error'); return; }
    const amount = paid === '' ? t.total : Number(paid);
    if (method === 'efectivo' && amount < t.total) { toast('El monto recibido es menor al total.', 'error'); return; }
    setBusy(true);
    try {
      // El descuento extra se reparte entre las líneas en proporción a su importe
      const extraTotal = t.discount - t.promoDiscount;
      let assigned = 0;
      const items = cart.map((l, i) => {
        const lineNet = l.qty * l.price - l.discount;
        let share = sub > 0 ? round2(extraTotal * lineNet / sub) : 0;
        if (i === cart.length - 1) share = round2(extraTotal - assigned);
        assigned += share;
        return { product_id: l.product.id, quantity: l.qty, unit_price: l.price, discount: round2(l.discount + share), promotion_id: l.promo?.id ?? null };
      });
      const res = check(await sb.rpc('create_sale', { p_sale: {
        customer_id: customer.id, customer_name: customer.name, customer_nit: customer.nit,
        payment_method: method, amount_paid: amount,
        subtotal: t.subtotal, discount: t.discount, tax: t.tax, total: t.total, items
      } }));
      toast(`Venta #${res.number} registrada.`);
      // Actualiza existencias locales
      const sold = Object.fromEntries(cart.map((l) => [l.product.id, l.qty]));
      setData({ ...data, products: products.map((p) => (sold[p.id] ? { ...p, stock: Number(p.stock) - sold[p.id] } : p)) });
      setCart([]); setPaid(''); setExtra({ ...extra, value: '0' }); setCustomer(DEFAULT_CUSTOMER);
      refreshBadges();
      await showReceipt(res.id);
    } catch (err) { showError(err); }
    setBusy(false);
  }

  return (
    <>
      {!session && (
        <div className="alert alert-warning">No hay una caja abierta. Puedes vender, pero el efectivo no se sumará a ninguna caja.{' '}
          {is('vendedor') ? 'Pide a un cajero que la abra.' : <>Ábrela en <Link to="/caja">Caja</Link>.</>}
        </div>
      )}
      <div className="pos">
        <div className="grid" style={{ gap: 12 }}>
          <div className="toolbar">
            <input ref={searchRef} type="search" className="grow" data-q placeholder="Buscar por nombre, SKU o escanear código de barras"
              value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={onScan} />
          </div>
          <div className="toolbar" data-cats>
            <button className={`btn btn-sm${category === '' ? ' btn-primary' : ''}`} data-cat="" onClick={() => setCategory('')}>Todo</button>
            {cats.map((c) => <button key={c.id} className={`btn btn-sm${category === String(c.id) ? ' btn-primary' : ''}`} data-cat={c.id} onClick={() => setCategory(String(c.id))}>{c.name}</button>)}
          </div>
          <div className="product-grid" data-grid>
            {list.length ? list.map((p) => (
              <button key={p.id} className="product-tile" data-id={p.id} disabled={Number(p.stock) <= 0} onClick={() => add(p)}>
                {p.image_url ? <img src={p.image_url} alt="" loading="lazy" /> : <div className="ph">{(p.sku || p.name).slice(0, 8)}</div>}
                <span className="name">{p.name}</span>
                <span className="price">{money(p.price)}</span>
                <span className="small muted">{Number(p.stock) <= 0 ? 'Agotado' : `Quedan ${num(p.stock)}`}</span>
              </button>
            )) : <div className="empty">No se encontraron productos.</div>}
          </div>
        </div>
        <aside className="card ticket">
          <div className="card-head" style={{ margin: 0 }}><h3>Venta</h3><button className="btn btn-sm btn-ghost" data-clear onClick={() => setCart([])}>Vaciar</button></div>
          <div className="toolbar">
            <div className="grow small"><span className="label-caps">Cliente</span><div data-cust-name><strong>{customer.name}</strong> · NIT {customer.nit}</div></div>
            <button className="btn btn-sm" data-cust onClick={pickCustomer}>Cambiar</button>
          </div>
          <div className="ticket-lines" data-lines>
            {cart.length ? cart.map((l) => (
              <div className="ticket-line" key={l.product.id}>
                <div><strong className="small">{l.product.name}</strong>
                  <div className="small muted">{money(l.price)} c/u{l.promo ? ` · ${l.promo.name} (-${money(l.discount)})` : ''}</div></div>
                <div className="right mono small">{money(l.qty * l.price - l.discount)}</div>
                <div className="qty">
                  <button className="btn btn-sm" data-dec onClick={() => setQty(l, l.qty - 1)}>−</button>
                  <QtyInput value={l.qty} onCommit={(n) => setQty(l, n)} />
                  <button className="btn btn-sm" data-inc onClick={() => setQty(l, l.qty + 1)}>+</button>
                </div>
                <div className="right"><button className="btn btn-sm btn-ghost" data-del onClick={() => setQty(l, 0)}>Quitar</button></div>
              </div>
            )) : <div className="empty">Agrega productos tocándolos o escaneando su código.</div>}
          </div>
          <div className="toolbar">
            <span className="label-caps">Descuento extra</span>
            <select data-extype style={{ width: 'auto' }} value={extra.type} onChange={(e) => setExtra({ ...extra, type: e.target.value })}>
              <option value="monto">{settings.currency_symbol}</option><option value="porcentaje">%</option>
            </select>
            <input type="number" min="0" step="0.01" data-exval style={{ width: 90 }} value={extra.value} onChange={(e) => setExtra({ ...extra, value: e.target.value })} />
          </div>
          <div className="totals" data-totals>
            <div><span>Subtotal</span><span className="mono">{money(t.subtotal)}</span></div>
            {t.discount ? <div><span>Descuentos</span><span className="mono">-{money(t.discount)}</span></div> : null}
            <div><span>{settings.tax_name} {settings.prices_include_tax ? 'incluido' : ''} ({num(settings.tax_rate)}%)</span><span className="mono">{money(t.tax)}</span></div>
            <div className="grand"><span>Total</span><span>{money(t.total)}</span></div>
          </div>
          <div className="form-grid">
            <label className="field"><span>Forma de pago</span>
              <select data-pay value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="efectivo">Efectivo</option><option value="tarjeta">Tarjeta</option><option value="transferencia">Transferencia</option><option value="mixto">Mixto</option>
              </select>
            </label>
            <label className="field"><span>Recibido</span><input type="number" min="0" step="0.01" data-paid value={paid} onChange={(e) => setPaid(e.target.value)} /></label>
          </div>
          <div className="totals"><div><span>Cambio</span><strong data-change>{money(change)}</strong></div></div>
          <button className="btn btn-primary btn-lg btn-block" data-charge disabled={busy} onClick={charge}>Cobrar</button>
        </aside>
      </div>
    </>
  );
}

// Cantidad editable que se aplica al salir del campo o con Enter
function QtyInput({ value, onCommit }) {
  const [v, setV] = useState(String(value));
  useEffect(() => { setV(String(value)); }, [value]);
  return <input type="number" min="0" step="1" data-qty value={v} onChange={(e) => setV(e.target.value)}
    onBlur={() => onCommit(Number(v))} onKeyDown={(e) => { if (e.key === 'Enter') onCommit(Number(v)); }} />;
}

function CustomerPicker({ customers, close }) {
  const [t, setT] = useState('');
  const [name, setName] = useState('Consumidor final');
  const [nit, setNit] = useState('CF');
  const s = t.toLowerCase();
  const list = customers.filter((c) => !s || c.name.toLowerCase().includes(s) || String(c.nit).toLowerCase().includes(s)).slice(0, 50);
  return (
    <Modal title="Cliente de la venta" onClose={() => close(null)}
      footer={<><button className="btn" onClick={() => close(null)}>Cancelar</button>
        <button className="btn btn-primary" data-use onClick={() => close({ id: null, name: name || 'Consumidor final', nit: nit || 'CF' })}>Usar estos datos</button></>}>
      <input type="search" placeholder="Buscar por nombre o NIT" data-cs value={t} onChange={(e) => setT(e.target.value)} autoFocus />
      <div data-cl style={{ display: 'grid', gap: 4, maxHeight: 300, overflow: 'auto' }}>
        {list.length ? list.map((c) => (
          <button key={c.id} className="btn" style={{ justifyContent: 'space-between' }} data-c={c.id} onClick={() => close({ id: c.id, name: c.name, nit: c.nit || 'CF' })}>
            <span>{c.name}</span><span className="mono small">{c.nit}</span>
          </button>
        )) : <div className="muted small">Sin resultados</div>}
      </div>
      <hr style={{ border: 0, borderTop: '1px solid var(--line)', width: '100%' }} />
      <div className="label-caps">O escribe los datos sin guardar</div>
      <div className="form-grid">
        <label className="field"><span>Nombre</span><input data-nn value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>NIT</span><input data-nt value={nit} onChange={(e) => setNit(e.target.value)} /></label>
      </div>
    </Modal>
  );
}
