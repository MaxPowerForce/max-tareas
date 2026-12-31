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
  CheckCircle2,
  ChevronDown,
  FilterX,
  Menu,
  Plus,
  Search,
  X,
} from 'lucide-react';

import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  FilterMenuPopover,
  ProjectMenuPopover,
  type FilterMenuState,
  type ProjectMenuState,
} from '../components/HomeMenus';
import { OptionPickerDialog } from '../components/OptionDialogs';
import { Sidebar, type SectionCounts } from '../components/Sidebar';
import { TaskRow } from '../components/TaskRow';
import { TextPromptDialog } from '../components/TextPromptDialog';
import { Repository } from '../data/repository';
import {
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

  const handleSaveError = () => {
    // repository.ts emite 'cloud-save-error' al fallar un guardado local.
  };

  useEffect(() => {
    const showSaveError = (event: Event) =>
      setSnackbar((event as CustomEvent<string>).detail);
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

  // Índices y contadores en una sola pasada para evitar búsquedas O(N·M).
  const optionById = useMemo(() => {
    const map = new Map<string, OptionItem>();
    for (const o of options) map.set(o.id, o);
    return map;
  }, [options]);

  const projectById = useMemo(() => {
    const map = new Map<string, Project>();
    for (const p of projects) map.set(p.id, p);
    return map;
  }, [projects]);

  const { cats, places } = useMemo(() => {
    const nextCats: OptionItem[] = [];
    const nextPlaces: OptionItem[] = [];
    for (const o of options) {
      if (o.kind === 'category') nextCats.push(o);
      else nextPlaces.push(o);
    }
    return { cats: nextCats, places: nextPlaces };
  }, [options]);

  const counts = useMemo<SectionCounts>(() => {
    const projectCounts = new Map<string, number>();
    let myday = 0;
    let important = 0;
    let pending = 0;
    let done = 0;
    for (const t of tasks) {
      if (t.done) {
        done += 1;
        continue;
      }
      pending += 1;
      if (isInMyDay(t)) myday += 1;
      if (t.important) important += 1;
      if (t.projectId) {
        projectCounts.set(t.projectId, (projectCounts.get(t.projectId) ?? 0) + 1);
      }
    }
    return { myday, important, tasks: pending, done, projects: projectCounts };
  }, [tasks]);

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

  const valid = (f: string, exists: boolean) =>
    f === '*' || f === '-' || exists ? f : '*';
  const fCat = valid(fCategory, optionById.get(fCategory)?.kind === 'category');
  const fPlc = valid(fPlace, optionById.get(fPlace)?.kind === 'place');
  const fPrj = inProject ? '*' : valid(fProject, projectById.has(fProject));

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
      default:
        return projectById.get(sel.slice(8))?.name ?? 'Proyecto';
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
    let a: number;
    let b: number;
    if (after) {
      a = taskSortKey(rest[ti]);
      b = ti + 1 < rest.length ? taskSortKey(rest[ti + 1]) : a + 1024;
    } else {
      b = taskSortKey(rest[ti]);
      a = ti > 0 ? taskSortKey(rest[ti - 1]) : b - 1024;
    }
    if (Math.abs(b - a) < 1e-6) {
      const insertAt = after ? ti + 1 : ti;
      const reordered = [...rest.slice(0, insertAt), dragged, ...rest.slice(insertAt)];
      reordered.forEach((item, index) => {
        const nextOrder = index * 1024;
        if (item.order !== nextOrder) {
          repo.patchTask(item.id, { order: nextOrder }).catch(handleSaveError);
        }
      });
      return;
    }
    repo.patchTask(dragged.id, { order: (a + b) / 2 }).catch(handleSaveError);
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

  // -------------------------------------------------------------- Sidebar

  const sidebarContent = (
    <Sidebar
      sel={sel}
      inProject={inProject}
      projects={projects}
      projectsOpen={projectsOpen}
      counts={counts}
      sidebarDropKey={sidebarDropKey}
      userEmail={user.email}
      onSelectSection={selectSection}
      onToggleProjects={() => setProjectsOpen((v) => !v)}
      onNewProject={() => setNewProjectOpen(true)}
      onOpenProjectMenu={(project, rect) => {
        setFilterMenu(null);
        setProjectMenu({ project, rect });
      }}
      onDropOnMyDay={(t) =>
        repo.patchTask(t.id, { myDay: dayKey(new Date()) }).catch(handleSaveError)
      }
      onDropOnImportant={(t) =>
        repo.patchTask(t.id, { important: true }).catch(handleSaveError)
      }
      onDropOnProject={(t, projectId) =>
        repo.patchTask(t.id, { projectId }).catch(handleSaveError)
      }
      onDragKeyChange={setSidebarDropKey}
      getDraggedTask={getDraggedTask}
      onCheckNotion={onCheckNotion}
      onSignOut={onSignOut}
    />
  );

  // -------------------------------------------------------------- Filters

  const labelOf = (
    f: string,
    allLabel: string,
    noneLabel: string,
    name?: string,
  ) => (f === '*' ? allLabel : f === '-' ? noneLabel : name ?? allLabel);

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
          const isDropHere = dropTarget?.id === t.id;
          const dropClass = isDropHere
            ? dropTarget.after
              ? ' drop-after'
              : ' drop-before'
            : '';

          return (
            <TaskRow
              key={t.id}
              task={t}
              sel={sel}
              compact={compact}
              isOpen={inline && openId === t.id}
              isDragging={draggedId === t.id}
              dropClass={dropClass}
              category={t.categoryId ? optionById.get(t.categoryId) ?? null : null}
              place={t.placeId ? optionById.get(t.placeId) ?? null : null}
              project={t.projectId ? projectById.get(t.projectId) ?? null : null}
              onOpen={setOpenId}
              onToggleDone={(task) =>
                repo.patchTask(task.id, { done: !task.done }).catch(handleSaveError)
              }
              onToggleMyDay={(task, inMyDay) =>
                repo
                  .patchTask(task.id, {
                    myDay: inMyDay ? null : dayKey(new Date()),
                  })
                  .catch(handleSaveError)
              }
              onToggleImportant={(task) =>
                repo
                  .patchTask(task.id, { important: !task.important })
                  .catch(handleSaveError)
              }
              onPickOption={(task, kind) => setPickingCell({ task, kind })}
              onDragStart={onTaskDragStart}
              onDragEnd={onTaskDragEnd}
              onDragOver={(e, task) => {
                if (draggedId === task.id) return;
                e.preventDefault();
                const from = visible.findIndex((x) => x.id === draggedId);
                const to = visible.findIndex((x) => x.id === task.id);
                const after = from >= 0 && from < to;
                if (dropTarget?.id !== task.id || dropTarget.after !== after) {
                  setDropTarget({ id: task.id, after });
                }
              }}
              onDragLeave={(task) => {
                if (dropTarget?.id === task.id) setDropTarget(null);
              }}
              onDrop={(e, task) => {
                e.preventDefault();
                setDropTarget(null);
                const dragged = getDraggedTask(e);
                if (dragged) handleReorder(dragged, task);
              }}
            />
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
              labelOf(fCat, 'Todas', 'Sin categoría', optionById.get(fCat)?.name),
              fCat !== '*',
            )}
            {renderFilterButton(
              'place',
              'Lugar',
              labelOf(fPlc, 'Todos', 'Sin lugar', optionById.get(fPlc)?.name),
              fPlc !== '*',
            )}
            {!inProject &&
              renderFilterButton(
                'project',
                'Proyecto',
                labelOf(fPrj, 'Todos', 'Sin proyecto', projectById.get(fPrj)?.name),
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
            onError={handleSaveError}
          />
        )}
      </div>

      {/* Drawer móvil */}
      {!wide && drawerOpen && (
        <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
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
          onError={handleSaveError}
        />
      )}

      {/* Menú flotante de filtros */}
      {filterMenu && (
        <FilterMenuPopover
          menu={filterMenu}
          cats={cats}
          places={places}
          projects={projects}
          onSelect={(kind, value) => {
            if (kind === 'category') setFCategory(value);
            else if (kind === 'place') setFPlace(value);
            else setFProject(value);
            setFilterMenu(null);
          }}
        />
      )}

      {/* Menú contextual de proyecto */}
      {projectMenu && (
        <ProjectMenuPopover
          menu={projectMenu}
          onRename={(project) => {
            setRenamingProject(project);
            setProjectMenu(null);
          }}
          onDelete={(project) => {
            setDeletingProject(project);
            setProjectMenu(null);
          }}
        />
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
              .catch(handleSaveError);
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
            repo.renameProject(renamingProject.id, name).catch(handleSaveError);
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
            repo.deleteProject(deletingProject.id).catch(handleSaveError);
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
