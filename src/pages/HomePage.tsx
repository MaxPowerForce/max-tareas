import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FilterX,
  Folder,
  GripVertical,
  ListTodo,
  LogOut,
  Menu,
  MoreVertical,
  Plus,
  Search,
  Star,
  Sun,
  UserCircle,
  X,
} from 'lucide-react';

import { ConfirmDialog } from '../components/ConfirmDialog';
import { OptionChip } from '../components/OptionChip';
import { OptionPickerDialog } from '../components/OptionDialogs';
import { TextPromptDialog } from '../components/TextPromptDialog';
import { Repository } from '../data/repository';
import {
  findOption,
  taskSortKey,
  type OptionItem,
  type OptionKind,
  type Project,
  type Task,
} from '../types/models';
import { dayKey, norm } from '../utils/utils';
import { isInMyDay } from '../utils/taskMembership';
import { readSection, saveSection } from '../utils/sectionStorage';
import { TaskDetail } from './TaskDetail';

interface HomePageProps {
  user: { uid: string; email: string | null };
  onSignOut: () => void;
  onCheckNotion?: () => void;
}

interface FilterMenuState {
  kind: 'category' | 'place' | 'project';
  rect: DOMRect;
}

interface ProjectMenuState {
  project: Project;
  rect: DOMRect;
}

const SIDEBAR_WIDTH = 260;
const PANEL_WIDTH = 400;

function useWindowWidth(): number {
  const [width, setWidth] = useState(() =>
    typeof window === 'undefined' ? 1200 : window.innerWidth,
  );
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return width;
}

function filterFor(key: string, all: Task[]): Task[] {
  switch (key) {
    case 'myday':
      return all.filter((t) => !t.done && isInMyDay(t));
    case 'important':
      return all.filter((t) => !t.done && t.important);
    case 'tasks':
      return all.filter((t) => !t.done);
    case 'done':
      return all.filter((t) => t.done);
    default: {
      const id = key.slice(8); // quita "project:"
      return all.filter((t) => !t.done && t.projectId === id);
    }
  }
}

