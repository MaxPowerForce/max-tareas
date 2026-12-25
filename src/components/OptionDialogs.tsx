import { useState, type FormEvent } from 'react';
import { Check, Pencil, Plus } from 'lucide-react';

import type { Repository } from '../data/repository';
import type { OptionItem, OptionKind } from '../types/models';
import { kPalette } from '../utils/utils';
import { ConfirmDialog } from './ConfirmDialog';
import { OptionChip } from './OptionChip';

interface EditOptionDialogProps {
  option?: OptionItem;
  kind: OptionKind;
  repo: Repository;
  onSaved: (createdId?: string) => void;
  onCancel: () => void;
}

/** Crear, editar o eliminar una opción (categoría o lugar) con color. */
export function EditOptionDialog({
  option,
  kind,
  repo,
  onSaved,
  onCancel,
}: EditOptionDialogProps) {
  const [name, setName] = useState(option?.name ?? '');
  const [color, setColor] = useState(option?.color ?? kPalette[0].argb);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (!option) {
      const id = repo.addOption(kind, trimmed, color);
      onSaved(id);
    } else {
      repo.updateOption(option.id, trimmed, color).catch(() => {});
      onSaved();
    }
  };

  const handleDelete = () => {
    if (!option) return;
    repo.deleteOption(option).catch(() => {});
    setConfirmingDelete(false);
    onSaved();
  };

  const preview: OptionItem = {
    id: '',
    kind,
    name: name.trim() || 'Vista previa',
    color,
    createdAt: new Date(),
  };

  if (confirmingDelete) {
    return (
      <ConfirmDialog
        title="¿Eliminar opción?"
        message="Se quitará también de las tareas que la usen."
        onConfirm={handleDelete}
        onCancel={() => setConfirmingDelete(false)}
      />
    );
  }

  return (
    <div className="dialog-backdrop" onClick={onCancel}>
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSave}
      >
        <h3 className="dialog-title">
          {option ? 'Editar opción' : 'Nueva opción'}
        </h3>
        <div className="dialog-content">
          <input
            className="input"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={
              kind === 'category'
                ? 'Nombre de la categoría'
                : 'Nombre del lugar'
            }
          />
          <div style={{ marginTop: 16, fontSize: 13 }}>Color de fondo</div>
          <div className="palette-grid" role="radiogroup" aria-label="Color de fondo">
            {kPalette.map((entry) => (
              <button
                key={entry.argb}
                type="button"
                role="radio"
                aria-checked={color === entry.argb}
                aria-label={`Color ${entry.name}`}
                title={entry.name}
                className={`swatch${color === entry.argb ? ' selected' : ''}`}
                style={{
                  backgroundColor: `#${(entry.argb & 0xffffff)
                    .toString(16)
                    .padStart(6, '0')}`,
                }}
                onClick={() => setColor(entry.argb)}
              />
            ))}
          </div>
          <div style={{ marginTop: 16 }}>
            <OptionChip option={preview} />
          </div>
        </div>
        <div className="dialog-actions">
          {option && (
            <button
              type="button"
              className="btn btn-danger-text"
              style={{ marginRight: 'auto' }}
              onClick={() => setConfirmingDelete(true)}
            >
              Eliminar
            </button>
          )}
          <button type="button" className="btn btn-text" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Guardar
          </button>
        </div>
      </form>
    </div>
  );
}

interface OptionPickerDialogProps {
  repo: Repository;
  kind: OptionKind;
  options: OptionItem[];
  currentId: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}

/** Selector reactivo de categoría o lugar. Permite crear/editar al vuelo. */
export function OptionPickerDialog({
  repo,
  kind,
  options,
  currentId,
  onSelect,
  onClose,
}: OptionPickerDialogProps) {
  const [editing, setEditing] = useState<{ option?: OptionItem } | null>(null);
  const isCategory = kind === 'category';
  const filtered = options.filter((o) => o.kind === kind);

  if (editing) {
    return (
      <EditOptionDialog
        option={editing.option}
        kind={kind}
        repo={repo}
        onCancel={() => setEditing(null)}
        onSaved={(createdId) => {
          setEditing(null);
          if (createdId) onSelect(createdId);
        }}
      />
    );
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="dialog-title">{isCategory ? 'Categoría' : 'Lugar'}</h3>
        <div className="dialog-content">
          <div className="picker-list">
            <div className="picker-row" onClick={() => onSelect('')}>
              <div className="picker-row-main">
                {isCategory ? 'Sin categoría' : 'Sin lugar'}
              </div>
              {currentId === '' && <Check size={18} />}
            </div>
            {filtered.map((o) => (
              <div
                key={o.id}
                className="picker-row"
                onClick={() => onSelect(o.id)}
              >
                <div className="picker-row-main">
                  <OptionChip option={o} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  {currentId === o.id && <Check size={18} />}
                  <button
                    type="button"
                    className="icon-btn"
                    title="Editar"
                    aria-label={`Editar ${o.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditing({ option: o });
                    }}
                  >
                    <Pencil size={16} />
                  </button>
                </div>
              </div>
            ))}
            <div
              className="picker-row"
              onClick={() => setEditing({ option: undefined })}
            >
              <div className="picker-row-main">
                <Plus size={18} />
                <span>Nueva opción</span>
              </div>
            </div>
          </div>
        </div>
        <div className="dialog-actions">
          <button type="button" className="btn btn-text" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
