interface ConfirmDialogProps {
  title: string;
  message: string;
  okLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Diálogo de confirmación sencillo. */
export function ConfirmDialog({
  title,
  message,
  okLabel = 'Eliminar',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <div className="dialog-backdrop" onClick={onCancel}>
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="dialog-title">{title}</h3>
        <div className="dialog-content">{message}</div>
        <div className="dialog-actions">
          <button type="button" className="btn btn-text" onClick={onCancel}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onConfirm}
          >
            {okLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
