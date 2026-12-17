import { useState, useRef, useEffect, useSyncExternalStore } from 'react';
import { subscribeFeedback, getToasts, getModals, openModal } from '../lib/feedback.js';
import { Modal } from './Modal.jsx';

export function FeedbackHost() {
  const toasts = useSyncExternalStore(subscribeFeedback, getToasts);
  const modals = useSyncExternalStore(subscribeFeedback, getModals);
  return (
    <>
      {modals.map((m) => <ModalSlot key={m.id} render={m.render} />)}
      <div className="toasts" id="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast${t.type === 'error' ? ' error' : ''}`}>{t.msg}</div>)}
      </div>
    </>
  );
}

function ModalSlot({ render }) { return render(); }

// Confirmación: devuelve true o false
export function confirmDialog(message, { okText = 'Confirmar', danger = false } = {}) {
  return openModal((close) => (
    <Modal title="Confirmar" onClose={() => close(false)}
      footer={<>
        <button className="btn" onClick={() => close(false)}>Cancelar</button>
        <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} data-ok onClick={() => close(true)}>{okText}</button>
      </>}>
      <p>{message}</p>
    </Modal>
  )).then((v) => v === true);
}

// Pide un dato: devuelve el texto o null si se cancela
export function promptDialog(message, { label = '', type = 'text', value = '', okText = 'Aceptar', required = true } = {}) {
  return openModal((close) => <Prompt {...{ message, label, type, value, okText, required, close }} />).then((v) => (v === undefined ? null : v));
}

function Prompt({ message, label, type, value, okText, required, close }) {
  const [v, setV] = useState(value);
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const ok = () => { if (required && !v.trim()) { ref.current.focus(); return; } close(v); };
  return (
    <Modal title={message} onClose={() => close(null)}
      footer={<><button className="btn" onClick={() => close(null)}>Cancelar</button><button className="btn btn-primary" data-ok onClick={ok}>{okText}</button></>}>
      <label className="field"><span>{label}</span>
        <input ref={ref} name="v" type={type} value={v} required={required} autoComplete="off"
          onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } }} />
      </label>
    </Modal>
  );
}
