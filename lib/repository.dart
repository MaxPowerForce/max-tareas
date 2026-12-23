import 'package:cloud_firestore/cloud_firestore.dart';

import 'models.dart';

/// Todo el acceso a Firestore está aquí.
/// Estructura: users/{uid}/tasks, users/{uid}/projects y users/{uid}/options
class Repository {
  Repository(this.uid);

  final String uid;
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  CollectionReference<Map<String, dynamic>> _col(String name) =>
      _db.collection('users').doc(uid).collection(name);

  CollectionReference<Map<String, dynamic>> get _tasks => _col('tasks');
  CollectionReference<Map<String, dynamic>> get _projects => _col('projects');
  CollectionReference<Map<String, dynamic>> get _options => _col('options');

  // ------------------------------------------------------------- lecturas

  Stream<List<Task>> watchTasks() => _tasks.snapshots().map((s) {
        final list = s.docs.map(Task.fromDoc).toList();
        list.sort((a, b) => a.sortKey.compareTo(b.sortKey));
        return list;
      });

  Stream<List<Project>> watchProjects() => _projects
      .orderBy('createdAt')
      .snapshots()
      .map((s) => s.docs.map(Project.fromDoc).toList());

  Stream<List<OptionItem>> watchOptions() => _options
      .orderBy('createdAt')
      .snapshots()
      .map((s) => s.docs.map(OptionItem.fromDoc).toList());

  // --------------------------------------------------------------- tareas
  // No usamos "await" en las escrituras: Firestore las aplica en local al
  // instante y las sube cuando hay conexión.

  void addTask(Task t) {
    _tasks.add(t.toMap()).ignore();
  }

  /// Guarda los campos editables de la tarea. No toca 'order' ni 'createdAt'
  /// para no pisar un reordenamiento hecho desde otra pantalla o dispositivo.
  Future<void> updateTask(Task t) {
    final data = t.toMap()
      ..remove('order')
      ..remove('createdAt');
    return _tasks.doc(t.id).update(data);
  }

  Future<void> patchTask(String id, Map<String, dynamic> data) =>
      _tasks.doc(id).update(data);

  Future<void> deleteTask(String id) => _tasks.doc(id).delete();

  // ------------------------------------------------------------ proyectos

  String addProject(String name) {
    final ref = _projects.doc();
    ref.set({'name': name, 'createdAt': Timestamp.now()}).ignore();
    return ref.id;
  }

  Future<void> renameProject(String id, String name) =>
      _projects.doc(id).update({'name': name});

  /// Borra el proyecto. Sus tareas NO se borran: se quedan sin proyecto.
  Future<void> deleteProject(String id) async {
    final snap = await _tasks.where('projectId', isEqualTo: id).get();
    final batch = _db.batch();
    for (final d in snap.docs) {
      batch.update(d.reference, {'projectId': ''});
    }
    batch.delete(_projects.doc(id));
    await batch.commit();
  }

  // ------------------------------------------------- categorías y lugares

  /// Crea una opción y devuelve su id.
  String addOption(String kind, String name, int color) {
    final ref = _options.doc();
    ref.set({
      'kind': kind,
      'name': name,
      'color': color,
      'createdAt': Timestamp.now(),
    }).ignore();
    return ref.id;
  }

  Future<void> updateOption(String id, String name, int color) =>
      _options.doc(id).update({'name': name, 'color': color});

  /// Borra la opción y la quita de las tareas que la usaban.
  Future<void> deleteOption(OptionItem o) async {
    final field = o.kind == 'category' ? 'categoryId' : 'placeId';
    final snap = await _tasks.where(field, isEqualTo: o.id).get();
    final batch = _db.batch();
    for (final d in snap.docs) {
      batch.update(d.reference, {field: ''});
    }
    batch.delete(_options.doc(o.id));
    await batch.commit();
  }
}
