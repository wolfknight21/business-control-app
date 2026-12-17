// Reemplazo de supabase-js con datos simulados, solo para pruebas automáticas (vite build --mode mock)
const client = (function () {
  const uid = 'u1';
  const now = new Date().toISOString();
  const db = {
    business_settings: [{ id: 1, business_name: 'Tienda Prueba', address: 'Zona 1', nit: '123', phone: '555', logo_url: '', currency_symbol: 'Q', currency_code: 'GTQ', tax_name: 'IVA', tax_rate: 12, prices_include_tax: true, receipt_footer: 'Gracias', session_timeout_min: 15, max_login_attempts: 5, invoice_title: 'Factura', invoice_legal_name: 'Tienda Prueba S.A.', invoice_establishment: '1', invoice_regime: 'Pequeño contribuyente', invoice_series: 'A', invoice_next_number: 2, invoice_email: 'f@x.com', invoice_notes: 'Nota', invoice_footer: 'Gracias por su compra' }],
    profiles: [{ id: uid, email: 'a@x.com', full_name: 'Ana Admin', role: window.__role || 'admin', active: true, created_at: now }, { id: 'u2', email: 'v@x.com', full_name: 'Victor', role: 'vendedor', active: false, created_at: now }],
    categories: [{ id: 1, name: 'Bebidas' }], brands: [{ id: 1, name: 'Marca' }],
    products: [{ id: 1, sku: 'A1', barcode: '111', name: 'Agua', category_id: 1, brand_id: 1, price: 5, cost: 2, stock: 10, min_stock: 3, unit: 'unidad', image_url: '', expires_at: null, warranty_days: 30, active: true, description: '' },
               { id: 2, sku: 'B1', barcode: '222', name: 'Pan', category_id: 1, brand_id: null, price: 3, cost: 1, stock: 1, min_stock: 2, unit: 'unidad', image_url: '', expires_at: '2026-12-25', warranty_days: 0, active: true, description: '' }],
    customers: [{ id: 1, name: 'Juan', nit: '999', phone: '', email: '', address: '' }],
    suppliers: [{ id: 1, name: 'Distribuidora', nit: '1', contact_name: 'X', phone: '', email: '' }],
    sales: [{ id: 1, number: 1, customer_id: 1, customer_name: 'Juan', customer_nit: '999', user_id: uid, subtotal: 13, discount: 0, tax: 1.39, total: 13, cost_total: 5, payment_method: 'efectivo', amount_paid: 20, change_given: 7, status: 'completada', created_at: now,
      sale_items: [{ id: 1, product_id: 1, product_name: 'Agua', quantity: 2, unit_price: 5, unit_cost: 2, discount: 0, total: 10, returned_quantity: 0, products: { warranty_days: 30 } }] }],
    sale_items: [], purchases: [{ id: 1, supplier_id: 1, invoice_number: 'F1', purchase_date: now.slice(0, 10), subtotal: 10, extra_costs: 2, total: 12 }],
    purchase_items: [{ id: 1, purchase_id: 1, product_name: 'Pan', quantity: 5, unit_cost: 2, total: 10 }],
    cash_sessions: [{ id: 1, opened_by: uid, opened_at: now, opening_amount: 100, status: 'abierta' }, { id: 2, opened_by: uid, opened_at: now, closed_at: now, closed_by: uid, opening_amount: 50, expected_amount: 60, counted_amount: 59, difference: -1, status: 'cerrada', notes: '' }],
    cash_movements: [{ id: 1, session_id: 1, type: 'venta', amount: 13, description: 'Venta #1', user_id: uid, created_at: now }],
    promotions: [{ id: 1, name: '10%', type: 'porcentaje', value: 10, min_quantity: 1, active: true, applies_to_all: false, created_at: now, promotion_products: [{ product_id: 1 }] }],
    promotion_products: [], expenses: [{ id: 1, category: 'alquiler', amount: 100, expense_date: now.slice(0, 10), description: 'Local', paid_from_cash: false }],
    returns: [{ id: 1, sale_id: 1, type: 'devolucion', reason: 'x', refund_amount: 5, restock: true, created_at: now, user_id: uid, sales: { number: 1 }, return_items: [{ product_name: 'Agua', quantity: 1 }] }],
    return_items: [], stock_movements: [{ id: 1, product_id: 1, type: 'salida', quantity: 2, stock_after: 8, reason: 'Venta', reference: 'Venta #1', user_id: uid, created_at: now, products: { name: 'Agua' } }],
    approval_requests: [{ id: 1, action: 'anular_venta', entity: 'sales', entity_id: '1', summary: 'Anular venta #1', payload: { reason: 'error' }, status: 'pendiente', requested_by: 'u2', created_at: now }],
    audit_log: [{ id: 1, user_email: 'a@x.com', action: 'modificar', entity: 'products', entity_id: '1', old_data: { name: 'Agua', price: 4 }, new_data: { name: 'Agua', price: 5 }, created_at: now }],
    invoices: [{ id: 1, series: 'A', number: 1, sale_id: 1, customer_id: 1, customer_name: 'Juan', customer_nit: '999', customer_address: 'Ciudad', issue_date: now.slice(0, 10), subtotal: 10, discount: 0, tax: 1.07, total: 10, notes: '', status: 'emitida', void_reason: '', fel_status: 'pendiente', fel_uuid: '', fel_series: '', fel_number: '', user_id: uid, created_at: now,
      invoice_items: [{ id: 1, invoice_id: 1, product_id: 1, description: 'Agua', quantity: 2, unit_price: 5, discount: 0, total: 10 }] }],
    invoice_items: [],
    error_log: [{ id: 1, message: 'Boom', stack: 'at x', context: {}, url: 'http://x/#/inicio', user_agent: 'UA', created_at: now }]
  };
  window.__calls = [];
  class Q {
    constructor(t) { this.t = t; this.filters = []; this.op = 'select'; this.one = false; this.maybe = false; this.head = false; }
    select(_s, o) { if (o?.head) this.head = true; return this; }
    insert(v) { this.op = 'insert'; this.v = v; return this; }
    update(v) { this.op = 'update'; this.v = v; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(k, v) { this.filters.push((r) => String(r[k]) === String(v)); return this; }
    in(k, v) { this.filters.push((r) => v.map(String).includes(String(r[k]))); return this; } not() { return this; }
    gte() { return this; } lte() { return this; } gt() { return this; }
    order() { return this; } limit() { return this; } range(a) { this.rangeFrom = a; return this; }
    maybeSingle() { this.maybe = true; return this; }
    singleRow() {}
    then(res, rej) {
      window.__calls.push([this.op, this.t, this.v]);
      let rows = (db[this.t] || []).filter((r) => this.filters.every((f) => f(r)));
      if (this.rangeFrom) rows = [];
      let data = rows;
      if (this.op === 'insert') data = [{ id: 99, ...(Array.isArray(this.v) ? this.v[0] : this.v) }];
      if (this.op === 'update') data = rows.map((r) => ({ ...r, ...this.v }));
      if (this.one || this.maybe) data = data[0] ?? null;
      const out = { data: this.head ? null : data, error: null, count: rows.length };
      return Promise.resolve(out).then(res, rej);
    }
  }
  Q.prototype.single = function () { this.one = true; return this; };
  const client = {
    from: (t) => new Q(t),
    rpc: (fn, args) => { window.__calls.push(['rpc', fn, args]); return Promise.resolve({ data: fn === 'create_sale' ? { id: 1, number: 2 } : fn === 'create_invoice' ? { id: 1, series: 'A', number: 2 } : 1, error: null }); },
    auth: {
      getSession: async () => ({ data: { session: window.__noSession ? null : { user: { id: uid } } } }),
      onAuthStateChange: () => ({ data: { subscription: {} } }),
      signInWithPassword: async () => ({ error: null }), signOut: async () => ({}), signUp: async () => ({ data: { user: { id: 'n', identities: [1] } }, error: null }),
      resetPasswordForEmail: async () => ({ data: {}, error: null }), updateUser: async () => ({ data: {}, error: null })
    },
    storage: { from: () => ({ upload: async () => ({ data: {}, error: null }), getPublicUrl: () => ({ data: { publicUrl: 'x' } }) }) }
  };
  return client;
})();
export function createClient() { return client; }
