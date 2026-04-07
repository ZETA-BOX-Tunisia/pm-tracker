import { z } from 'zod';
import { getDB } from '../../db/store.js';

export const beginSchema = {
  task_id: z.string()
};

interface TaskRow {
  status: string;
  session_id: string;
}

export function beginTool(sessionId: string) {
  return {
    name: 'begin' as const,
    description: 'Mark a task as started. Call after estimate.',
    schema: beginSchema,
    handler: async (params: { task_id: string }) => {
      try {
        const db = getDB();
        const task = db.prepare('SELECT status, session_id FROM tasks WHERE id = ?').get(params.task_id) as TaskRow | undefined;

        if (!task) {
          return {
            content: [{ type: 'text' as const, text: JSON.stringify({ error: `Task ${params.task_id} not found` }) }],
            isError: true
          };
        }
        if (task.status !== 'estimated') {
          return {
            content: [{ type: 'text' as const, text: JSON.stringify({ error: `Task is ${task.status}, expected estimated` }) }],
            isError: true
          };
        }

        db.prepare(`
          UPDATE tasks SET status='active', started_at=datetime('now'),
            updated_at=datetime('now') WHERE id = ?
        `).run(params.task_id);

        const updated = db.prepare('SELECT started_at FROM tasks WHERE id = ?').get(params.task_id) as { started_at: string };

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              task_id: params.task_id,
              started_at: updated.started_at,
              session_id: sessionId
            })
          }]
        };
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: JSON.stringify({ error: String(err) }) }],
          isError: true
        };
      }
    }
  };
}
