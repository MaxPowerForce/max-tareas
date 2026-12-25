import { useState, type FormEvent } from 'react';

interface TextPromptDialogProps {
  title: string;
  initial?: string;
  placeholder?: string;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}

/** Diálogo para pedir un texto (nueva tarea, nombre de proyecto, etc.). */
export function TextPromptDialog({
  title,
  initial = '',
  placeholder = '',
  onSubmit,
  onCancel,
}: TextPromptDialogProps) {
  const [value, setValue] = useState(initial);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    onSubmit(trimmed);
  };

  return (
    <div className="dialog-backdrop" onClick={onCancel}>
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <h3 className="dialog-title">{title}</h3>
        <div className="dialog-content">
          <input
            className="input"
            autoFocus
            value={value}
            placeholder={placeholder}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>
        <div className="dialog-actions">
          <button type="button" className="btn btn-text" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Aceptar
          </button>
        </div>
      </form>
    </div>
  );
}
