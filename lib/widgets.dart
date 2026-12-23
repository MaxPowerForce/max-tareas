import 'package:material_ui/material_ui.dart';

import 'models.dart';
import 'repository.dart';
import 'utils.dart';

/// Diálogo de confirmación sencillo. Devuelve true si el usuario acepta.
Future<bool> confirmDialog(
  BuildContext context,
  String title,
  String message, {
  String okLabel = 'Eliminar',
}) async {
  final r = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: Text(message),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(ctx, false),
          child: const Text('Cancelar'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(ctx, true),
          child: Text(okLabel),
        ),
      ],
    ),
  );
  return r == true;
}

/// Etiqueta con color de fondo (categoría o lugar).
class OptionChip extends StatelessWidget {
  const OptionChip({super.key, required this.option});

  final OptionItem option;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: Color(option.color),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        option.name,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: const TextStyle(color: Colors.black87, fontSize: 12),
      ),
    );
  }
}

/// Abre el selector de categoría o lugar.
/// Devuelve: el id de la opción elegida, '' si se elige "ninguna",
/// o null si se cierra sin elegir.
Future<String?> pickOption(
  BuildContext context, {
  required Repository repo,
  required String kind, // 'category' o 'place'
  required List<OptionItem> options,
  required String currentId,
}) {
  return showDialog<String>(
    context: context,
    builder: (_) => _OptionPickerDialog(
      repo: repo,
      kind: kind,
      initial: options,
      currentId: currentId,
    ),
  );
}

class _OptionPickerDialog extends StatelessWidget {
  const _OptionPickerDialog({
    required this.repo,
    required this.kind,
    required this.initial,
    required this.currentId,
  });

  final Repository repo;
  final String kind;
  final List<OptionItem> initial;
  final String currentId;

  @override
  Widget build(BuildContext context) {
    final isCategory = kind == 'category';
    return StreamBuilder<List<OptionItem>>(
      stream: repo.watchOptions(),
      initialData: initial,
      builder: (context, snap) {
        final opts = (snap.data ?? initial).where((o) => o.kind == kind).toList();
        return AlertDialog(
          title: Text(isCategory ? 'Categoría' : 'Lugar'),
          content: SizedBox(
            width: 320,
            child: ListView(
              shrinkWrap: true,
              children: [
                ListTile(
                  dense: true,
                  title: Text(isCategory ? 'Sin categoría' : 'Sin lugar'),
                  trailing: currentId.isEmpty ? const Icon(Icons.check) : null,
                  onTap: () => Navigator.pop(context, ''),
                ),
                for (final o in opts)
                  ListTile(
                    dense: true,
                    title: Align(
                      alignment: Alignment.centerLeft,
                      child: OptionChip(option: o),
                    ),
                    trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                      if (currentId == o.id) const Icon(Icons.check),
                      IconButton(
                        tooltip: 'Editar',
                        icon: const Icon(Icons.edit_outlined, size: 20),
                        onPressed: () => showDialog<String>(
                          context: context,
                          builder: (_) => EditOptionDialog(
                            option: o,
                            kind: kind,
                            repo: repo,
                          ),
                        ),
                      ),
                    ]),
                    onTap: () => Navigator.pop(context, o.id),
                  ),
                ListTile(
                  dense: true,
                  leading: const Icon(Icons.add),
                  title: const Text('Nueva opción'),
                  onTap: () async {
                    final id = await showDialog<String>(
                      context: context,
                      builder: (_) => EditOptionDialog(kind: kind, repo: repo),
                    );
                    if (id != null && context.mounted) {
                      Navigator.pop(context, id);
                    }
                  },
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cerrar'),
            ),
          ],
        );
      },
    );
  }
}

/// Crear o editar una opción (nombre + color de fondo).
/// Al crear una nueva devuelve su id; al editar o eliminar devuelve null.
class EditOptionDialog extends StatefulWidget {
  const EditOptionDialog({
    super.key,
    this.option,
    required this.kind,
    required this.repo,
  });

  final OptionItem? option;
  final String kind;
  final Repository repo;

  @override
  State<EditOptionDialog> createState() => _EditOptionDialogState();
}

class _EditOptionDialogState extends State<EditOptionDialog> {
  late final TextEditingController _name =
      TextEditingController(text: widget.option?.name ?? '');
  late int _color = widget.option?.color ?? kPalette[0];

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  void _save() {
    final name = _name.text.trim();
    if (name.isEmpty) return;
    final option = widget.option;
    if (option == null) {
      final id = widget.repo.addOption(widget.kind, name, _color);
      Navigator.pop(context, id);
    } else {
      widget.repo.updateOption(option.id, name, _color).catchError((_) {});
      Navigator.pop(context);
    }
  }

  Future<void> _delete() async {
    final option = widget.option;
    if (option == null) return;
    final ok = await confirmDialog(
      context,
      '¿Eliminar opción?',
      'Se quitará también de las tareas que la usen.',
    );
    if (!ok || !mounted) return;
    widget.repo.deleteOption(option).catchError((_) {});
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final primary = Theme.of(context).colorScheme.primary;
    final preview = OptionItem(
      id: '',
      kind: widget.kind,
      name: _name.text.trim().isEmpty ? 'Vista previa' : _name.text.trim(),
      color: _color,
      createdAt: DateTime.now(),
    );
    return AlertDialog(
      title: Text(widget.option == null ? 'Nueva opción' : 'Editar opción'),
      content: SizedBox(
        width: 320,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              controller: _name,
              autofocus: true,
              onChanged: (_) => setState(() {}),
              onSubmitted: (_) => _save(),
              decoration: InputDecoration(
                hintText: widget.kind == 'category'
                    ? 'Nombre de la categoría'
                    : 'Nombre del lugar',
              ),
            ),
            const SizedBox(height: 16),
            const Text('Color de fondo'),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final c in kPalette)
                  GestureDetector(
                    onTap: () => setState(() => _color = c),
                    child: Container(
                      width: 32,
                      height: 32,
                      decoration: BoxDecoration(
                        color: Color(c),
                        shape: BoxShape.circle,
                        border: Border.all(
                          width: _color == c ? 3 : 1,
                          color: _color == c ? primary : Colors.black26,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 16),
            OptionChip(option: preview),
          ],
        ),
      ),
      actions: [
        if (widget.option != null)
          TextButton(
            onPressed: _delete,
            child: Text(
              'Eliminar',
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ),
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancelar'),
        ),
        FilledButton(onPressed: _save, child: const Text('Guardar')),
      ],
    );
  }
}
