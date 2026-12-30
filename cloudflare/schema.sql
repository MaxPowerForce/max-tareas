CREATE TABLE IF NOT EXISTS records (
  kind TEXT NOT NULL CHECK (kind IN ('tasks', 'projects', 'options', 'syncState')),
  id TEXT NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data)),
  PRIMARY KEY (kind, id)
);
CREATE TABLE IF NOT EXISTS sync_lock (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  owner TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_runs (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  summary TEXT CHECK (summary IS NULL OR json_valid(summary))
);
CREATE TABLE IF NOT EXISTS sync_checkpoint (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  source_id TEXT NOT NULL,
  last_success_ms INTEGER NOT NULL,
  last_full_ms INTEGER NOT NULL,
  context_signature TEXT NOT NULL,
  running INTEGER NOT NULL CHECK (running IN (0, 1))
);
