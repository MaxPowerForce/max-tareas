import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../models.dart';
import '../repository.dart';
import '../utils.dart';
import '../widgets.dart';

/// Detalle de una tarea.
/// - embedded = true: panel que se coloca a la derecha de la lista.
/// - embedded = false: pantalla completa (se usa en pantallas pequeñas).
class TaskDetail extends StatefulWidget {
  const TaskDetail({
    super.key,
    required this.task,
    required this.projects,
    required this.options,
    required this.repo,
    this.embedded = false,
    this.onClose,
  });

  final Task task;
  final List<Project> projects;
  final List<OptionItem> options;
  final Repository repo;
  final bool embedded;
  final VoidCallback? onClose;

  @override
  State<TaskDetail> createState() => _TaskDetailState();
}

class _TaskDetailState extends State<TaskDetail> {
  late Task _t = widget.task;
  late final TextEditingController _title =
      TextEditingController(text: widget.task.title);
  late final TextEditingController _notes =
      TextEditingController(text: widget.task.notes);
  final _newStep = TextEditingController();
  bool _deleted = false;
  bool _dirty = false;
  Timer? _debounce;

  @override
  void didUpdateWidget(TaskDetail old) {
    super.didUpdateWidget(old);
    // La lista se actualizó (por ejemplo, marcaste la estrella en la lista):
    // recoge esos cambios, pero conserva lo que estás escribiendo.
    if (!identical(widget.task, old.task)) {
      _t = widget.task.copyWith(title: _t.title, notes: _t.notes);
    }
  }

  @override
  void dispose() {
    _commit(); // guarda lo pendiente al cerrar o cambiar de tarea
    _debounce?.cancel();
    _title.dispose();
    _notes.dispose();
    _newStep.dispose();
    super.dispose();
  }

  /// Guarda la tarea en Firestore (solo si hay algo sin guardar).
  void _commit() {
    _debounce?.cancel();
    if (_deleted || !_dirty) return;
    _dirty = false;
    final title = _title.text.trim();
    _t = _t.copyWith(
      title: title.isEmpty ? _t.title : title,
      notes: _notes.text,
    );
    widget.repo.updateTask(_t).catchError((_) {});
  }

