/// Clave de día tipo "2026-12-11" (se usa para "Mi día").
String dayKey(DateTime d) =>
    '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// Fecha sin hora (en UTC para evitar problemas con el cambio de hora).
DateTime dateOnly(DateTime d) => DateTime.utc(d.year, d.month, d.day);

const _dias = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const _meses = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic'
];

String fmtDate(DateTime d) {
  final diff = dateOnly(d).difference(dateOnly(DateTime.now())).inDays;
  if (diff == 0) return 'Hoy';
  if (diff == 1) return 'Mañana';
  if (diff == -1) return 'Ayer';
  return '${_dias[d.weekday - 1]}, ${d.day} ${_meses[d.month - 1]}';
}

bool isOverdue(DateTime d) => dateOnly(d).isBefore(dateOnly(DateTime.now()));

/// Colores de fondo disponibles para las categorías y los lugares.
/// Para añadir o cambiar colores, edita esta lista (formato 0xFFRRGGBB).
const List<int> kPalette = [
  0xFFE0E0E0, // gris
  0xFFFFCDD2, // rojo
  0xFFFFE0B2, // naranja
  0xFFFFF59D, // amarillo
  0xFFC8E6C9, // verde
  0xFFB2EBF2, // turquesa
  0xFFBBDEFB, // azul
  0xFFD1C4E9, // morado
  0xFFF8BBD0, // rosa
  0xFFD7CCC8, // marrón
];

/// Minúsculas y sin tildes, para buscar sin importar acentos ("canción" = "cancion").
String norm(String s) {
  const from = 'áàäâéèëêíìïîóòöôúùüûñ';
  const to = 'aaaaeeeeiiiioooouuuun';
  final b = StringBuffer();
  for (final r in s.toLowerCase().runes) {
    final c = String.fromCharCode(r);
    final i = from.indexOf(c);
    b.write(i >= 0 ? to[i] : c);
  }
  return b.toString();
}
