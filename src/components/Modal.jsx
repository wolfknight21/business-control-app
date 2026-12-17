import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

// Ventana modal con <dialog> nativo. Esc o "Cerrar" llaman a onClose.
export function Modal({ title, children, footer, wide = false, onClose, className = '' }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const d = ref.current;
    if (!d.open) d.showModal();
    const onCancel = (e) => { e.preventDefault(); closeRef.current?.(); };
    d.addEventListener('cancel', onCancel);
    return () => { d.removeEventListener('cancel', onCancel); if (d.open) d.close(); };
  }, []);
  return createPortal(
    <dialog ref={ref} className={`${wide ? 'wide' : ''} ${className}`.trim()}>
      <div className="modal-head">
        <h3>{title}</h3>
        <button className="btn btn-ghost btn-sm" type="button" aria-label="Cerrar" onClick={() => onClose?.()}>Cerrar</button>
      </div>
      <div className="modal-body">{children}</div>
      {footer && <div className="modal-foot">{footer}</div>}
    </dialog>,
    document.body
  );
}