  /// Se llama al escribir en el título o en la nota: guarda tras una pausa.
  void _onText() {
    _dirty = true;
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 800), _commit);
  }

  void _change(Task Function(Task) f) {
    if (!mounted) return;
    setState(() => _t = f(_t));
    _dirty = true;
    _commit();
  }

  void _addStep(String value) {
    final s = value.trim();
    if (s.isEmpty) return;
    _newStep.clear();
    _change((t) => t.copyWith(steps: [...t.steps, SubTask(title: s)]));
  }

  Future<void> _pickProject() async {
    final choice = await showDialog<String>(
      context: context,
      builder: (ctx) => SimpleDialog(
        title: const Text('Proyecto'),
        children: [
          SimpleDialogOption(
            onPressed: () => Navigator.pop(ctx, ''),
            child: const Text('Ninguno'),
          ),
          for (final p in widget.projects)
            SimpleDialogOption(
              onPressed: () => Navigator.pop(ctx, p.id),
              child: Text(p.name),
            ),
        ],
      ),
    );
    if (choice == null) return;
    _change((t) => t.copyWith(projectId: choice));
  }

  Future<void> _delete() async {
    final ok = await confirmDialog(
      context,
      '¿Eliminar tarea?',
      'Esta acción no se puede deshacer.',
    );
    if (!ok || !mounted) return;
    _deleted = true;
    widget.repo.deleteTask(_t.id).catchError((_) {});
    if (widget.embedded) {
      widget.onClose?.call();
    } else if (mounted) {
      Navigator.of(context).pop();
    }
  }

  void _close() {
    _commit();
    if (widget.embedded) {
      widget.onClose?.call();
    } else {
      Navigator.of(context).pop();
    }
  }

  String get _projectName {
    for (final p in widget.projects) {
      if (p.id == _t.projectId) return p.name;
    }
    return 'ninguno';
  }

  /// Fila para elegir categoría o lugar.
  Widget _optionTile(String kind, List<OptionItem> opts) {
    final isCategory = kind == 'category';
    final id = isCategory ? _t.categoryId : _t.placeId;
    final o = findOption(opts, id);
    return ListTile(
      leading: Icon(isCategory ? Icons.label_outline : Icons.place_outlined),
      title: Row(children: [
        Text(isCategory ? 'Categoría: ' : 'Lugar: '),
        if (o == null)
          const Text('ninguno')
        else
          Flexible(child: OptionChip(option: o)),
      ]),
      onTap: () async {
        final r = await pickOption(
          context,
          repo: widget.repo,
          kind: kind,
          options: opts,
          currentId: id,
        );
        if (r == null) return;
        _change((t) =>
            isCategory ? t.copyWith(categoryId: r) : t.copyWith(placeId: r));
      },
    );
  }

  /// Contenido del detalle (igual en panel y en pantalla completa).
  Widget _form() {
    final inMyDay = _t.myDay == dayKey(DateTime.now());
    return StreamBuilder<List<OptionItem>>(
      stream: widget.repo.watchOptions(),
      initialData: widget.options,
      builder: (context, snap) {
        final opts = snap.data ?? widget.options;
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Título + hecha
            Row(children: [
              Checkbox(
                value: _t.done,
                shape: const CircleBorder(),
                onChanged: (v) => _change((t) => t.copyWith(done: v ?? false)),
              ),
              Expanded(
                child: TextField(
                  controller: _title,
                  onChanged: (_) => _onText(),
                  style: Theme.of(context).textTheme.titleLarge,
                  decoration: const InputDecoration(border: InputBorder.none),
                ),
              ),
            ]),
            const Divider(),

            // Pasos
            for (int i = 0; i < _t.steps.length; i++)
              ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                leading: Checkbox(
                  value: _t.steps[i].done,
                  shape: const CircleBorder(),
                  onChanged: (v) => _change((t) {
                    final s = [...t.steps];
                    s[i] = s[i].copyWith(done: v ?? false);
                    return t.copyWith(steps: s);
                  }),
                ),
                title: Text(
                  _t.steps[i].title,
                  style: _t.steps[i].done
                      ? TextStyle(
                          decoration: TextDecoration.lineThrough,
                          color: Theme.of(context).disabledColor,
                        )
                      : null,
                ),
                trailing: IconButton(
                  tooltip: 'Quitar paso',
                  icon: const Icon(Icons.close),
                  onPressed: () => _change((t) {
                    final s = [...t.steps]..removeAt(i);
                    return t.copyWith(steps: s);
                  }),
                ),
              ),
            TextField(
              controller: _newStep,
              onSubmitted: _addStep,
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.add),
                hintText: 'Añadir paso',
                border: InputBorder.none,
              ),
            ),
            const Divider(),

            // Mi día
            SwitchListTile(
              secondary: Icon(
                inMyDay ? Icons.wb_sunny : Icons.wb_sunny_outlined,
                color: inMyDay ? Colors.orange : null,
              ),
              title: const Text('Añadir a Mi día'),
              value: inMyDay,
              onChanged: (v) => _change((t) => v
                  ? t.copyWith(myDay: dayKey(DateTime.now()))
                  : t.copyWith(clearMyDay: true)),
            ),

            // Importante
            SwitchListTile(
              secondary: Icon(
                _t.important ? Icons.star : Icons.star_border,
                color: _t.important ? Colors.amber : null,
              ),
              title: const Text('Marcar como importante'),
              value: _t.important,
              onChanged: (v) => _change((t) => t.copyWith(important: v)),
            ),

            // Proyecto
            ListTile(
              leading: const Icon(Icons.folder_outlined),
              title: Text('Proyecto: $_projectName'),
              onTap: _pickProject,
            ),

            // Categoría y lugar
            _optionTile('category', opts),
            _optionTile('place', opts),
            const Divider(),

            // Notas
            TextField(
              controller: _notes,
              onChanged: (_) => _onText(),
              minLines: 4,
              maxLines: null,
              decoration: const InputDecoration(
                hintText: 'Añadir una nota',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 16),
            Center(
              child: Text(
                'Creada: ${fmtDate(_t.createdAt)}',
                style: TextStyle(color: Theme.of(context).hintColor),
              ),
            ),
          ],
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    if (widget.embedded) {
      // Panel lateral
      return Material(
        color: Theme.of(context).colorScheme.surface,
        child: Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 4, 4),
            child: Row(children: [
              Text('Tarea', style: Theme.of(context).textTheme.titleMedium),
              const Spacer(),
              IconButton(
                tooltip: 'Eliminar tarea',
                icon: const Icon(Icons.delete_outline),
                onPressed: _delete,
              ),
              IconButton(
                tooltip: 'Cerrar',
                icon: const Icon(Icons.close),
                onPressed: _close,
              ),
            ]),
          ),
          const Divider(height: 1),
          Expanded(child: _form()),
        ]),
      );
    }

    // Pantalla completa
    return Scaffold(
      appBar: AppBar(
        title: const Text('Tarea'),
        actions: [
          IconButton(
            tooltip: 'Eliminar tarea',
            icon: const Icon(Icons.delete_outline),
            onPressed: _delete,
          ),
          IconButton(
            tooltip: 'Guardar y volver',
            icon: const Icon(Icons.check),
            onPressed: _close,
          ),
        ],
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 640),
          child: _form(),
        ),
      ),
    );
  }
}
