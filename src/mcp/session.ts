import { randomUUID } from 'crypto';
import { getDB } from '../db/store.js';
import type { Config } from '../utils/config.js';

export function initSession(config: Pick<Config, 'project' | 'default_model'>): string {
  const db = getDB();

  // Close sessions orphaned by crashes (no ended_at, older than 4 hours)
  db.prepare(`
    UPDATE sessions
    SET ended_at = datetime('now'), updated_at = datetime('now')
    WHERE ended_at IS NULL
      AND started_at < datetime('now', '-4 hours')
  `).run();

  const sessionId = randomUUID();
  db.prepare(`
    INSERT INTO sessions (id, project, model)
    VALUES (?, ?, ?)
  `).run(sessionId, config.project, config.default_model);

  return sessionId;
}

export function closeSession(sessionId: string): void {
  const db = getDB();
  db.prepare(`
    UPDATE sessions SET
      ended_at = datetime('now'),
      total_tokens = COALESCE(
        (SELECT SUM(actual_tokens) FROM tasks WHERE session_id = ?), 0),
      total_cost_usd = COALESCE(
        (SELECT SUM(actual_cost_usd) FROM tasks WHERE session_id = ?), 0),
      updated_at = datetime('now')
    WHERE id = ?
  `).run(sessionId, sessionId, sessionId);
}
