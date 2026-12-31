import type { DragEvent } from 'react';
import { Check, GripVertical, Plus, Star, Sun } from 'lucide-react';

import type { OptionItem, OptionKind, Project, Task } from '../types/models';
import { isInMyDay } from '../utils/taskMembership';
import { OptionChip } from './OptionChip';

interface TaskRowProps {
  task: Task;
  sel: string;
  compact: boolean;
  isOpen: boolean;
  isDragging: boolean;
  dropClass: string;
  category: OptionItem | null;
  place: OptionItem | null;
  project: Project | null;
  onOpen: (id: string) => void;
  onToggleDone: (task: Task) => void;
  onToggleMyDay: (task: Task, inMyDay: boolean) => void;
  onToggleImportant: (task: Task) => void;
  onPickOption: (task: Task, kind: OptionKind) => void;
  onDragStart: (e: DragEvent, task: Task) => void;
  onDragEnd: () => void;
  onDragOver: (e: DragEvent, task: Task) => void;
  onDragLeave: (task: Task) => void;
  onDrop: (e: DragEvent, task: Task) => void;
}

export function TaskRow({
  task,
  sel,
  compact,
  isOpen,
  isDragging,
  dropClass,
  category,
  place,
  project,
  onOpen,
  onToggleDone,
  onToggleMyDay,
  onToggleImportant,
  onPickOption,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
}: TaskRowProps) {
  const inMyDay = isInMyDay(task);

  const metaParts: string[] = [];
  if (project && sel !== `project:${task.projectId}`) {
    metaParts.push(project.name);
  }
  if (task.steps.length > 0) {
    const doneSteps = task.steps.filter((s) => s.done).length;
    metaParts.push(`${doneSteps} de ${task.steps.length}`);
  }
  if (compact && inMyDay && sel !== 'myday') metaParts.push('Mi día');
  if (task.notes) metaParts.push('Nota');

  return (
    <div
      draggable
      className={`task-row${isOpen ? ' selected' : ''}${
        isDragging ? ' dragging' : ''
      }${dropClass}`}
      onDragStart={(e) => onDragStart(e, task)}
      onDragEnd={onDragEnd}
      onDragOver={(e) => onDragOver(e, task)}
      onDragLeave={() => onDragLeave(task)}
      onDrop={(e) => onDrop(e, task)}
    >
      {!compact && (
        <div className="drag-handle" aria-hidden="true">
          <GripVertical size={15} />
        </div>
      )}

      <div className="check-col">
        <button
          type="button"
          className={`circle-check${task.done ? ' checked' : ''}`}
          aria-label={
            task.done ? 'Marcar como pendiente' : 'Marcar como completada'
          }
          onClick={() => onToggleDone(task)}
        >
          {task.done && <Check size={13} strokeWidth={3} />}
        </button>
      </div>

      <div className="task-main-col" onClick={() => onOpen(task.id)}>
        <div className={`task-title${task.done ? ' done' : ''}`}>
          {task.title}
        </div>
        {metaParts.length > 0 && (
          <div className="task-meta">{metaParts.join('  ·  ')}</div>
        )}
        {compact && (category || place) && (
          <div className="chips-below">
            {category && (
              <button
                type="button"
                className="option-chip-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onPickOption(task, 'category');
                }}
              >
                <OptionChip option={category} />
              </button>
            )}
            {place && (
              <button
                type="button"
                className="option-chip-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onPickOption(task, 'place');
                }}
              >
                <OptionChip option={place} />
              </button>
            )}
          </div>
        )}
      </div>

      {!compact && (
        <>
          <div
            className="option-col"
            onClick={() => onPickOption(task, 'category')}
          >
            {category ? (
              <OptionChip option={category} />
            ) : (
              <Plus size={16} className="cell-plus" />
            )}
          </div>
          <div
            className="option-col"
            onClick={() => onPickOption(task, 'place')}
          >
            {place ? (
              <OptionChip option={place} />
            ) : (
              <Plus size={16} className="cell-plus" />
            )}
          </div>
        </>
      )}

      <div className="actions-col">
        <button
          type="button"
          className="icon-btn"
          title={inMyDay ? 'Quitar de Mi día' : 'Añadir a Mi día'}
          aria-label={inMyDay ? 'Quitar de Mi día' : 'Añadir a Mi día'}
          aria-pressed={inMyDay}
          onClick={() => onToggleMyDay(task, inMyDay)}
        >
          <Sun
            size={18}
            color={inMyDay ? 'var(--sun)' : 'currentColor'}
            fill={inMyDay ? 'var(--sun)' : 'none'}
          />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="Importante"
          aria-label="Importante"
          aria-pressed={task.important}
          onClick={() => onToggleImportant(task)}
        >
          <Star
            size={18}
            color={task.important ? 'var(--star)' : 'currentColor'}
            fill={task.important ? 'var(--star)' : 'none'}
          />
        </button>
      </div>
    </div>
  );
}
