/** Clave de día tipo "2026-12-11" (se usa para "Mi día"). */
export function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Fecha sin hora (en UTC para evitar problemas con el cambio de hora). */
export function dateOnly(d: Date): Date {
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
];

export function fmtDate(d: Date, now: Date = new Date()): string {
  const msPerDay = 86_400_000;
  const diff = Math.round(
    (dateOnly(d).getTime() - dateOnly(now).getTime()) / msPerDay,
  );
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Mañana';
  if (diff === -1) return 'Ayer';
  return `${DIAS[d.getDay()]}, ${d.getDate()} ${MESES[d.getMonth()]}`;
}

export function isOverdue(d: Date, now: Date = new Date()): boolean {
  return dateOnly(d).getTime() < dateOnly(now).getTime();
}

/**
 * Colores de fondo disponibles para categorías y lugares.
 * Se almacenan como enteros ARGB (0xFFRRGGBB) para conservar los colores de las opciones.
 */
export const kPalette: { argb: number; name: string }[] = [
  { argb: 0xffe0e0e0, name: 'Gris' },
  { argb: 0xffffcdd2, name: 'Rojo' },
  { argb: 0xffffe0b2, name: 'Naranja' },
  { argb: 0xfffff59d, name: 'Amarillo' },
  { argb: 0xffc8e6c9, name: 'Verde' },
  { argb: 0xffb2ebf2, name: 'Turquesa' },
  { argb: 0xffbbdefb, name: 'Azul' },
  { argb: 0xffd1c4e9, name: 'Morado' },
  { argb: 0xfff8bbd0, name: 'Rosa' },
  { argb: 0xffd7ccc8, name: 'Marrón' },
];

/** Convierte un entero ARGB (0xFFRRGGBB) a color CSS hex (#RRGGBB). */
export function argbToCss(argb: number): string {
  const rgb = argb & 0xffffff;
  return `#${rgb.toString(16).padStart(6, '0')}`;
}

/** Minúsculas y sin tildes, para buscar sin importar acentos ("canción" = "cancion"). */
export function norm(s: string): string {
  const from = 'áàäâéèëêíìïîóòöôúùüûñ';
  const to = 'aaaaeeeeiiiioooouuuun';
  let out = '';
  for (const ch of s.toLowerCase()) {
    const i = from.indexOf(ch);
    out += i >= 0 ? to[i] : ch;
  }
  return out;
}
