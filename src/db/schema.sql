CREATE TABLE IF NOT EXISTS sessions (
  id              TEXT PRIMARY KEY,
  project         TEXT NOT NULL,
  started_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  ended_at        DATETIME,
  total_tokens    INTEGER DEFAULT 0,
  total_cost_usd  REAL DEFAULT 0,
  model           TEXT,
  updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tasks (
  id                  TEXT PRIMARY KEY,
  session_id          TEXT REFERENCES sessions(id),
  name                TEXT NOT NULL,
  description         TEXT,
  category            TEXT CHECK(category IN
    ('feature','fix','refactor','test','docs','debug','explore')),
  status              TEXT DEFAULT 'estimated' CHECK(status IN
    ('estimated','active','done','abandoned')),
  estimated_tokens    INTEGER,
  actual_tokens       INTEGER,
  delta_tokens        INTEGER,
  delta_percent       REAL,
  estimated_cost_usd  REAL,
  actual_cost_usd     REAL,
  model               TEXT,
  confidence          TEXT DEFAULT 'medium' CHECK(confidence IN
    ('low','medium','high')),
  reflection          TEXT,
  tags                TEXT,
  files_touched       TEXT,
  abort_reason        TEXT,
  estimated_at        DATETIME DEFAULT CURRENT_TIMESTAMP,
  started_at          DATETIME,
  completed_at        DATETIME,
  updated_at          DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS entries (
  id              TEXT PRIMARY KEY,
  task_id         TEXT REFERENCES tasks(id),
  type            TEXT NOT NULL CHECK(type IN
    ('checkpoint','decision','stuck','note')),
  content         TEXT NOT NULL,
  alternatives    TEXT,
  reasoning       TEXT,
  tokens_wasted   INTEGER,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS file_history (
  id              TEXT PRIMARY KEY,
  task_id         TEXT REFERENCES tasks(id),
  file_path       TEXT NOT NULL,
  action          TEXT DEFAULT 'modified' CHECK(action IN
    ('created','modified','deleted','read')),
  summary         TEXT,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS warnings (
  id              TEXT PRIMARY KEY,
  scope           TEXT NOT NULL,
  warning         TEXT NOT NULL,
  severity        TEXT DEFAULT 'caution' CHECK(severity IN
    ('info','caution','danger')),
  source_task_id  TEXT REFERENCES tasks(id),
  active          INTEGER DEFAULT 1,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tasks_session ON tasks(session_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_category ON tasks(category);
CREATE INDEX IF NOT EXISTS idx_entries_task ON entries(task_id);
CREATE INDEX IF NOT EXISTS idx_entries_type ON entries(type);
CREATE INDEX IF NOT EXISTS idx_file_history_path ON file_history(file_path);
CREATE INDEX IF NOT EXISTS idx_file_history_task ON file_history(task_id);
CREATE INDEX IF NOT EXISTS idx_warnings_scope ON warnings(scope);
CREATE INDEX IF NOT EXISTS idx_warnings_active ON warnings(active);
