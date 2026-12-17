// Comprobante de venta para imprimir
import { sb, check } from '../supabase.js?v=mxrzm7hl';
import { state } from '../state.js?v=mxrzm7hl';
import { esc, money, num, fmtDate, modal } from '../ui.js?v=mxrzm7hl';

export async function receiptHtml(saleId) {
  const sale = check(await sb.from('sales').select('*, sale_items(*)').eq('id', saleId).single());
  const s = state.settings;
  const { data: seller } = await sb.from('profiles').select('full_name, email').eq('id', sale.user_id).maybeSingle();
  return `
  <div class="receipt">
    ${s.logo_url ? `<div class="c"><img src="${esc(s.logo_url)}" alt="" style="max-width:80px;max-height:80px"></div>` : ''}
    <h3>${esc(s.business_name)}</h3>
    <div class="c">${esc(s.address || '')}</div>
    <div class="c">${s.nit ? 'NIT: ' + esc(s.nit) : ''} ${s.phone ? ' · Tel. ' + esc(s.phone) : ''}</div>
    <hr>
    <div>Comprobante #${sale.number}</div>
    <div>${fmtDate(sale.created_at, true)}</div>
    <div>Cliente: ${esc(sale.customer_name)} · NIT: ${esc(sale.customer_nit)}</div>
    <div>Atendió: ${esc(seller?.full_name || seller?.email || '')}</div>
    ${sale.status === 'anulada' ? '<div class="c"><strong>*** VENTA ANULADA ***</strong></div>' : ''}
    <hr>
    <table>
      ${sale.sale_items.map((i) => `
        <tr><td colspan="2">${esc(i.product_name)}</td></tr>
        <tr><td>${num(i.quantity)} x ${money(i.unit_price)}${Number(i.discount) ? ` (-${money(i.discount)})` : ''}</td><td style="text-align:right">${money(i.total)}</td></tr>`).join('')}
    </table>
    <hr>
    <table>
      <tr><td>Subtotal</td><td style="text-align:right">${money(sale.subtotal)}</td></tr>
      ${Number(sale.discount) ? `<tr><td>Descuento</td><td style="text-align:right">-${money(sale.discount)}</td></tr>` : ''}
      <tr><td>${esc(s.tax_name)} ${s.prices_include_tax ? '(incluido)' : ''}</td><td style="text-align:right">${money(sale.tax)}</td></tr>
      <tr><td><strong>TOTAL</strong></td><td style="text-align:right"><strong>${money(sale.total)}</strong></td></tr>
      <tr><td>Pago (${esc(sale.payment_method)})</td><td style="text-align:right">${money(sale.amount_paid)}</td></tr>
      <tr><td>Cambio</td><td style="text-align:right">${money(sale.change_given)}</td></tr>
    </table>
    <hr>
    <div class="c">${esc(s.receipt_footer || '')}</div>
    <div class="c" style="font-size:10px">Documento sin validez fiscal</div>
  </div>`;
}

export async function showReceipt(saleId) {
  const html = await receiptHtml(saleId);
  const { dialog } = modal({
    title: 'Comprobante',
    body: html,
    footer: '<button class="btn" data-close>Cerrar</button><button class="btn btn-primary" data-print>Imprimir</button>'
  });
  dialog.querySelector('[data-print]').addEventListener('click', () => printHtml(html));
}

export function printHtml(html) {
  const area = document.getElementById('print-area');
  area.innerHTML = html;
  // El modal abierto queda por encima; se cierra el foco de impresión al terminar
  const open = document.querySelector('dialog[open]');
  if (open) open.close();
  setTimeout(() => { window.print(); setTimeout(() => { area.innerHTML = ''; }, 500); }, 50);
}
