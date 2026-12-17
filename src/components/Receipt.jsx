// Comprobante de venta para ver e imprimir
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { sb, check } from '../lib/supabase.js';
import { state } from '../lib/state.js';
import { money, num, fmtDate } from '../lib/format.js';
import { openModal } from '../lib/feedback.js';
import { Modal } from './Modal.jsx';

export async function loadReceipt(saleId) {
  const sale = check(await sb.from('sales').select('*, sale_items(*)').eq('id', saleId).single());
  const { data: seller } = await sb.from('profiles').select('full_name, email').eq('id', sale.user_id).maybeSingle();
  return { sale, seller };
}

export function Receipt({ sale, seller }) {
  const s = state.settings;
  const right = { textAlign: 'right' };
  return (
    <div className="receipt">
      {s.logo_url && <div className="c"><img src={s.logo_url} alt="" style={{ maxWidth: 80, maxHeight: 80 }} /></div>}
      <h3>{s.business_name}</h3>
      <div className="c">{s.address || ''}</div>
      <div className="c">{s.nit ? 'NIT: ' + s.nit : ''} {s.phone ? ' · Tel. ' + s.phone : ''}</div>
      <hr />
      <div>Comprobante #{sale.number}</div>
      <div>{fmtDate(sale.created_at, true)}</div>
      <div>Cliente: {sale.customer_name} · NIT: {sale.customer_nit}</div>
      <div>Atendió: {seller?.full_name || seller?.email || ''}</div>
      {sale.status === 'anulada' && <div className="c"><strong>*** VENTA ANULADA ***</strong></div>}
      <hr />
      <table><tbody>
        {[...sale.sale_items].sort((a, b) => a.id - b.id).map((i) => (
          <FragmentRows key={i.id} i={i} right={right} />
        ))}
      </tbody></table>
      <hr />
      <table><tbody>
        <tr><td>Subtotal</td><td style={right}>{money(sale.subtotal)}</td></tr>
        {Number(sale.discount) ? <tr><td>Descuento</td><td style={right}>-{money(sale.discount)}</td></tr> : null}
        <tr><td>{s.tax_name} {s.prices_include_tax ? '(incluido)' : ''}</td><td style={right}>{money(sale.tax)}</td></tr>
        <tr><td><strong>TOTAL</strong></td><td style={right}><strong>{money(sale.total)}</strong></td></tr>
        <tr><td>Pago ({sale.payment_method})</td><td style={right}>{money(sale.amount_paid)}</td></tr>
        <tr><td>Cambio</td><td style={right}>{money(sale.change_given)}</td></tr>
      </tbody></table>
      <hr />
      <div className="c">{s.receipt_footer || ''}</div>
      <div className="c" style={{ fontSize: 10 }}>Documento sin validez fiscal</div>
    </div>
  );
}

function FragmentRows({ i, right }) {
  return (
    <>
      <tr><td colSpan={2}>{i.product_name}</td></tr>
      <tr><td>{num(i.quantity)} x {money(i.unit_price)}{Number(i.discount) ? ` (-${money(i.discount)})` : ''}</td><td style={right}>{money(i.total)}</td></tr>
    </>
  );
}

// Imprime un elemento React en el área de impresión
let printRoot = null;
export function printElement(element) {
  const area = document.getElementById('print-area');
  printRoot ??= createRoot(area);
  flushSync(() => printRoot.render(element));
  setTimeout(() => { window.print(); setTimeout(() => printRoot.render(null), 500); }, 50);
}

export async function showReceipt(saleId) {
  const data = await loadReceipt(saleId);
  return openModal((close) => <ReceiptModal data={data} close={close} />);
}

function ReceiptModal({ data, close }) {
  const print = () => { close(); printElement(<Receipt {...data} />); };
  return (
    <Modal title="Comprobante" onClose={close}
      footer={<><button className="btn" onClick={close}>Cerrar</button><button className="btn btn-primary" data-print onClick={print}>Imprimir</button></>}>
      <Receipt {...data} />
    </Modal>
  );
}
