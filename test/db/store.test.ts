import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { initDB, getDB, closeDB } from '../../src/db/store.js';

describe('store', () => {
  beforeEach(() => {
    initDB(':memory:');
  });

  afterEach(() => {
    closeDB();
  });

  it('creates an in-memory database', () => {
    const db = getDB();
    expect(db).toBeDefined();
  });

  it('creates all 5 required tables', () => {
    const db = getDB();
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_meta'")
      .all() as { name: string }[];
    const names = tables.map(t => t.name).sort();
    expect(names).toEqual(['entries', 'file_history', 'sessions', 'tasks', 'warnings'].sort());
  });

  it('enables WAL mode on file-based database', () => {
    closeDB();
    const dir = mkdtempSync(join(tmpdir(), 'pm-tracker-test-'));
    try {
      const fileDb = initDB(join(dir, 'test.db'));
      const row = fileDb.pragma('journal_mode') as { journal_mode: string }[];
      expect(row[0]!.journal_mode).toBe('wal');
    } finally {
      closeDB();
      rmSync(dir, { recursive: true });
      // Re-init in-memory for afterEach cleanup
      initDB(':memory:');
    }
  });

  it('throws if getDB called before initDB', () => {
    closeDB();
    expect(() => getDB()).toThrow('Database not initialized');
  });

  it('closeDB is idempotent', () => {
    closeDB();
    expect(() => closeDB()).not.toThrow();
  });
});
