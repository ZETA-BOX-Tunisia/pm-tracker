import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { initDB, getDB, closeDB } from '../../src/db/store.js';
import { applyMigrations } from '../../src/db/migrations.js';

describe('migrations', () => {
  beforeEach(() => {
    initDB(':memory:');
  });

  afterEach(() => {
    closeDB();
  });

  it('sets schema_version to 1 after first run', () => {
    const db = getDB();
    const row = db.prepare("SELECT value FROM _meta WHERE key = 'schema_version'").get() as
      | { value: string }
      | undefined;
    expect(row?.value).toBe('1');
  });

  it('is idempotent — running twice does not throw', () => {
    const db = getDB();
    expect(() => applyMigrations(db)).not.toThrow();
  });

  it('does not duplicate tables on second run', () => {
    const db = getDB();
    applyMigrations(db);
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_meta'")
      .all() as { name: string }[];
    const names = tables.map(t => t.name).sort();
    expect(names).toEqual(['entries', 'file_history', 'sessions', 'tasks', 'warnings'].sort());
  });

  it('creates all expected indexes', () => {
    const db = getDB();
    const indexes = db
      .prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_%'")
      .all() as { name: string }[];
    const names = indexes.map(i => i.name).sort();
    expect(names).toContain('idx_tasks_session');
    expect(names).toContain('idx_warnings_active');
    expect(names).toContain('idx_entries_task');
  });
});
