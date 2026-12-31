import type { DragEvent } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Folder,
  ListTodo,
  LogOut,
  MoreVertical,
  Plus,
  Star,
  Sun,
  UserCircle,
} from 'lucide-react';

import type { Project, Task } from '../types/models';

export interface SectionCounts {
  myday: number;
  important: number;
  tasks: number;
  done: number;
  projects: Map<string, number>;
}

interface SidebarProps {
  sel: string;
  inProject: boolean;
  projects: Project[];
  projectsOpen: boolean;
  counts: SectionCounts;
  sidebarDropKey: string | null;
  userEmail: string | null;
  onSelectSection: (key: string) => void;
  onToggleProjects: () => void;
  onNewProject: () => void;
  onOpenProjectMenu: (project: Project, rect: DOMRect) => void;
  onDropOnMyDay: (task: Task) => void;
  onDropOnImportant: (task: Task) => void;
  onDropOnProject: (task: Task, projectId: string) => void;
  onDragKeyChange: (key: string | null) => void;
  getDraggedTask: (e: DragEvent) => Task | null;
  onCheckNotion?: () => void;
  onSignOut: () => void;
}

export function Sidebar({
  sel,
  inProject,
  projects,
  projectsOpen,
  counts,
  sidebarDropKey,
  userEmail,
  onSelectSection,
  onToggleProjects,
  onNewProject,
  onOpenProjectMenu,
  onDropOnMyDay,
  onDropOnImportant,
  onDropOnProject,
  onDragKeyChange,
  getDraggedTask,
  onCheckNotion,
  onSignOut,
}: SidebarProps) {
  const dropProps = (key: string, onDropTask: (t: Task) => void) => ({
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (sidebarDropKey !== key) onDragKeyChange(key);
    },
    onDragLeave: () => {
      if (sidebarDropKey === key) onDragKeyChange(null);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      onDragKeyChange(null);
      const t = getDraggedTask(e);
      if (t) onDropTask(t);
    },
  });

  return (
    <aside className="sidebar">
      <div className="sidebar-scroll">
        <button
          type="button"
          className={`nav-item${sel === 'myday' ? ' active' : ''}${
            sidebarDropKey === 'myday' ? ' drop-hover' : ''
          }`}
          onClick={() => onSelectSection('myday')}
          {...dropProps('myday', onDropOnMyDay)}
        >
          <Sun size={20} />
          <span className="nav-item-label">Mi día</span>
          {counts.myday > 0 && <span className="nav-count">{counts.myday}</span>}
        </button>

        <button
          type="button"
          className={`nav-item${sel === 'important' ? ' active' : ''}${
            sidebarDropKey === 'important' ? ' drop-hover' : ''
          }`}
          onClick={() => onSelectSection('important')}
          {...dropProps('important', onDropOnImportant)}
        >
          <Star size={20} />
          <span className="nav-item-label">Importante</span>
          {counts.important > 0 && (
            <span className="nav-count">{counts.important}</span>
          )}
        </button>

        <button
          type="button"
          className={`nav-item${sel === 'tasks' ? ' active' : ''}`}
          onClick={() => onSelectSection('tasks')}
        >
          <ListTodo size={20} />
          <span className="nav-item-label">Tareas</span>
          {counts.tasks > 0 && <span className="nav-count">{counts.tasks}</span>}
        </button>

        <button
          type="button"
          className={`nav-item${sel === 'done' ? ' active' : ''}`}
          onClick={() => onSelectSection('done')}
        >
          <CheckCircle2 size={20} />
          <span className="nav-item-label">Completadas</span>
          {counts.done > 0 && <span className="nav-count">{counts.done}</span>}
        </button>

        <button
          type="button"
          className={`nav-item${inProject ? ' active' : ''}`}
          onClick={onToggleProjects}
        >
          <Folder size={20} />
          <span className="nav-item-label">Proyectos</span>
          {projectsOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>

        {projectsOpen && (
          <>
            {projects.map((p) => {
              const pKey = `project:${p.id}`;
              const count = counts.projects.get(p.id) ?? 0;
              return (
                <div
                  key={p.id}
                  className={`project-row${sel === pKey ? ' active' : ''}${
                    sidebarDropKey === pKey ? ' drop-hover' : ''
                  }`}
                  onClick={() => onSelectSection(pKey)}
                  {...dropProps(pKey, (t) => onDropOnProject(t, p.id))}
                >
                  <span className="project-row-name">{p.name}</span>
                  {count > 0 && <span className="nav-count">{count}</span>}
                  <button
                    type="button"
                    className="icon-btn"
                    title="Opciones del proyecto"
                    aria-label={`Opciones de ${p.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenProjectMenu(
                        p,
                        e.currentTarget.getBoundingClientRect(),
                      );
                    }}
                  >
                    <MoreVertical size={16} />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="nav-item project-add"
              onClick={onNewProject}
            >
              <Plus size={18} />
              <span className="nav-item-label">Nuevo proyecto</span>
            </button>
          </>
        )}
      </div>

      {onCheckNotion && (
        <button type="button" className="nav-item" onClick={onCheckNotion}>
          <CheckCircle2 size={20} />
          <span className="nav-item-label">Comprobar Notion</span>
        </button>
      )}
      <div className="sidebar-footer">
        <UserCircle size={20} color="var(--text-muted)" />
        <span className="sidebar-email">{userEmail ?? 'Usuario'}</span>
        <button
          type="button"
          className="icon-btn"
          title="Cerrar sesión"
          aria-label="Cerrar sesión"
          onClick={onSignOut}
        >
          <LogOut size={18} />
        </button>
      </div>
    </aside>
  );
}