export function HomePage({ user, onSignOut, onCheckNotion }: HomePageProps) {
  const repo = useMemo(() => new Repository(user.uid), [user.uid]);
  const windowWidth = useWindowWidth();

  const [tasks, setTasks] = useState<Task[]>([]);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [tasksError, setTasksError] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [options, setOptions] = useState<OptionItem[]>([]);

  const [sel, setSel] = useState(() => readSection(user.uid));
  const [projectsOpen, setProjectsOpen] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  // Filtros: '*' = todos, '-' = sin valor, otro = id concreto.
  const [fCategory, setFCategory] = useState('*');
  const [fPlace, setFPlace] = useState('*');
  const [fProject, setFProject] = useState('*');
  const [query, setQuery] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const newTaskInputRef = useRef<HTMLInputElement>(null);

  // Menús y diálogos
  const [filterMenu, setFilterMenu] = useState<FilterMenuState | null>(null);
  const [projectMenu, setProjectMenu] = useState<ProjectMenuState | null>(null);
  const [pickingCell, setPickingCell] = useState<{
    task: Task;
    kind: OptionKind;
  } | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [renamingProject, setRenamingProject] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);
  const [snackbar, setSnackbar] = useState<string | null>(null);

  useEffect(() => {
    const showSaveError = (event: Event) => setSnackbar((event as CustomEvent<string>).detail);
    window.addEventListener('cloud-save-error', showSaveError);
    return () => window.removeEventListener('cloud-save-error', showSaveError);
  }, []);

  // Drag & drop
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    after: boolean;
  } | null>(null);
  const [sidebarDropKey, setSidebarDropKey] = useState<string | null>(null);

  // Recuerda la sección en este dispositivo para cada cuenta.
  useEffect(() => {
    saveSection(user.uid, sel);
  }, [user.uid, sel]);

  // Suscripciones a los datos de Cloudflare
  useEffect(() => {
    const unsubTasks = repo.watchTasks(
      (data) => {
        setTasks(data);
        setTasksLoaded(true);
        setTasksError(null);
      },
      (err) => {
        setTasksError(err.message);
        setTasksLoaded(true);
      },
    );
    const unsubProjects = repo.watchProjects(setProjects);
    const unsubOptions = repo.watchOptions(setOptions);
    return () => {
      unsubTasks();
      unsubProjects();
      unsubOptions();
    };
  }, [repo]);

  // Acceso rápido PWA "?nueva=1"
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('nueva')) {
      setQuickAddOpen(true);
    }
  }, []);

  // Autolimpieza de snackbar
  useEffect(() => {
    if (!snackbar) return;
    const t = setTimeout(() => setSnackbar(null), 2600);
    return () => clearTimeout(t);
  }, [snackbar]);

  // Cerrar menús flotantes al hacer click fuera
  useEffect(() => {
    if (!filterMenu && !projectMenu) return;
    const close = () => {
      setFilterMenu(null);
      setProjectMenu(null);
    };
    window.addEventListener('click', close);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('resize', close);
    };
  }, [filterMenu, projectMenu]);

  const wide = windowWidth >= 800;
  const inline = windowWidth >= 1000;
  const openTask = openId ? tasks.find((t) => t.id === openId) ?? null : null;
  const showPanel = inline && openTask !== null;
  const listWidth =
    windowWidth -
    (wide ? SIDEBAR_WIDTH + 1 : 0) -
    (showPanel ? PANEL_WIDTH + 1 : 0);
  const compact = listWidth < 640;

  const inProject = sel.startsWith('project:');
  const cats = options.filter((o) => o.kind === 'category');
  const places = options.filter((o) => o.kind === 'place');

  const valid = (f: string, exists: boolean) =>
    f === '*' || f === '-' || exists ? f : '*';
  const fCat = valid(fCategory, findOption(cats, fCategory) !== null);
  const fPlc = valid(fPlace, findOption(places, fPlace) !== null);
  const fPrj = inProject
    ? '*'
    : valid(fProject, projects.some((p) => p.id === fProject));

  const matchFilter = (f: string, v: string) =>
    f === '*' || (f === '-' ? v === '' : v === f);

  const q = norm(query.trim());
  const visible = useMemo(() => {
    return filterFor(sel, tasks).filter(
      (t) =>
        matchFilter(fCat, t.categoryId) &&
        matchFilter(fPlc, t.placeId) &&
        matchFilter(fPrj, t.projectId) &&
        (q === '' || norm(t.title).includes(q) || norm(t.notes).includes(q)),
    );
  }, [sel, tasks, fCat, fPlc, fPrj, q]);

  const hasFilters = fCat !== '*' || fPlc !== '*' || fPrj !== '*';
  const filtering = hasFilters || q !== '';

  const pageTitle = (() => {
    switch (sel) {
      case 'myday':
        return 'Mi día';
      case 'important':
        return 'Importante';
      case 'tasks':
        return 'Tareas';
      case 'done':
        return 'Completadas';
      default: {
        const id = sel.slice(8);
        return projects.find((p) => p.id === id)?.name ?? 'Proyecto';
      }
    }
  })();

  // -------------------------------------------------------------- acciones

  const selectSection = (key: string) => {
    setSel(key);
    setOpenId(null);
    setDrawerOpen(false);
  };

  const handleAddTask = (e: FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title) return;
    const now = new Date();
    repo.addTask({
      id: '',
      title,
      projectId: inProject ? sel.slice(8) : '',
      categoryId: '',
      placeId: '',
      done: false,
      important: sel === 'important',
      dueDate: null,
      myDay: sel === 'myday' ? dayKey(now) : null,
      notes: '',
      steps: [],
      createdAt: now,
      order: -now.getTime(),
    });
    setNewTaskTitle('');
    newTaskInputRef.current?.focus();
  };

  const handleQuickAdd = (title: string) => {
    const now = new Date();
    repo.addTask({
      id: '',
      title,
      projectId: '',
      categoryId: '',
      placeId: '',
      done: false,
      important: false,
      dueDate: null,
      myDay: null,
      notes: '',
      steps: [],
      createdAt: now,
      order: -now.getTime(),
    });
    setQuickAddOpen(false);
    setSnackbar('Tarea añadida');
  };

  const handleCreateProject = (name: string) => {
    const id = repo.addProject(name);
    setNewProjectOpen(false);
    setSel(`project:${id}`);
    setOpenId(null);
    setProjectsOpen(true);
    setDrawerOpen(false);
  };

  const handleReorder = (dragged: Task, target: Task) => {
    if (dragged.id === target.id) return;
    const from = visible.findIndex((t) => t.id === dragged.id);
    const to = visible.findIndex((t) => t.id === target.id);
    if (to < 0) return;
    const rest = visible.filter((t) => t.id !== dragged.id);
    const ti = rest.findIndex((t) => t.id === target.id);
    if (ti < 0) return;
    const after = from >= 0 && from < to;
    let newOrder: number;
    if (after) {
      const a = taskSortKey(rest[ti]);
      const b = ti + 1 < rest.length ? taskSortKey(rest[ti + 1]) : a + 1024;
      newOrder = (a + b) / 2;
    } else {
      const b = taskSortKey(rest[ti]);
      const a = ti > 0 ? taskSortKey(rest[ti - 1]) : b - 1024;
      newOrder = (a + b) / 2;
    }
    repo.patchTask(dragged.id, { order: newOrder }).catch(() => {});
  };

  const onTaskDragStart = (e: DragEvent, t: Task) => {
    setDraggedId(t.id);
    e.dataTransfer.setData('text/plain', t.id);
    e.dataTransfer.effectAllowed = 'move';
    if (!projectsOpen) setProjectsOpen(true);
  };

  const onTaskDragEnd = () => {
    setDraggedId(null);
    setDropTarget(null);
    setSidebarDropKey(null);
  };

  const getDraggedTask = (e: DragEvent): Task | null => {
    const id = draggedId || e.dataTransfer.getData('text/plain');
    return tasks.find((t) => t.id === id) ?? null;
  };

  const sidebarDropProps = (
    key: string,
    onDropTask: (t: Task) => void,
  ) => ({
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (sidebarDropKey !== key) setSidebarDropKey(key);
    },
    onDragLeave: () => {
      if (sidebarDropKey === key) setSidebarDropKey(null);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setSidebarDropKey(null);
      const t = getDraggedTask(e);
      if (t) onDropTask(t);
    },
  });

  // -------------------------------------------------------------- Sidebar

  const sidebarContent = (
    <aside className="sidebar">
      <div className="sidebar-scroll">
        <button
          type="button"
          className={`nav-item${sel === 'myday' ? ' active' : ''}${
            sidebarDropKey === 'myday' ? ' drop-hover' : ''
          }`}
          onClick={() => selectSection('myday')}
          {...sidebarDropProps('myday', (t) =>
            repo
              .patchTask(t.id, { myDay: dayKey(new Date()) })
              .catch(() => {}),
          )}
        >
          <Sun size={20} />
          <span className="nav-item-label">Mi día</span>
          {filterFor('myday', tasks).length > 0 && (
            <span className="nav-count">{filterFor('myday', tasks).length}</span>
          )}
        </button>

        <button
          type="button"
          className={`nav-item${sel === 'important' ? ' active' : ''}${
            sidebarDropKey === 'important' ? ' drop-hover' : ''
          }`}
          onClick={() => selectSection('important')}
          {...sidebarDropProps('important', (t) =>
            repo.patchTask(t.id, { important: true }).catch(() => {}),
          )}
        >
          <Star size={20} />
          <span className="nav-item-label">Importante</span>
          {filterFor('important', tasks).length > 0 && (
            <span className="nav-count">
              {filterFor('important', tasks).length}
            </span>
          )}
        </button>

        <button
          type="button"
          className={`nav-item${sel === 'tasks' ? ' active' : ''}`}
          onClick={() => selectSection('tasks')}
        >
          <ListTodo size={20} />
          <span className="nav-item-label">Tareas</span>
          {filterFor('tasks', tasks).length > 0 && (
            <span className="nav-count">{filterFor('tasks', tasks).length}</span>
          )}
        </button>

        <button
          type="button"
          className={`nav-item${sel === 'done' ? ' active' : ''}`}
          onClick={() => selectSection('done')}
        >
          <CheckCircle2 size={20} />
          <span className="nav-item-label">Completadas</span>
          {filterFor('done', tasks).length > 0 && (
            <span className="nav-count">{filterFor('done', tasks).length}</span>
          )}
        </button>

        <button
          type="button"
          className={`nav-item${inProject ? ' active' : ''}`}
          onClick={() => setProjectsOpen((v) => !v)}
        >
          <Folder size={20} />
          <span className="nav-item-label">Proyectos</span>
          {projectsOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>

        {projectsOpen && (
          <>
            {projects.map((p) => {
              const pKey = `project:${p.id}`;
              const count = tasks.filter(
                (t) => !t.done && t.projectId === p.id,
              ).length;
              return (
                <div
                  key={p.id}
                  className={`project-row${sel === pKey ? ' active' : ''}${
                    sidebarDropKey === pKey ? ' drop-hover' : ''
                  }`}
                  onClick={() => selectSection(pKey)}
                  {...sidebarDropProps(pKey, (t) =>
                    repo.patchTask(t.id, { projectId: p.id }).catch(() => {}),
                  )}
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
                      setFilterMenu(null);
                      setProjectMenu({
                        project: p,
                        rect: e.currentTarget.getBoundingClientRect(),
                      });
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
              onClick={() => setNewProjectOpen(true)}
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
        <span className="sidebar-email">{user.email ?? 'Usuario'}</span>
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

  // -------------------------------------------------------------- Filters

  const labelOf = (f: string, allLabel: string, noneLabel: string, name?: string) =>
    f === '*' ? allLabel : f === '-' ? noneLabel : name ?? allLabel;

  const renderFilterButton = (
    kind: 'category' | 'place' | 'project',
    title: string,
    current: string,
    active: boolean,
  ) => {
    const label = compact ? (active ? current : title) : `${title}: ${current}`;
    return (
      <div className="filter-wrap">
        <button
          type="button"
          className={`filter-btn${active ? ' active' : ''}`}
          title={`Filtrar por ${title.toLowerCase()}`}
          onClick={(e) => {
            e.stopPropagation();
            setProjectMenu(null);
            setFilterMenu({
              kind,
              rect: e.currentTarget.getBoundingClientRect(),
            });
          }}
        >
          <span>{label}</span>
          <ChevronDown size={16} />
        </button>
      </div>
    );
  };

  // -------------------------------------------------------------- Render

  let body: ReactNode;
  if (!tasksLoaded) {
    body = (
      <div className="center-screen">
        <div className="spinner" aria-label="Cargando tareas" />
      </div>
    );
  } else if (tasksError) {
    body = (
      <div className="empty-state">
        <p>Error: {tasksError}</p>
      </div>
    );
  } else if (visible.length === 0) {
    body = (
      <div className="empty-state">
        <CheckCircle2 size={52} color="var(--text-disabled)" strokeWidth={1.5} />
        <p style={{ margin: 0 }}>
          {filtering
            ? 'Ninguna tarea coincide con la búsqueda o los filtros.'
            : sel === 'done'
              ? 'Aún no hay tareas completadas.'
              : 'No hay tareas aquí. Escribe arriba para añadir una.'}
        </p>
      </div>
    );
  } else {
    body = (
      <div className="task-list">
        {visible.map((t) => {
          const inMyDay = isInMyDay(t);
          const cat = findOption(options, t.categoryId);
          const place = findOption(options, t.placeId);
          const isOpen = inline && openId === t.id;

          const metaParts: string[] = [];
          if (t.projectId && sel !== `project:${t.projectId}`) {
            const p = projects.find((x) => x.id === t.projectId);
            if (p) metaParts.push(p.name);
          }
          if (t.steps.length > 0) {
            const doneSteps = t.steps.filter((s) => s.done).length;
            metaParts.push(`${doneSteps} de ${t.steps.length}`);
          }
          if (compact && inMyDay && sel !== 'myday') metaParts.push('Mi día');
          if (t.notes) metaParts.push('Nota');

          const isDropHere = dropTarget?.id === t.id;
          const dropClass = isDropHere
            ? dropTarget.after
              ? ' drop-after'
              : ' drop-before'
            : '';

          return (
            <div
              key={t.id}
              draggable
              className={`task-row${isOpen ? ' selected' : ''}${
                draggedId === t.id ? ' dragging' : ''
              }${dropClass}`}
              onDragStart={(e) => onTaskDragStart(e, t)}
              onDragEnd={onTaskDragEnd}
              onDragOver={(e) => {
                if (draggedId === t.id) return;
                e.preventDefault();
                const from = visible.findIndex((x) => x.id === draggedId);
                const to = visible.findIndex((x) => x.id === t.id);
                const after = from >= 0 && from < to;
                if (dropTarget?.id !== t.id || dropTarget.after !== after) {
                  setDropTarget({ id: t.id, after });
                }
              }}
              onDragLeave={() => {
                if (dropTarget?.id === t.id) setDropTarget(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDropTarget(null);
                const dragged = getDraggedTask(e);
                if (dragged) handleReorder(dragged, t);
              }}
            >
              {!compact && (
                <div className="drag-handle" aria-hidden="true">
                  <GripVertical size={15} />
                </div>
              )}

              <div className="check-col">
                <button
                  type="button"
                  className={`circle-check${t.done ? ' checked' : ''}`}
                  aria-label={
                    t.done ? 'Marcar como pendiente' : 'Marcar como completada'
                  }
                  onClick={() =>
                    repo.patchTask(t.id, { done: !t.done }).catch(() => {})
                  }
                >
                  {t.done && <Check size={13} strokeWidth={3} />}
                </button>
              </div>

              <div
                className="task-main-col"
                onClick={() => setOpenId(t.id)}
              >
                <div className={`task-title${t.done ? ' done' : ''}`}>
                  {t.title}
                </div>
                {metaParts.length > 0 && (
                  <div className="task-meta">{metaParts.join('  ·  ')}</div>
                )}
                {compact && (cat || place) && (
                  <div className="chips-below">
                    {cat && (
                      <button
                        type="button"
                        className="option-chip-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPickingCell({ task: t, kind: 'category' });
                        }}
                      >
                        <OptionChip option={cat} />
                      </button>
                    )}
                    {place && (
                      <button
                        type="button"
                        className="option-chip-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPickingCell({ task: t, kind: 'place' });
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
                    onClick={() =>
                      setPickingCell({ task: t, kind: 'category' })
                    }
                  >
                    {cat ? (
                      <OptionChip option={cat} />
                    ) : (
                      <Plus size={16} className="cell-plus" />
                    )}
                  </div>
                  <div
                    className="option-col"
                    onClick={() => setPickingCell({ task: t, kind: 'place' })}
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
                  onClick={() =>
                    repo
                      .patchTask(t.id, {
                        myDay: inMyDay ? null : dayKey(new Date()),
                      })
                      .catch(() => {})
                  }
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
                  aria-pressed={t.important}
                  onClick={() =>
                    repo
                      .patchTask(t.id, { important: !t.important })
                      .catch(() => {})
                  }
                >
                  <Star
                    size={18}
                    color={t.important ? 'var(--star)' : 'currentColor'}
                    fill={t.important ? 'var(--star)' : 'none'}
                  />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        {!wide && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Abrir menú"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={22} />
          </button>
        )}
        <h1>{pageTitle}</h1>
      </header>

      <div className="app-body">
        {wide && sidebarContent}

        <main className="main-content">
          {/* Barra superior: Buscar y Añadir tarea */}
          <div className="topbar">
            <div className="search-box">
              <Search size={18} className="search-icon" />
              <input
                value={query}
                placeholder={compact ? 'Buscar' : 'Buscar una tarea'}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 28, height: 28 }}
                  title="Borrar búsqueda"
                  aria-label="Borrar búsqueda"
                  onClick={() => setQuery('')}
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {sel !== 'done' && (
              <form className="search-box" onSubmit={handleAddTask}>
                <Plus size={18} className="search-icon" />
                <input
                  ref={newTaskInputRef}
                  value={newTaskTitle}
                  placeholder={compact ? 'Añadir tarea' : 'Añadir una tarea'}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                />
              </form>
            )}
          </div>

          {/* Barra de filtros */}
          <div className={`filter-bar${compact ? ' compact' : ''}`}>
            {renderFilterButton(
              'category',
              'Categoría',
              labelOf(
                fCat,
                'Todas',
                'Sin categoría',
                findOption(cats, fCat)?.name,
              ),
              fCat !== '*',
            )}
            {renderFilterButton(
              'place',
              'Lugar',
              labelOf(
                fPlc,
                'Todos',
                'Sin lugar',
                findOption(places, fPlc)?.name,
              ),
              fPlc !== '*',
            )}
            {!inProject &&
              renderFilterButton(
                'project',
                'Proyecto',
                labelOf(
                  fPrj,
                  'Todos',
                  'Sin proyecto',
                  projects.find((p) => p.id === fPrj)?.name,
                ),
                fPrj !== '*',
              )}
            {hasFilters &&
              (compact ? (
                <button
                  type="button"
                  className="icon-btn"
                  title="Quitar filtros"
                  aria-label="Quitar filtros"
                  onClick={() => {
                    setFCategory('*');
                    setFPlace('*');
                    setFProject('*');
                  }}
                >
                  <FilterX size={18} />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-text"
                  style={{ padding: '4px 10px' }}
                  onClick={() => {
                    setFCategory('*');
                    setFPlace('*');
                    setFProject('*');
                  }}
                >
                  <FilterX size={16} />
                  <span>Quitar filtros</span>
                </button>
              ))}
          </div>

          {/* Cabecera de tabla */}
          <div className="table-header">
            {!compact && <div style={{ width: 20, flexShrink: 0 }} />}
            <div style={{ width: 44, flexShrink: 0 }} />
            <div style={{ flex: 1, paddingLeft: 6 }}>Tarea</div>
            {!compact && (
              <>
                <div style={{ width: 160, paddingLeft: 4 }}>Categoría</div>
                <div style={{ width: 160, paddingLeft: 4 }}>Lugar</div>
              </>
            )}
            <div style={{ width: 76, flexShrink: 0 }} />
          </div>

          {body}
        </main>

        {showPanel && openTask && (
          <TaskDetail
            key={openTask.id}
            task={openTask}
            projects={projects}
            options={options}
            repo={repo}
            embedded
            onClose={() => setOpenId(null)}
          />
        )}
      </div>

      {/* Drawer móvil */}
      {!wide && drawerOpen && (
        <div
          className="drawer-backdrop"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="drawer-panel"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Detalle a pantalla completa en ventanas estrechas */}
      {!inline && openTask && (
        <TaskDetail
          key={openTask.id}
          task={openTask}
          projects={projects}
          options={options}
          repo={repo}
          embedded={false}
          onClose={() => setOpenId(null)}
        />
      )}

      {/* Menú flotante de filtros */}
      {filterMenu && (
        <div
          className="menu-popover"
          style={{
            top: Math.min(filterMenu.rect.bottom + 4, window.innerHeight - 260),
            left: Math.min(filterMenu.rect.left, window.innerWidth - 220),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {(() => {
            const isCat = filterMenu.kind === 'category';
            const isPlc = filterMenu.kind === 'place';
            const setValue = (v: string) => {
              if (isCat) setFCategory(v);
              else if (isPlc) setFPlace(v);
              else setFProject(v);
              setFilterMenu(null);
            };
            return (
              <>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => setValue('*')}
                >
                  {isCat ? 'Todas' : 'Todos'}
                </button>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => setValue('-')}
                >
                  {isCat
                    ? 'Sin categoría'
                    : isPlc
                      ? 'Sin lugar'
                      : 'Sin proyecto'}
                </button>
                <div className="menu-divider" />
                {isCat &&
                  cats.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      className="menu-item"
                      onClick={() => setValue(o.id)}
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
                      onClick={() => setValue(o.id)}
                    >
                      <OptionChip option={o} />
                    </button>
                  ))}
                {filterMenu.kind === 'project' &&
                  projects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="menu-item"
                      onClick={() => setValue(p.id)}
                    >
                      {p.name}
                    </button>
                  ))}
              </>
            );
          })()}
        </div>
      )}

      {/* Menú contextual de proyecto */}
      {projectMenu && (
        <div
          className="menu-popover"
          style={{
            top: Math.min(
              projectMenu.rect.bottom + 4,
              window.innerHeight - 120,
            ),
            left: Math.min(projectMenu.rect.left, window.innerWidth - 200),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              setRenamingProject(projectMenu.project);
              setProjectMenu(null);
            }}
          >
            Renombrar
          </button>
          <button
            type="button"
            className="menu-item"
            style={{ color: 'var(--error)' }}
            onClick={() => {
              setDeletingProject(projectMenu.project);
              setProjectMenu(null);
            }}
          >
            Eliminar proyecto
          </button>
        </div>
      )}

      {/* Selector de categoría/lugar en la tabla */}
      {pickingCell && (
        <OptionPickerDialog
          repo={repo}
          kind={pickingCell.kind}
          options={options}
          currentId={
            pickingCell.kind === 'category'
              ? pickingCell.task.categoryId
              : pickingCell.task.placeId
          }
          onClose={() => setPickingCell(null)}
          onSelect={(id) => {
            const field =
              pickingCell.kind === 'category' ? 'categoryId' : 'placeId';
            repo
              .patchTask(pickingCell.task.id, { [field]: id })
              .catch(() => {});
            setPickingCell(null);
          }}
        />
      )}

      {quickAddOpen && (
        <TextPromptDialog
          title="Nueva tarea"
          onSubmit={handleQuickAdd}
          onCancel={() => setQuickAddOpen(false)}
        />
      )}

      {newProjectOpen && (
        <TextPromptDialog
          title="Nuevo proyecto"
          onSubmit={handleCreateProject}
          onCancel={() => setNewProjectOpen(false)}
        />
      )}

      {renamingProject && (
        <TextPromptDialog
          title="Renombrar proyecto"
          initial={renamingProject.name}
          onSubmit={(name) => {
            repo.renameProject(renamingProject.id, name).catch(() => {});
            setRenamingProject(null);
          }}
          onCancel={() => setRenamingProject(null)}
        />
      )}

      {deletingProject && (
        <ConfirmDialog
          title="¿Eliminar proyecto?"
          message={`Se borrará "${deletingProject.name}". Sus tareas no se borran: pasarán a no tener proyecto.`}
          onConfirm={() => {
            if (sel === `project:${deletingProject.id}`) setSel('tasks');
            repo.deleteProject(deletingProject.id).catch(() => {});
            setDeletingProject(null);
          }}
          onCancel={() => setDeletingProject(null)}
        />
      )}

      {snackbar && (
        <div className="snackbar" role="status">
          {snackbar}
        </div>
      )}
    </div>
  );
}
