import 'package:cloud_firestore/cloud_firestore.dart';

/// Subtarea ("paso") dentro de una tarea.
class SubTask {
  final String title;
  final bool done;

  const SubTask({required this.title, this.done = false});

  factory SubTask.fromMap(Map<String, dynamic> m) => SubTask(
        title: (m['title'] ?? '') as String,
        done: (m['done'] ?? false) as bool,
      );

  Map<String, dynamic> toMap() => {'title': title, 'done': done};

  SubTask copyWith({String? title, bool? done}) =>
      SubTask(title: title ?? this.title, done: done ?? this.done);
}

class Task {
  final String id;
  final String title;

  /// '' = sin proyecto
  final String projectId;

  /// '' = sin categoría / sin lugar
  final String categoryId;
  final String placeId;

  final bool done;
  final bool important;
  final DateTime? dueDate;

  /// Día (formato yyyy-MM-dd) en que se añadió a "Mi día"
  final String? myDay;
  final String notes;
  final List<SubTask> steps;
  final DateTime createdAt;

  /// Posición manual en las listas (menor = más arriba). Si es null se ordena
  /// por fecha de creación (las nuevas arriba).
  final double? order;

  const Task({
    required this.id,
    required this.title,
    this.projectId = '',
    this.categoryId = '',
    this.placeId = '',
    this.done = false,
    this.important = false,
    this.dueDate,
    this.myDay,
    this.notes = '',
    this.steps = const [],
    required this.createdAt,
    this.order,
  });

  /// Construye la tarea a partir de un mapa de Firestore (testeable sin Firebase).
  factory Task.fromMap(String id, Map<String, dynamic> d) {
    return Task(
      id: id,
      title: (d['title'] ?? '') as String,
      projectId: (d['projectId'] ?? '') as String,
      categoryId: (d['categoryId'] ?? '') as String,
      placeId: (d['placeId'] ?? '') as String,
      done: (d['done'] ?? false) as bool,
      important: (d['important'] ?? false) as bool,
      dueDate: (d['dueDate'] as Timestamp?)?.toDate(),
      myDay: d['myDay'] as String?,
      notes: (d['notes'] ?? '') as String,
      steps: ((d['steps'] as List?) ?? const [])
          .map((e) => SubTask.fromMap(Map<String, dynamic>.from(e as Map)))
          .toList(),
      createdAt: (d['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      order: (d['order'] as num?)?.toDouble(),
    );
  }

  factory Task.fromDoc(DocumentSnapshot<Map<String, dynamic>> doc) =>
      Task.fromMap(doc.id, doc.data() ?? const <String, dynamic>{});

  Map<String, dynamic> toMap() => {
        'title': title,
        'projectId': projectId,
        'categoryId': categoryId,
        'placeId': placeId,
        'done': done,
        'important': important,
        'dueDate': dueDate == null ? null : Timestamp.fromDate(dueDate!),
        'myDay': myDay,
        'notes': notes,
        'steps': steps.map((s) => s.toMap()).toList(),
        'createdAt': Timestamp.fromDate(createdAt),
        if (order != null) 'order': order,
      };

  Task copyWith({
    String? title,
    String? projectId,
    String? categoryId,
    String? placeId,
    bool? done,
    bool? important,
    DateTime? dueDate,
    bool clearDueDate = false,
    String? myDay,
    bool clearMyDay = false,
    String? notes,
    List<SubTask>? steps,
  }) =>
      Task(
        id: id,
        title: title ?? this.title,
        projectId: projectId ?? this.projectId,
        categoryId: categoryId ?? this.categoryId,
        placeId: placeId ?? this.placeId,
        done: done ?? this.done,
        important: important ?? this.important,
        dueDate: clearDueDate ? null : (dueDate ?? this.dueDate),
        myDay: clearMyDay ? null : (myDay ?? this.myDay),
        notes: notes ?? this.notes,
        steps: steps ?? this.steps,
        createdAt: createdAt,
        order: order,
      );

  /// Clave para ordenar: la posición manual o, si no hay, la fecha de
  /// creación (las más nuevas primero).
  double get sortKey => order ?? -createdAt.millisecondsSinceEpoch.toDouble();
}

/// Un proyecto agrupa tareas (como una lista).
class Project {
  final String id;
  final String name;
  final DateTime createdAt;

  const Project({
    required this.id,
    required this.name,
    required this.createdAt,
  });

  /// Construye el proyecto a partir de un mapa de Firestore.
  factory Project.fromMap(String id, Map<String, dynamic> d) {
    return Project(
      id: id,
      name: (d['name'] ?? '') as String,
      createdAt: (d['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
    );
  }

  factory Project.fromDoc(DocumentSnapshot<Map<String, dynamic>> doc) =>
      Project.fromMap(doc.id, doc.data() ?? const <String, dynamic>{});
}

/// Una opción seleccionable: categoría o lugar, con su color de fondo.
class OptionItem {
  final String id;

  /// 'category' o 'place'
  final String kind;
  final String name;

  /// Color de fondo en formato ARGB (ver kPalette en utils.dart)
  final int color;
  final DateTime createdAt;

  const OptionItem({
    required this.id,
    required this.kind,
    required this.name,
    required this.color,
    required this.createdAt,
  });

  /// Construye la opción a partir de un mapa de Firestore.
  factory OptionItem.fromMap(String id, Map<String, dynamic> d) {
    return OptionItem(
      id: id,
      kind: (d['kind'] ?? 'category') as String,
      name: (d['name'] ?? '') as String,
      color: (d['color'] ?? 0xFFE0E0E0) as int,
      createdAt: (d['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
    );
  }

  factory OptionItem.fromDoc(DocumentSnapshot<Map<String, dynamic>> doc) =>
      OptionItem.fromMap(doc.id, doc.data() ?? const <String, dynamic>{});
}

/// Busca una opción por id (devuelve null si el id está vacío o no existe).
OptionItem? findOption(List<OptionItem> list, String id) {
  if (id.isEmpty) return null;
  for (final o in list) {
    if (o.id == id) return o;
  }
  return null;
}
