import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Folder,
  MapPin,
  Plus,
  Star,
  Sun,
  Tag,
  Trash2,
  X,
} from 'lucide-react';

import { ConfirmDialog } from '../components/ConfirmDialog';
import { OptionChip } from '../components/OptionChip';
import { OptionPickerDialog } from '../components/OptionDialogs';
import type { Repository } from '../data/repository';
import {
  findOption,
  type OptionItem,
  type OptionKind,
  type Project,
  type Task,
} from '../types/models';
import { dayKey, fmtDate } from '../utils/utils';
import { isInMyDay } from '../utils/taskMembership';

interface TaskDetailProps {
  task: Task;
  projects: Project[];
  options: OptionItem[];
  repo: Repository;
  embedded: boolean;
  onClose: () => void;
  onError?: () => void;
}

/**
 * Detalle de una tarea.
 * - embedded = true: panel lateral a la derecha de la lista.
 * - embedded = false: pantalla completa en ventanas pequeñas.
 */
export function TaskDetail({
  task,
  projects,
  options,
  repo,
  embedded,
  onClose,
  onError,
}: TaskDetailProps) {
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  const [newStep, setNewStep] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pickingProject, setPickingProject] = useState(false);
  const [pickingOption, setPickingOption] = useState<OptionKind | null>(null);

  const taskRef = useRef<Task>(task);
  const titleRef = useRef(title);
  const notesRef = useRef(notes);
  const dirtyRef = useRef(false);
  const deletedRef = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  titleRef.current = title;
  notesRef.current = notes;

  // Recoge cambios externos (p. ej. estrella marcada en la lista) sin pisar
  // el título o las notas que el usuario esté escribiendo.
  useEffect(() => {
    taskRef.current = {
      ...task,
      title: dirtyRef.current ? titleRef.current : task.title,
      notes: dirtyRef.current ? notesRef.current : task.notes,
    };
    if (!dirtyRef.current) {
      setTitle(task.title);
      setNotes(task.notes);
    }
  }, [task]);

  const commit = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (deletedRef.current || !dirtyRef.current) return;
    dirtyRef.current = false;
    const trimmed = titleRef.current.trim();
    const updated: Task = {
      ...taskRef.current,
      title: trimmed || taskRef.current.title,
      notes: notesRef.current,
    };
    taskRef.current = updated;
    repo.updateTask(updated).catch(() => onError?.());
  }, [repo, onError]);

  // Guarda lo pendiente al desmontar / cambiar de tarea.
  useEffect(() => {
    return () => {
      commit();
    };
  }, [commit]);

  const scheduleCommit = () => {
    dirtyRef.current = true;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(commit, 800);
  };

  const change = (updater: (prev: Task) => Task) => {
    const next = updater({
      ...taskRef.current,
      title: titleRef.current.trim() || taskRef.current.title,
      notes: notesRef.current,
    });
    taskRef.current = next;
    dirtyRef.current = true;
    commit();
  };

  const handleAddStep = () => {
    const trimmed = newStep.trim();
    if (!trimmed) return;
    setNewStep('');
    change((t) => ({
      ...t,
      steps: [...t.steps, { title: trimmed, done: false }],
    }));
  };

  const handleClose = () => {
    commit();
    onClose();
  };

  const handleDelete = () => {
    deletedRef.current = true;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    repo.deleteTask(task.id).catch(() => onError?.());
    setConfirmDelete(false);
    onClose();
  };

  const inMyDay = isInMyDay(task);
  const projectName =
    projects.find((p) => p.id === task.projectId)?.name ?? 'ninguno';
  const cat = findOption(options, task.categoryId);
  const place = findOption(options, task.placeId);

  const formContent = (
    <div className="detail-body">
      <div className="detail-body-inner">
        {/* Título + hecha */}
        <div className="detail-title-row">
          <button
            type="button"
            className={`circle-check${task.done ? ' checked' : ''}`}
            aria-label={task.done ? 'Marcar como pendiente' : 'Marcar como hecha'}
            onClick={() => change((t) => ({ ...t, done: !t.done }))}
          >
            {task.done && <Check size={13} strokeWidth={3} />}
          </button>
          <input
            className="detail-title-input"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              scheduleCommit();
            }}
            aria-label="Título de la tarea"
          />
        </div>

        <div className="detail-divider" />

        {/* Pasos */}
        {task.steps.map((step, i) => (
          <div className="step-row" key={`${i}-${step.title}`}>
            <button
              type="button"
              className={`circle-check${step.done ? ' checked' : ''}`}
              aria-label={step.done ? 'Desmarcar paso' : 'Completar paso'}
              onClick={() =>
                change((t) => ({
                  ...t,
                  steps: t.steps.map((s, idx) =>
                    idx === i ? { ...s, done: !s.done } : s,
                  ),
                }))
              }
            >
              {step.done && <Check size={13} strokeWidth={3} />}
            </button>
            <span className={`step-title${step.done ? ' done' : ''}`}>
              {step.title}
            </span>
            <button
              type="button"
              className="icon-btn"
              title="Quitar paso"
              aria-label="Quitar paso"
              onClick={() =>
                change((t) => ({
                  ...t,
                  steps: t.steps.filter((_, idx) => idx !== i),
                }))
              }
            >
              <X size={16} />
            </button>
          </div>
        ))}

        <div className="step-add-row">
          <Plus size={18} />
          <input
            value={newStep}
            placeholder="Añadir paso"
            onChange={(e) => setNewStep(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddStep();
              }
            }}
          />
        </div>

        <div className="detail-divider" />

        {/* Mi día */}
        <button
          type="button"
          className="detail-tile"
          onClick={() =>
            change((t) => ({
              ...t,
              myDay: inMyDay ? null : dayKey(new Date()),
            }))
          }
        >
          <Sun
            size={20}
            color={inMyDay ? 'var(--sun)' : 'var(--text-muted)'}
            fill={inMyDay ? 'var(--sun)' : 'none'}
          />
          <span className="detail-tile-content">Añadir a Mi día</span>
          <span className={`switch${inMyDay ? ' on' : ''}`} aria-hidden="true" />
        </button>

        {/* Importante */}
        <button
          type="button"
          className="detail-tile"
          onClick={() =>
            change((t) => ({ ...t, important: !t.important }))
          }
        >
          <Star
            size={20}
            color={task.important ? 'var(--star)' : 'var(--text-muted)'}
            fill={task.important ? 'var(--star)' : 'none'}
          />
          <span className="detail-tile-content">Marcar como importante</span>
          <span
            className={`switch${task.important ? ' on' : ''}`}
            aria-hidden="true"
          />
        </button>

        {/* Proyecto */}
        <button
          type="button"
          className="detail-tile"
          onClick={() => setPickingProject(true)}
        >
          <Folder size={20} color="var(--text-muted)" />
          <span className="detail-tile-content">Proyecto: {projectName}</span>
        </button>

        {/* Categoría */}
        <button
          type="button"
          className="detail-tile"
          onClick={() => setPickingOption('category')}
        >
          <Tag size={20} color="var(--text-muted)" />
          <span className="detail-tile-content">
            <span>Categoría:</span>
            {cat ? <OptionChip option={cat} /> : <span>ninguno</span>}
          </span>
        </button>

        {/* Lugar */}
        <button
          type="button"
          className="detail-tile"
          onClick={() => setPickingOption('place')}
        >
          <MapPin size={20} color="var(--text-muted)" />
          <span className="detail-tile-content">
            <span>Lugar:</span>
            {place ? <OptionChip option={place} /> : <span>ninguno</span>}
          </span>
        </button>

        <div className="detail-divider" />

        {/* Notas */}
        <textarea
          className="notes-input"
          placeholder="Añadir una nota"
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            scheduleCommit();
          }}
        />

        <div className="detail-created">
          Creada: {fmtDate(task.createdAt)}
        </div>
      </div>
    </div>
  );

  return (
    <aside className={embedded ? 'detail-panel' : 'detail-fullscreen'}>
      <div className="detail-header">
        <h2>Tarea</h2>
        <button
          type="button"
          className="icon-btn"
          title="Eliminar tarea"
          aria-label="Eliminar tarea"
          onClick={() => setConfirmDelete(true)}
        >
          <Trash2 size={18} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title={embedded ? 'Cerrar' : 'Guardar y volver'}
          aria-label={embedded ? 'Cerrar' : 'Guardar y volver'}
          onClick={handleClose}
        >
          {embedded ? <X size={18} /> : <Check size={18} />}
        </button>
      </div>
      {formContent}

      {confirmDelete && (
        <ConfirmDialog
          title="¿Eliminar tarea?"
          message="Esta acción no se puede deshacer."
          onConfirm={handleDelete}
          onCancel={() => setConfirmDelete(false)}
        />
      )}

      {pickingProject && (
        <div
          className="dialog-backdrop"
          onClick={() => setPickingProject(false)}
        >
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="dialog-title">Proyecto</h3>
            <div className="dialog-content">
              <div className="picker-list">
                <div
                  className="picker-row"
                  onClick={() => {
                    change((t) => ({ ...t, projectId: '' }));
                    setPickingProject(false);
                  }}
                >
                  <span className="picker-row-main">Ninguno</span>
                  {task.projectId === '' && <Check size={18} />}
                </div>
                {projects.map((p) => (
                  <div
                    key={p.id}
                    className="picker-row"
                    onClick={() => {
                      change((t) => ({ ...t, projectId: p.id }));
                      setPickingProject(false);
                    }}
                  >
                    <span className="picker-row-main">{p.name}</span>
                    {task.projectId === p.id && <Check size={18} />}
                  </div>
                ))}
              </div>
            </div>
            <div className="dialog-actions">
              <button
                type="button"
                className="btn btn-text"
                onClick={() => setPickingProject(false)}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {pickingOption && (
        <OptionPickerDialog
          repo={repo}
          kind={pickingOption}
          options={options}
          currentId={
            pickingOption === 'category' ? task.categoryId : task.placeId
          }
          onClose={() => setPickingOption(null)}
          onSelect={(id) => {
            const kind = pickingOption;
            setPickingOption(null);
            change((t) =>
              kind === 'category'
                ? { ...t, categoryId: id }
                : { ...t, placeId: id },
            );
          }}
        />
      )}
    </aside>
  );
}
