import { useEffect, useRef, useState, useCallback } from 'react';
import { showError } from './feedback.js';

// Carga datos al montar y cuando cambian deps. Ignora respuestas que llegan
// después de salir de la pantalla o de una carga más nueva.
export function useLoad(fn, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const token = useRef(0);
  const reload = useCallback(async () => {
    const t = ++token.current;
    try {
      const v = await fn();
      if (t === token.current) { setData(v); setError(null); }
    } catch (e) {
      if (t === token.current) { setError(e); showError(e); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); return () => { token.current++; }; }, [reload]);
  return { data, error, reload, setData };
}

// Valor que se actualiza después de una pausa (para búsquedas)
export function useDebounced(value, ms = 150) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
