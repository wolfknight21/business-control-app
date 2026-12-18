// Categorías de gastos: las maneja el administrador en Configuración
import { sb } from './supabase.js';

// Claves que se guardaban cuando la lista era fija
const LEGACY = {
  alquiler: 'Alquiler', electricidad: 'Electricidad', agua: 'Agua', internet: 'Internet y teléfono', transporte: 'Transporte',
  servicios: 'Servicios', mantenimiento: 'Mantenimiento', salarios: 'Salarios', otros: 'Otros'
};

export const catName = (v) => LEGACY[v] || v || '';

// "Otros" siempre al final
const sortNames = (a, b) => (a === 'Otros') - (b === 'Otros') || a.localeCompare(b, 'es');

// Devuelve { ready, rows, options: [[valor, nombre]] }. Sin la migración 05 se usa la lista fija de antes.
export async function loadExpenseCategories() {
  const { data, error } = await sb.from('expense_categories').select('id, name');
  if (error) return { ready: false, rows: [], options: Object.entries(LEGACY) };
  const rows = data.sort((a, b) => sortNames(a.name, b.name));
  return { ready: true, rows, options: rows.map((c) => [c.name, c.name]) };
}
