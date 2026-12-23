import 'package:flutter_test/flutter_test.dart';
import 'package:todo_app/utils.dart';

void main() {
  group('dayKey', () {
    test('da formato yyyy-MM-dd con ceros a la izquierda', () {
      expect(dayKey(DateTime(2026, 1, 5)), '2026-01-05');
      expect(dayKey(DateTime(2026, 12, 23)), '2026-12-23');
    });
  });

  group('dateOnly', () {
    test('conserva solo año, mes y día en UTC', () {
      final d = dateOnly(DateTime(2026, 12, 23, 18, 45, 30));
      expect(d, DateTime.utc(2026, 12, 23));
      expect(d.isUtc, isTrue);
    });
  });

  group('fmtDate', () {
    test('formatea fechas lejanas como día de la semana, día y mes', () {
      expect(fmtDate(DateTime(2000, 1, 3)), 'lun, 3 ene');
      expect(fmtDate(DateTime(2024, 2, 29)), 'jue, 29 feb');
    });
  });

  group('isOverdue', () {
    test('detecta fechas pasadas y futuras', () {
      expect(isOverdue(DateTime(2000, 1, 1)), isTrue);
      expect(isOverdue(DateTime(2999, 1, 1)), isFalse);
    });
  });

  group('norm', () {
    test('pasa a minúsculas y quita tildes y eñes', () {
      expect(norm('Canción ÁRBOL Ñoño'), 'cancion arbol nono');
    });

    test('deja igual el texto vacío', () {
      expect(norm(''), '');
    });
  });
}
