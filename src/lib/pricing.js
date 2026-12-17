// Cálculo de promociones y totales de una venta
import { round2 } from './format.js';

// Calcula el mejor descuento de promoción para una línea
export function promoFor(product, qty, promos) {
  let best = { discount: 0, promo: null };
  for (const p of promos) {
    const applies = p.applies_to_all || (p.promotion_products || []).some((x) => x.product_id === product.id);
    if (!applies) continue;
    const price = Number(product.price);
    const minQ = Number(p.min_quantity || 1);
    const val = Number(p.value);
    let d = 0;
    if (p.type === 'porcentaje' && qty >= minQ) d = qty * price * val / 100;
    else if (p.type === 'monto' && qty >= minQ) d = Math.min(val, price) * qty;
    else if (p.type === 'precio_especial' && qty >= minQ && val < price) d = (price - val) * qty;
    else if (p.type === 'cantidad' && minQ > 0 && val < minQ) d = Math.floor(qty / minQ) * (minQ - val) * price; // lleva N, paga M
    d = round2(d);
    if (d > best.discount) best = { discount: d, promo: p };
  }
  return best;
}

export function computeTotals(lines, extraDiscount, settings) {
  const subtotal = round2(lines.reduce((s, l) => s + l.qty * l.price, 0));
  const promoDiscount = round2(lines.reduce((s, l) => s + l.discount, 0));
  const discount = round2(Math.min(subtotal, promoDiscount + extraDiscount));
  const base = round2(subtotal - discount);
  const rate = Number(settings.tax_rate || 0) / 100;
  let tax, total;
  if (settings.prices_include_tax) { total = base; tax = round2(base - base / (1 + rate)); }
  else { tax = round2(base * rate); total = round2(base + tax); }
  return { subtotal, promoDiscount, discount, tax, total };
}
