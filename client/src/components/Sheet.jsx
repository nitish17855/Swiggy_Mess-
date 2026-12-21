import { useEffect, useRef, useId } from 'react';
import { X } from 'lucide-react';

export function Sheet({open, onClose, title, children, drawer=false}) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => { dialog.close(); trigger?.focus({preventScroll:true}); };
  }, [open]);
  if (!open) return null;
  return <dialog ref={ref} className={drawer?'drawer':''} aria-labelledby={id}
    onCancel={onClose} onClick={e=>{if(e.target===e.currentTarget) onClose();}}>
    <div className="stack">
      <div className="between"><h2 id={id}>{title}</h2>
        <button aria-label="Close dialog" onClick={onClose}><X size={20}/></button></div>
      {children}
    </div>
  </dialog>;
}