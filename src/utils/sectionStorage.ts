const sections = new Set(['myday', 'important', 'tasks', 'done']);

export function isSection(value: string): boolean {
  return sections.has(value) || (value.startsWith('project:') && value.length > 8);
}

function storageKey(userId: string): string {
  return `max-tareas:section:${userId}`;
}

/** Si el navegador no permite almacenamiento, se abre Mi día. */
export function readSection(userId: string): string {
  try {
    const saved = window.localStorage.getItem(storageKey(userId));
    return saved && isSection(saved) ? saved : 'myday';
  } catch {
    return 'myday';
  }
}

export function saveSection(userId: string, section: string): void {
  if (!isSection(section)) return;
  try {
    window.localStorage.setItem(storageKey(userId), section);
  } catch {
    // La navegación sigue funcionando aunque el almacenamiento esté bloqueado.
  }
}
