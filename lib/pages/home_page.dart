import 'package:firebase_auth/firebase_auth.dart';
import 'package:material_ui/material_ui.dart';

import '../models.dart';
import '../repository.dart';
import '../utils.dart';
import '../widgets.dart';
import 'task_detail_page.dart';

/// Opción de un menú de filtro.
class _FilterOpt {
  const _FilterOpt(this.id, this.child);
  final String id;
  final Widget child;
}

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.user});

  final User user;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  late final Repository _repo = Repository(widget.user.uid);
  late final Stream<List<Task>> _tasksStream = _repo.watchTasks();
  late final Stream<List<Project>> _projectsStream = _repo.watchProjects();
  late final Stream<List<OptionItem>> _optionsStream = _repo.watchOptions();

  /// Selección actual: 'myday', 'important', 'tasks', 'done'
  /// o `project:<id>` (dentro de un proyecto).
  String _sel = 'myday';

  /// Si la sección "Proyectos" del menú está desplegada.
  bool _projectsOpen = true;

  /// Tarea abierta en el panel derecho (null = ninguna).
  String? _openId;

  /// Si hay sitio para mostrar el detalle como panel a la derecha.
  bool _inlinePanel = false;

  /// Filtros. '*' = todos, '-' = sin valor, otro = id concreto.
  String _fCategory = '*';
  String _fPlace = '*';
  String _fProject = '*';

  /// Texto de la búsqueda.
  String _query = '';

  final _searchCtl = TextEditingController();
  final _newTask = TextEditingController();
  final _taskFocus = FocusNode();

  /// Ancho fijo de las columnas Categoría y Lugar (cabe una palabra larga).
  static const double _colWidth = 160;

  /// Anchos del menú lateral y del panel de detalle.
  static const double _sidebarWidth = 260;
  static const double _panelWidth = 400;

  @override
  void initState() {
    super.initState();
    // Acceso directo "Nueva tarea": la app se abre con ?nueva=1 en la dirección.
    if (Uri.base.queryParameters.containsKey('nueva')) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _quickAdd();
      });
    }
  }

  @override
  void dispose() {
    _searchCtl.dispose();
    _newTask.dispose();
    _taskFocus.dispose();
    super.dispose();
  }

  // ---------------------------------------------------------------- filtros

  /// Tareas de cada sección:
  /// - Mi día / Importante / Tareas / Proyecto: solo las NO hechas
  /// - Completadas: solo las hechas
  List<Task> _filterFor(String key, List<Task> all) {
    final today = dayKey(DateTime.now());
    switch (key) {
      case 'myday':
        return all.where((t) => !t.done && t.myDay == today).toList();
      case 'important':
        return all.where((t) => !t.done && t.important).toList();
      case 'tasks':
        return all.where((t) => !t.done).toList();
      case 'done':
        return all.where((t) => t.done).toList();
      default:
        final id = key.substring(8); // quita "project:"
        return all.where((t) => !t.done && t.projectId == id).toList();
    }
  }

  String _title(List<Project> projects) {
    switch (_sel) {
      case 'myday':
        return 'Mi día';
      case 'important':
        return 'Importante';
      case 'tasks':
        return 'Tareas';
      case 'done':
        return 'Completadas';
      default:
        final id = _sel.substring(8);
        for (final p in projects) {
          if (p.id == id) return p.name;
        }
        return 'Proyecto';
    }
  }

  // ---------------------------------------------------------------- acciones

  void _select(String key, bool closeDrawer) {
    setState(() {
      _sel = key;
      _openId = null;
    });
    if (closeDrawer) Navigator.of(context).pop();
  }

  void _addTask(String value) {
    final title = value.trim();
    if (title.isEmpty) return;
    final now = DateTime.now();
    _repo.addTask(Task(
      id: '',
      title: title,
      projectId: _sel.startsWith('project:') ? _sel.substring(8) : '',
      myDay: _sel == 'myday' ? dayKey(now) : null,
      important: _sel == 'important',
      createdAt: now,
      order: -now.millisecondsSinceEpoch.toDouble(), // arriba del todo
    ));
    _newTask.clear();
    _taskFocus.requestFocus();
  }

  /// Pide el título y añade la tarea directamente a "Tareas".
  Future<void> _quickAdd() async {
    final title = await _askText('Nueva tarea');
    if (title == null || title.isEmpty || !mounted) return;
    final now = DateTime.now();
    _repo.addTask(Task(
      id: '',
      title: title,
      createdAt: now,
      order: -now.millisecondsSinceEpoch.toDouble(),
    ));
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Tarea añadida')),
    );
  }

  Future<String?> _askText(String title, {String initial = ''}) {
    return showDialog<String>(
      context: context,
      builder: (_) => _AskTextDialog(title: title, initial: initial),
    );
  }

  Future<void> _newProject(bool closeDrawer) async {
    final name = await _askText('Nuevo proyecto');
    if (name == null || name.isEmpty) return;
    final id = _repo.addProject(name);
    if (!mounted) return;
    setState(() {
      _sel = 'project:$id';
      _openId = null;
      _projectsOpen = true;
    });
    if (closeDrawer) Navigator.of(context).pop();
  }

  Future<void> _renameProject(Project p) async {
    final name = await _askText('Renombrar proyecto', initial: p.name);
    if (name == null || name.isEmpty) return;
    _repo.renameProject(p.id, name).catchError((_) {});
  }

  Future<void> _deleteProject(Project p) async {
    final ok = await confirmDialog(
      context,
      '¿Eliminar proyecto?',
      'Se borrará "${p.name}". Sus tareas no se borran: pasarán a no tener proyecto.',
    );
    if (!ok || !mounted) return;
    if (_sel == 'project:${p.id}') setState(() => _sel = 'tasks');
    _repo.deleteProject(p.id).catchError((_) {});
  }

  Future<void> _pick(Task t, String kind, List<OptionItem> options) async {
    final isCategory = kind == 'category';
    final r = await pickOption(
      context,
      repo: _repo,
      kind: kind,
      options: options,
      currentId: isCategory ? t.categoryId : t.placeId,
    );
    if (r == null) return;
    _repo
        .patchTask(t.id, {isCategory ? 'categoryId' : 'placeId': r})
        .catchError((_) {});
  }

  /// Abre el detalle: como panel a la derecha si hay sitio,
  /// o en pantalla completa si la ventana es pequeña.
  void _openDetail(Task t, List<Project> projects, List<OptionItem> options) {
    if (_inlinePanel) {
      setState(() => _openId = t.id);
      return;
    }
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => TaskDetail(
        task: t,
        projects: projects,
        options: options,
        repo: _repo,
      ),
    ));
  }

  /// Mueve la tarea [dragged] a la posición de [target] dentro de [visible].
  /// Si venía de más arriba se coloca debajo de la tarea destino; si venía de
  /// más abajo, encima.
  void _reorder(Task dragged, Task target, List<Task> visible) {
    if (dragged.id == target.id) return;
    final from = visible.indexWhere((t) => t.id == dragged.id);
    final to = visible.indexWhere((t) => t.id == target.id);
    if (to < 0) return;
    final rest = visible.where((t) => t.id != dragged.id).toList();
    final ti = rest.indexWhere((t) => t.id == target.id);
    if (ti < 0) return;
    final bool after = from >= 0 && from < to;
    double newOrder;
    if (after) {
      final a = rest[ti].sortKey;
      final b = ti + 1 < rest.length ? rest[ti + 1].sortKey : a + 1024;
      newOrder = (a + b) / 2;
    } else {
      final b = rest[ti].sortKey;
      final a = ti > 0 ? rest[ti - 1].sortKey : b - 1024;
      newOrder = (a + b) / 2;
    }
    _repo.patchTask(dragged.id, {'order': newOrder}).catchError((_) {});
  }

  // ---------------------------------------------------------------- UI

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<Project>>(
      stream: _projectsStream,
      builder: (context, pSnap) {
        final projects = pSnap.data ?? const <Project>[];
        return StreamBuilder<List<OptionItem>>(
          stream: _optionsStream,
          builder: (context, oSnap) {
            final options = oSnap.data ?? const <OptionItem>[];
            return StreamBuilder<List<Task>>(
              stream: _tasksStream,
              builder: (context, tSnap) {
                final all = tSnap.data ?? const <Task>[];
                return LayoutBuilder(builder: (context, c) {
                  final wide = c.maxWidth >= 800; // menú lateral fijo
                  final touch = c.maxWidth < 640; // móvil
                  final inline = c.maxWidth >= 1000; // hay sitio para el panel
                  _inlinePanel = inline;

                  Task? openTask;
                  if (_openId != null) {
                    for (final t in all) {
                      if (t.id == _openId) openTask = t;
                    }
                  }
                  final showPanel = inline && openTask != null;

                  // Ancho disponible para la lista de tareas
                  final listWidth = c.maxWidth -
                      (wide ? _sidebarWidth + 1 : 0) -
                      (showPanel ? _panelWidth + 1 : 0);
                  final compact = listWidth < 640;

                  final sidebar = _buildSidebar(projects, all, wide);
                  final content =
                      _buildTasks(projects, options, all, tSnap, compact, touch);

                  return Scaffold(
                    appBar: AppBar(title: Text(_title(projects))),
                    drawer:
                        wide ? null : Drawer(child: SafeArea(child: sidebar)),
                    body: wide
                        ? Row(children: [
                            SizedBox(width: _sidebarWidth, child: sidebar),
                            const VerticalDivider(width: 1),
                            Expanded(child: content),
                            if (showPanel) ...[
                              const VerticalDivider(width: 1),
                              SizedBox(
                                width: _panelWidth,
                                child: TaskDetail(
                                  key: ValueKey(openTask.id),
                                  task: openTask,
                                  projects: projects,
                                  options: options,
                                  repo: _repo,
                                  embedded: true,
                                  onClose: () => setState(() => _openId = null),
                                ),
                              ),
                            ],
                          ])
                        : content,
                  );
                });
              },
            );
          },
        );
      },
    );
  }

  // ------------------------------------------------------------ menú lateral

  /// Envuelve un widget para que acepte tareas arrastradas encima.
  Widget _dropTarget(Widget Function(bool hovering) builder,
      void Function(Task) onDrop) {
    return DragTarget<Task>(
      onWillAcceptWithDetails: (_) => true,
      onAcceptWithDetails: (d) => onDrop(d.data),
      builder: (context, candidates, rejected) =>
          builder(candidates.isNotEmpty),
    );
  }

  Widget _buildSidebar(List<Project> projects, List<Task> all, bool wide) {
    final close = !wide;
    final hoverColor = Theme.of(context).colorScheme.primaryContainer;

    Widget item(String key, IconData icon, String label, int count,
        {void Function(Task)? onDrop}) {
      Widget tile(bool hovering) => ListTile(
            leading: Icon(icon),
            title: Text(label),
            selected: _sel == key,
            tileColor: hovering ? hoverColor : null,
            trailing: count > 0 ? Text('$count') : null,
            onTap: () => _select(key, close),
          );
      return onDrop == null ? tile(false) : _dropTarget(tile, onDrop);
    }

    final inProject = _sel.startsWith('project:');

    return Column(children: [
      Expanded(
        child: ListView(children: [
          const SizedBox(height: 8),
          item('myday', Icons.wb_sunny_outlined, 'Mi día',
              _filterFor('myday', all).length,
              onDrop: (t) => _repo.patchTask(
                  t.id, {'myDay': dayKey(DateTime.now())}).catchError((_) {})),
          item('important', Icons.star_border, 'Importante',
              _filterFor('important', all).length,
              onDrop: (t) => _repo
                  .patchTask(t.id, {'important': true}).catchError((_) {})),
          item('tasks', Icons.checklist, 'Tareas',
              _filterFor('tasks', all).length),
          item('done', Icons.check_circle_outline, 'Completadas',
              _filterFor('done', all).length),

          // Proyectos (desplegable, al final)
          ListTile(
            leading: const Icon(Icons.folder_outlined),
            title: const Text('Proyectos'),
            selected: inProject,
            trailing:
                Icon(_projectsOpen ? Icons.expand_less : Icons.expand_more),
            onTap: () => setState(() => _projectsOpen = !_projectsOpen),
          ),
          if (_projectsOpen) ...[
            for (final p in projects)
              _dropTarget(
                (hovering) => ListTile(
                  dense: true,
                  contentPadding: const EdgeInsets.only(left: 56, right: 4),
                  title: Text(p.name, overflow: TextOverflow.ellipsis),
                  selected: _sel == 'project:${p.id}',
                  tileColor: hovering ? hoverColor : null,
                  trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                    Text(() {
                      final n = all
                          .where((t) => !t.done && t.projectId == p.id)
                          .length;
                      return n > 0 ? '$n' : '';
                    }()),
                    PopupMenuButton<String>(
                      tooltip: 'Opciones del proyecto',
                      onSelected: (v) =>
                          v == 'rename' ? _renameProject(p) : _deleteProject(p),
                      itemBuilder: (_) => const [
                        PopupMenuItem(value: 'rename', child: Text('Renombrar')),
                        PopupMenuItem(
                            value: 'delete', child: Text('Eliminar proyecto')),
                      ],
                    ),
                  ]),
                  onTap: () => _select('project:${p.id}', close),
                ),
                (t) => _repo
                    .patchTask(t.id, {'projectId': p.id}).catchError((_) {}),
              ),
            ListTile(
              dense: true,
              contentPadding: const EdgeInsets.only(left: 56, right: 4),
              leading: const Icon(Icons.add, size: 20),
              horizontalTitleGap: 8,
              title: const Text('Nuevo proyecto'),
              onTap: () => _newProject(close),
            ),
          ],
        ]),
      ),
      const Divider(height: 1),
      ListTile(
        dense: true,
        leading: const Icon(Icons.account_circle_outlined),
        title: Text(
          widget.user.email ?? 'Usuario',
          overflow: TextOverflow.ellipsis,
        ),
        trailing: IconButton(
          tooltip: 'Cerrar sesión',
          icon: const Icon(Icons.logout),
          onPressed: () =>
              FirebaseAuth.instance.signOut().catchError((_) {}),
        ),
      ),
    ]);
  }

  // ------------------------------------------------------ vista de tareas

  /// Barra superior: Buscar (lupa) y Añadir tarea (+), dos rectángulos iguales.
  Widget _topBar(bool compact) {
    final border = OutlineInputBorder(borderRadius: BorderRadius.circular(8));
    final search = TextField(
      controller: _searchCtl,
      onChanged: (v) => setState(() => _query = v),
      decoration: InputDecoration(
        hintText: compact ? 'Buscar' : 'Buscar una tarea',
        prefixIcon: const Icon(Icons.search),
        suffixIcon: _query.isEmpty
            ? null
            : IconButton(
                tooltip: 'Borrar búsqueda',
                icon: const Icon(Icons.close),
                onPressed: () {
                  _searchCtl.clear();
                  setState(() => _query = '');
                },
              ),
        border: border,
      ),
    );
    final add = TextField(
      controller: _newTask,
      focusNode: _taskFocus,
      textInputAction: TextInputAction.done,
      onSubmitted: _addTask,
      decoration: InputDecoration(
        hintText: compact ? 'Añadir tarea' : 'Añadir una tarea',
        prefixIcon: const Icon(Icons.add),
        border: border,
      ),
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
      child: Row(children: [
        Expanded(child: search),
        if (_sel != 'done') ...[
          const SizedBox(width: 12),
          Expanded(child: add),
        ],
      ]),
    );
  }

  Widget _buildTasks(List<Project> projects, List<OptionItem> options,
      List<Task> all, AsyncSnapshot<List<Task>> snap, bool compact, bool touch) {
    final inProject = _sel.startsWith('project:');
    final cats = options.where((o) => o.kind == 'category').toList();
    final places = options.where((o) => o.kind == 'place').toList();

    // Si un filtro apunta a algo que ya no existe, se ignora.
    String valid(String f, bool exists) =>
        (f == '*' || f == '-' || exists) ? f : '*';
    final fCat = valid(_fCategory, findOption(cats, _fCategory) != null);
    final fPlace = valid(_fPlace, findOption(places, _fPlace) != null);
    final fProj = inProject
        ? '*'
        : valid(_fProject, projects.any((p) => p.id == _fProject));

    bool match(String f, String v) => f == '*' || (f == '-' ? v.isEmpty : v == f);

    final q = norm(_query.trim());

    final visible = _filterFor(_sel, all)
        .where((t) =>
            match(fCat, t.categoryId) &&
            match(fPlace, t.placeId) &&
            match(fProj, t.projectId) &&
            (q.isEmpty || norm(t.title).contains(q) || norm(t.notes).contains(q)))
        .toList();
    final filtering = fCat != '*' || fPlace != '*' || fProj != '*' || q.isNotEmpty;

    Widget body;
    if (!snap.hasData) {
      body = snap.hasError
          ? Center(child: Text('Error: ${snap.error}'))
          : const Center(child: CircularProgressIndicator());
    } else if (visible.isEmpty) {
      body = Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.task_alt,
              size: 56, color: Theme.of(context).disabledColor),
          const SizedBox(height: 8),
          Text(filtering
              ? 'Ninguna tarea coincide con la búsqueda o los filtros.'
              : _sel == 'done'
                  ? 'Aún no hay tareas completadas.'
                  : 'No hay tareas aquí. Escribe arriba para añadir una.'),
        ]),
      );
    } else {
      body = ListView.separated(
        itemCount: visible.length,
        separatorBuilder: (_, _) => const Divider(height: 1),
        itemBuilder: (_, i) =>
            _taskRow(visible[i], visible, projects, options, compact, touch),
      );
    }

    return Column(children: [
      _topBar(compact),
      _filterBar(
        projects: projects,
        cats: cats,
        places: places,
        fCat: fCat,
        fPlace: fPlace,
        fProj: fProj,
        showProject: !inProject,
        filtering: fCat != '*' || fPlace != '*' || fProj != '*',
        compact: compact,
      ),
      _header(compact),
      Expanded(child: body),
    ]);
  }

  // ------------------------------------------------------------- filtros UI

  Widget _filterBar({
    required List<Project> projects,
    required List<OptionItem> cats,
    required List<OptionItem> places,
    required String fCat,
    required String fPlace,
    required String fProj,
    required bool showProject,
    required bool filtering,
    required bool compact,
  }) {
    String labelOf(String f, String all, String none, String? name) =>
        f == '*' ? all : (f == '-' ? none : (name ?? all));

    Widget chipOf(OptionItem o) => Align(
          alignment: Alignment.centerLeft,
          child: OptionChip(option: o),
        );

    void clearFilters() => setState(() {
          _fCategory = '*';
          _fPlace = '*';
          _fProject = '*';
        });

    final buttons = <Widget>[
      _filterButton(
        title: 'Categoría',
        current: labelOf(
            fCat, 'Todas', 'Sin categoría', findOption(cats, fCat)?.name),
        active: fCat != '*',
        allLabel: 'Todas',
        noneLabel: 'Sin categoría',
        opts: [for (final o in cats) _FilterOpt(o.id, chipOf(o))],
        onSelected: (v) => setState(() => _fCategory = v),
        compact: compact,
      ),
      _filterButton(
        title: 'Lugar',
        current: labelOf(
            fPlace, 'Todos', 'Sin lugar', findOption(places, fPlace)?.name),
        active: fPlace != '*',
        allLabel: 'Todos',
        noneLabel: 'Sin lugar',
        opts: [for (final o in places) _FilterOpt(o.id, chipOf(o))],
        onSelected: (v) => setState(() => _fPlace = v),
        compact: compact,
      ),
      if (showProject)
        _filterButton(
          title: 'Proyecto',
          current: labelOf(
            fProj,
            'Todos',
            'Sin proyecto',
            projects.where((p) => p.id == fProj).map((p) => p.name).firstOrNull,
          ),
          active: fProj != '*',
          allLabel: 'Todos',
          noneLabel: 'Sin proyecto',
          opts: [for (final p in projects) _FilterOpt(p.id, Text(p.name))],
          onSelected: (v) => setState(() => _fProject = v),
          compact: compact,
        ),
      if (filtering)
        compact
            ? IconButton(
                tooltip: 'Quitar filtros',
                visualDensity: VisualDensity.compact,
                icon: const Icon(Icons.filter_alt_off_outlined),
                onPressed: clearFilters,
              )
            : TextButton.icon(
                onPressed: clearFilters,
                icon: const Icon(Icons.filter_alt_off_outlined, size: 18),
                label: const Text('Quitar filtros'),
              ),
    ];

    if (compact) {
      // Móvil: una sola fila. Si no cupiera, se desliza hacia los lados.
      return SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
        child: Row(children: [
          for (int i = 0; i < buttons.length; i++) ...[
            if (i > 0) const SizedBox(width: 8),
            buttons[i],
          ],
        ]),
      );
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
      child: Wrap(
        spacing: 8,
        runSpacing: 4,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: buttons,
      ),
    );
  }

  Widget _filterButton({
    required String title,
    required String current,
    required bool active,
    required String allLabel,
    required String noneLabel,
    required List<_FilterOpt> opts,
    required void Function(String) onSelected,
    required bool compact,
  }) {
    final scheme = Theme.of(context).colorScheme;
    // En el móvil el texto es corto: solo el título, o el valor si hay filtro.
    final label = compact ? (active ? current : title) : '$title: $current';
    return PopupMenuButton<String>(
      tooltip: 'Filtrar por ${title.toLowerCase()}',
      onSelected: onSelected,
      itemBuilder: (_) => <PopupMenuEntry<String>>[
        PopupMenuItem<String>(value: '*', child: Text(allLabel)),
        PopupMenuItem<String>(value: '-', child: Text(noneLabel)),
        const PopupMenuDivider(),
        for (final o in opts)
          PopupMenuItem<String>(value: o.id, child: o.child),
      ],
      child: Container(
        padding: const EdgeInsets.only(left: 12, right: 4, top: 6, bottom: 6),
        decoration: BoxDecoration(
          color: active ? scheme.primaryContainer : null,
          border: Border.all(
              color: active ? scheme.primary : Theme.of(context).dividerColor),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          ConstrainedBox(
            constraints: BoxConstraints(maxWidth: compact ? 120 : 260),
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 13),
            ),
          ),
          const Icon(Icons.arrow_drop_down, size: 20),
        ]),
      ),
    );
  }

  // ------------------------------------------------------- tabla de tareas

  /// Cabecera: Tarea | Categoría | Lugar
  Widget _header(bool compact) {
    final style = TextStyle(
      fontWeight: FontWeight.w600,
      fontSize: 12,
      color: Theme.of(context).hintColor,
    );
    Widget label(String text) => Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4),
          child: Text(text, style: style),
        );
    return Container(
      padding: const EdgeInsets.fromLTRB(8, 6, 4, 6),
      decoration: BoxDecoration(
        border: Border(
          top: BorderSide(color: Theme.of(context).dividerColor),
          bottom: BorderSide(color: Theme.of(context).dividerColor),
        ),
      ),
      child: Row(children: [
        if (!compact) const SizedBox(width: 20),
        const SizedBox(width: 48),
        Expanded(child: label('Tarea')),
        if (!compact) ...[
          SizedBox(width: _colWidth, child: label('Categoría')),
          SizedBox(width: _colWidth, child: label('Lugar')),
        ],
        SizedBox(width: compact ? 40 : 76),
      ]),
    );
  }

  /// Hace que la fila se pueda agarrar y arrastrar.
  /// Con ratón: se arrastra directamente. En pantallas táctiles: pulsación larga.
  Widget _dragWrap(Task t, Widget child, bool touch) {
    final feedback = Material(
      elevation: 6,
      borderRadius: BorderRadius.circular(8),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 320),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Text(t.title, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
      ),
    );
    final ghost = Opacity(opacity: 0.4, child: child);
    if (touch) {
      return LongPressDraggable<Task>(
        data: t,
        feedback: feedback,
        childWhenDragging: ghost,
        dragAnchorStrategy: pointerDragAnchorStrategy,
        child: child,
      );
    }
    return Draggable<Task>(
      data: t,
      feedback: feedback,
      childWhenDragging: ghost,
      dragAnchorStrategy: pointerDragAnchorStrategy,
      onDragStarted: () {
        // Despliega Proyectos para poder soltar la tarea en uno de ellos.
        if (!_projectsOpen) setState(() => _projectsOpen = true);
      },
      child: child,
    );
  }

  Widget _taskRow(Task t, List<Task> visible, List<Project> projects,
      List<OptionItem> options, bool compact, bool touch) {
    final scheme = Theme.of(context).colorScheme;
    final inMyDay = t.myDay == dayKey(DateTime.now());
    final cat = findOption(options, t.categoryId);
    final place = findOption(options, t.placeId);
    final isOpen = _inlinePanel && _openId == t.id;

    // Línea pequeña bajo el título
    final spans = <InlineSpan>[];
    void add(String text) {
      if (spans.isNotEmpty) spans.add(const TextSpan(text: '  ·  '));
      spans.add(TextSpan(text: text));
    }

    if (t.projectId.isNotEmpty && _sel != 'project:${t.projectId}') {
      for (final p in projects) {
        if (p.id == t.projectId) add(p.name);
      }
    }
    if (t.steps.isNotEmpty) {
      add('${t.steps.where((s) => s.done).length} de ${t.steps.length}');
    }
    if (compact && inMyDay && _sel != 'myday') add('Mi día');
    if (t.notes.isNotEmpty) add('Nota');

    // Celda de categoría / lugar (solo con ancho suficiente)
    Widget cell(String kind, OptionItem? o) {
      return SizedBox(
        width: _colWidth,
        child: InkWell(
          onTap: () => _pick(t, kind, options),
          child: Container(
            alignment: Alignment.centerLeft,
            constraints: const BoxConstraints(minHeight: 48),
            padding: const EdgeInsets.symmetric(horizontal: 4),
            child: o == null
                ? Icon(Icons.add,
                    size: 16, color: Theme.of(context).disabledColor)
                : OptionChip(option: o),
          ),
        ),
      );
    }

    // En modo compacto, categoría y lugar van como etiquetas bajo el título
    Widget? chipsBelow;
    if (compact && (cat != null || place != null)) {
      chipsBelow = Padding(
        padding: const EdgeInsets.only(top: 4),
        child: Wrap(spacing: 4, runSpacing: 4, children: [
          if (cat != null)
            GestureDetector(
              onTap: () => _pick(t, 'category', options),
              child: OptionChip(option: cat),
            ),
          if (place != null)
            GestureDetector(
              onTap: () => _pick(t, 'place', options),
              child: OptionChip(option: place),
            ),
        ]),
      );
    }

    const iconConstraints = BoxConstraints.tightFor(width: 36, height: 36);

    final rowContent = Container(
      color: isOpen ? scheme.secondaryContainer : null,
      padding: const EdgeInsets.fromLTRB(8, 0, 4, 0),
      child: Row(children: [
        if (!compact)
          SizedBox(
            width: 20,
            child: Icon(Icons.drag_indicator,
                size: 16, color: Theme.of(context).disabledColor),
          ),
        SizedBox(
          width: 48,
          child: Checkbox(
            value: t.done,
            shape: const CircleBorder(),
            onChanged: (_) =>
                _repo.patchTask(t.id, {'done': !t.done}).catchError((_) {}),
          ),
        ),
        Expanded(
          child: InkWell(
            onTap: () => _openDetail(t, projects, options),
            child: Container(
              alignment: Alignment.centerLeft,
              constraints: const BoxConstraints(minHeight: 48),
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    t.title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: t.done
                        ? TextStyle(
                            decoration: TextDecoration.lineThrough,
                            color: Theme.of(context).disabledColor,
                          )
                        : null,
                  ),
                  if (spans.isNotEmpty)
                    Text.rich(
                      TextSpan(children: spans),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                          color: Theme.of(context).hintColor, fontSize: 12),
                    ),
                  ?chipsBelow,
                ],
              ),
            ),
          ),
        ),
        if (!compact) ...[
          cell('category', cat),
          cell('place', place),
        ],
        SizedBox(
          width: compact ? 40 : 76,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              if (!compact)
                IconButton(
                  tooltip: inMyDay ? 'Quitar de Mi día' : 'Añadir a Mi día',
                  padding: EdgeInsets.zero,
                  constraints: iconConstraints,
                  iconSize: 20,
                  icon: Icon(
                    inMyDay ? Icons.wb_sunny : Icons.wb_sunny_outlined,
                    color: inMyDay ? Colors.orange : null,
                  ),
                  onPressed: () => _repo.patchTask(t.id, {
                    'myDay': inMyDay ? null : dayKey(DateTime.now()),
                  }).catchError((_) {}),
                ),
              IconButton(
                tooltip: 'Importante',
                padding: EdgeInsets.zero,
                constraints: iconConstraints,
                iconSize: 20,
                icon: Icon(
                  t.important ? Icons.star : Icons.star_border,
                  color: t.important ? Colors.amber : null,
                ),
                onPressed: () => _repo
                    .patchTask(t.id, {'important': !t.important})
                    .catchError((_) {}),
              ),
            ],
          ),
        ),
      ]),
    );

    // La fila es arrastrable y, a la vez, destino para reordenar.
    return DragTarget<Task>(
      key: ValueKey(t.id),
      onWillAcceptWithDetails: (d) => d.data.id != t.id,
      onAcceptWithDetails: (d) => _reorder(d.data, t, visible),
      builder: (context, candidates, rejected) {
        final row = _dragWrap(t, rowContent, touch);
        if (candidates.isEmpty) return row;
        // Línea que indica dónde caerá la tarea
        final dragged = candidates.first;
        final from = visible.indexWhere((x) => x.id == dragged?.id);
        final to = visible.indexWhere((x) => x.id == t.id);
        final after = from >= 0 && from < to;
        final line = BorderSide(color: scheme.primary, width: 2);
        return DecoratedBox(
          decoration: BoxDecoration(
            border: Border(
              top: after ? BorderSide.none : line,
              bottom: after ? line : BorderSide.none,
            ),
          ),
          child: row,
        );
      },
    );
  }
}

/// Diálogo para pedir un texto (nombre de proyecto, etc.).
/// Mantiene el controlador en su propio State para liberarlo al cerrarse.
class _AskTextDialog extends StatefulWidget {
  const _AskTextDialog({required this.title, this.initial = ''});

  final String title;
  final String initial;

  @override
  State<_AskTextDialog> createState() => _AskTextDialogState();
}

class _AskTextDialogState extends State<_AskTextDialog> {
  late final TextEditingController _controller =
      TextEditingController(text: widget.initial);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.title),
      content: TextField(
        controller: _controller,
        autofocus: true,
        onSubmitted: (v) => Navigator.pop(context, v.trim()),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancelar'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(context, _controller.text.trim()),
          child: const Text('Aceptar'),
        ),
      ],
    );
  }
}
