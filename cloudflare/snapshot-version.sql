-- Versión de los datos visibles. Los vínculos de Notion no afectan a la interfaz.
CREATE TABLE IF NOT EXISTS snapshot_version (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  token TEXT NOT NULL
);
INSERT OR IGNORE INTO snapshot_version (id, token) VALUES (1, lower(hex(randomblob(16))));
CREATE TRIGGER IF NOT EXISTS snapshot_records_insert AFTER INSERT ON records
WHEN NEW.kind IN ('tasks', 'projects', 'options')
BEGIN
  UPDATE snapshot_version SET token = lower(hex(randomblob(16))) WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS snapshot_records_delete AFTER DELETE ON records
WHEN OLD.kind IN ('tasks', 'projects', 'options')
BEGIN
  UPDATE snapshot_version SET token = lower(hex(randomblob(16))) WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS snapshot_records_update AFTER UPDATE ON records
WHEN (OLD.kind IN ('tasks', 'projects', 'options') OR NEW.kind IN ('tasks', 'projects', 'options'))
  AND (OLD.kind != NEW.kind OR OLD.id != NEW.id OR OLD.data != NEW.data)
BEGIN
  UPDATE snapshot_version SET token = lower(hex(randomblob(16))) WHERE id = 1;
END;
