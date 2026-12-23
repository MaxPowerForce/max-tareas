import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:todo_app/models.dart';

void main() {
  final created = DateTime(2026, 12, 1, 10, 30);

  group('SubTask', () {
    test('fromMap tolera campos ausentes', () {
      final s = SubTask.fromMap(const {});
      expect(s.title, '');
      expect(s.done, isFalse);
    });

    test('fromMap lee título y estado', () {
      final s = SubTask.fromMap({'title': 'Pagar', 'done': true});
      expect(s.title, 'Pagar');
      expect(s.done, isTrue);
    });

    test('copyWith cambia solo lo indicado', () {
      const s = SubTask(title: 'Paso', done: false);
      expect(s.copyWith(done: true).title, 'Paso');
      expect(s.copyWith(done: true).done, isTrue);
      expect(s.copyWith(title: 'Otro').done, isFalse);
      expect(s.copyWith(title: 'Otro').title, 'Otro');
    });

    test('toMap conserva título y estado', () {
      const s = SubTask(title: 'Paso', done: true);
      expect(s.toMap(), {'title': 'Paso', 'done': true});
    });
  });

  group('Task', () {
    test('fromMap tolera un documento sin campos', () {
      final t = Task.fromMap('t1', const <String, dynamic>{});
      expect(t.id, 't1');
      expect(t.title, '');
      expect(t.projectId, '');
      expect(t.categoryId, '');
      expect(t.placeId, '');
      expect(t.done, isFalse);
      expect(t.important, isFalse);
      expect(t.dueDate, isNull);
      expect(t.myDay, isNull);
      expect(t.notes, '');
      expect(t.steps, isEmpty);
      expect(t.createdAt, isA<DateTime>());
      expect(t.order, isNull);
    });

    test('fromMap lee todos los campos, pasos y fechas', () {
      final due = DateTime(2026, 12, 24);
      final t = Task.fromMap('t2', {
        'title': 'Comprar pan',
        'projectId': 'p1',
        'categoryId': 'c1',
        'placeId': 'l1',
        'done': true,
        'important': true,
        'dueDate': Timestamp.fromDate(due),
        'myDay': '2026-12-23',
        'notes': 'nota',
        'steps': [
          {'title': 'Ir a la panadería', 'done': false},
          {'title': 'Pagar', 'done': true},
        ],
        'createdAt': Timestamp.fromDate(created),
        'order': 3,
      });
      expect(t.title, 'Comprar pan');
      expect(t.projectId, 'p1');
      expect(t.categoryId, 'c1');
      expect(t.placeId, 'l1');
      expect(t.done, isTrue);
      expect(t.important, isTrue);
      expect(t.dueDate, due);
      expect(t.myDay, '2026-12-23');
      expect(t.notes, 'nota');
      expect(t.steps.map((s) => s.title), ['Ir a la panadería', 'Pagar']);
      expect(t.steps.last.done, isTrue);
      expect(t.createdAt, created);
      expect(t.order, 3.0);
    });

    test('copyWith respeta valores y permite limpiar dueDate y myDay', () {
      final t = Task(
        id: 't',
        title: 'T',
        dueDate: created,
        myDay: '2026-12-23',
        createdAt: created,
      );
      final changed = t.copyWith(done: true, notes: 'nueva');
      expect(changed.title, 'T');
      expect(changed.done, isTrue);
      expect(changed.notes, 'nueva');
      expect(changed.dueDate, created);
      expect(changed.myDay, '2026-12-23');

      final cleared = t.copyWith(clearDueDate: true, clearMyDay: true);
      expect(cleared.dueDate, isNull);
      expect(cleared.myDay, isNull);
    });

    test('sortKey usa order si existe y createdAt invertido si no', () {
      final withOrder =
          Task(id: 'a', title: 'A', createdAt: created, order: 2.5);
      expect(withOrder.sortKey, 2.5);
      expect(withOrder.copyWith(done: true).order, 2.5);

      final noOrder = Task(id: 'b', title: 'B', createdAt: created);
      expect(noOrder.sortKey, -created.millisecondsSinceEpoch.toDouble());
    });

    test('toMap convierte fechas a Timestamp y omite order nulo', () {
      final t = Task(
        id: 'x',
        title: 'T',
        notes: 'n',
        dueDate: created,
        createdAt: created,
        steps: const [SubTask(title: 'Paso')],
      );
      final map = t.toMap();
      expect(map['title'], 'T');
      expect(map['createdAt'], Timestamp.fromDate(created));
      expect(map['dueDate'], Timestamp.fromDate(created));
      expect(map['steps'], [
        {'title': 'Paso', 'done': false},
      ]);
      expect(map.containsKey('order'), isFalse);

      final withOrder =
          Task(id: 'y', title: 'Y', createdAt: created, order: 1.5);
      expect(withOrder.toMap()['order'], 1.5);
    });
  });

  group('Project', () {
    test('fromMap tolera campos ausentes', () {
      final p = Project.fromMap('p1', const <String, dynamic>{});
      expect(p.id, 'p1');
      expect(p.name, '');
      expect(p.createdAt, isA<DateTime>());
    });

    test('fromMap lee nombre y fecha de creación', () {
      final p = Project.fromMap('p1', {
        'name': 'Casa',
        'createdAt': Timestamp.fromDate(created),
      });
      expect(p.id, 'p1');
      expect(p.name, 'Casa');
      expect(p.createdAt, created);
    });
  });

  group('OptionItem', () {
    test('fromMap tolera campos ausentes y usa color por defecto', () {
      final o = OptionItem.fromMap('o1', const <String, dynamic>{});
      expect(o.id, 'o1');
      expect(o.kind, 'category');
      expect(o.name, '');
      expect(o.color, 0xFFE0E0E0);
      expect(o.createdAt, isA<DateTime>());
    });
  });

  group('findOption', () {
    final options = [
      OptionItem(
        id: 'c1',
        kind: 'category',
        name: 'Casa',
        color: 0xFFE0E0E0,
        createdAt: DateTime(2026),
      ),
    ];

    test('devuelve null si el id está vacío', () {
      expect(findOption(options, ''), isNull);
    });

    test('devuelve null si no existe', () {
      expect(findOption(options, 'x'), isNull);
    });

    test('devuelve la opción si existe', () {
      expect(findOption(options, 'c1')?.name, 'Casa');
    });
  });
}
