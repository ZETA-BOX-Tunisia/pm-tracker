import type Database from 'better-sqlite3';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

export function applyMigrations(db: Database.Database): void {
  // Create meta table to track schema version
  db.exec(`
    CREATE TABLE IF NOT EXISTS _meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `);

  const row = db.prepare('SELECT value FROM _meta WHERE key = ?').get('schema_version') as
    | { value: string }
    | undefined;
  const currentVersion = row ? parseInt(row.value, 10) : 0;

  if (currentVersion < 1) {
    const schema = readFileSync(join(__dirname, 'schema.sql'), 'utf-8');
    db.exec(schema);
    db.prepare("INSERT OR REPLACE INTO _meta (key, value) VALUES ('schema_version', '1')").run();
  }
}
