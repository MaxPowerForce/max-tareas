import type { OptionItem, Project } from '../types/models';
import { OptionChip } from './OptionChip';

export interface FilterMenuState {
  kind: 'category' | 'place' | 'project';
  rect: DOMRect;
}

export interface ProjectMenuState {
  project: Project;
  rect: DOMRect;
}

interface FilterMenuPopoverProps {
  menu: FilterMenuState;
  cats: OptionItem[];
  places: OptionItem[];
  projects: Project[];
  onSelect: (kind: FilterMenuState['kind'], value: string) => void;
}

export function FilterMenuPopover({
  menu,
  cats,
  places,
  projects,
  onSelect,
}: FilterMenuPopoverProps) {
  const isCat = menu.kind === 'category';
  const isPlc = menu.kind === 'place';

  return (
    <div
      className="menu-popover"
      style={{
        top: Math.min(menu.rect.bottom + 4, window.innerHeight - 260),
        left: Math.min(menu.rect.left, window.innerWidth - 220),
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="menu-item"
        onClick={() => onSelect(menu.kind, '*')}
      >
        {isCat ? 'Todas' : 'Todos'}
      </button>
      <button
        type="button"
        className="menu-item"
        onClick={() => onSelect(menu.kind, '-')}
      >
        {isCat ? 'Sin categoría' : isPlc ? 'Sin lugar' : 'Sin proyecto'}
      </button>
      <div className="menu-divider" />
      {isCat &&
        cats.map((o) => (
          <button
            key={o.id}
            type="button"
            className="menu-item"
            onClick={() => onSelect(menu.kind, o.id)}
          >
            <OptionChip option={o} />
          </button>
        ))}
      {isPlc &&
        places.map((o) => (
          <button
            key={o.id}
            type="button"
            className="menu-item"
            onClick={() => onSelect(menu.kind, o.id)}
          >
            <OptionChip option={o} />
          </button>
        ))}
      {menu.kind === 'project' &&
        projects.map((p) => (
          <button
            key={p.id}
            type="button"
            className="menu-item"
            onClick={() => onSelect(menu.kind, p.id)}
          >
            {p.name}
          </button>
        ))}
    </div>
  );
}

interface ProjectMenuPopoverProps {
  menu: ProjectMenuState;
  onRename: (project: Project) => void;
  onDelete: (project: Project) => void;
}

export function ProjectMenuPopover({
  menu,
  onRename,
  onDelete,
}: ProjectMenuPopoverProps) {
  return (
    <div
      className="menu-popover"
      style={{
        top: Math.min(menu.rect.bottom + 4, window.innerHeight - 120),
        left: Math.min(menu.rect.left, window.innerWidth - 200),
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="menu-item"
        onClick={() => onRename(menu.project)}
      >
        Renombrar
      </button>
      <button
        type="button"
        className="menu-item"
        style={{ color: 'var(--error)' }}
        onClick={() => onDelete(menu.project)}
      >
        Eliminar proyecto
      </button>
    </div>
  );
}
