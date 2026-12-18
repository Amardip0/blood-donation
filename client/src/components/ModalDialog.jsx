import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

export default function ModalDialog({ open, onClose, title, eyebrow = "LIFEFLOW SECURE WORKSPACE", children }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      if (open) onClose();
    };
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, [open, onClose]);

  const isOutside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      className="modal-dialog"
      onPointerDown={(e) => {
        if (!("closedBy" in HTMLDialogElement.prototype) && dialogRef.current) {
          pressedOutsideRef.current = isOutside(e, dialogRef.current);
        }
      }}
      onPointerUp={(e) => {
        if (!("closedBy" in HTMLDialogElement.prototype) && dialogRef.current) {
          if (pressedOutsideRef.current && isOutside(e, dialogRef.current)) {
            onClose();
          }
          pressedOutsideRef.current = false;
        }
      }}
    >
      <div className="modal-inner">
        <div className="modal-head">
          <div>
            <span className="eyebrow">{eyebrow}</span>
            <h1 id={titleId} className="modal-title">{title}</h1>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
