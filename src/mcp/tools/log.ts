import { z } from 'zod';
import { randomUUID } from 'crypto';
import { getDB } from '../../db/store.js';

export const logSchema = {
  task_id: z.string(),
  type: z.enum(['checkpoint', 'decision', 'stuck', 'note']),
  content: z.string(),
  alternatives: z.array(z.string()).optional(),
  reasoning: z.string().optional(),
  tokens_wasted: z.number().optional(),
  create_warning: z.boolean().optional(),
  warning_scope: z.string().optional(),
  warning_severity: z.enum(['info', 'caution', 'danger']).default('caution')
};

interface TaskRow {
  status: string;
}

export function logTool() {
  return {
    name: 'log' as const,
    description: 'Log a checkpoint, decision, dead-end, or note during a task.',
    schema: logSchema,
    handler: async (params: {
      task_id: string;
      type: string;
      content: string;
      alternatives?: string[];
      reasoning?: string;
      tokens_wasted?: number;
      create_warning?: boolean;
      warning_scope?: string;
      warning_severity: string;
    }) => {
      try {
        const db = getDB();
        const task = db.prepare('SELECT status FROM tasks WHERE id = ?').get(params.task_id) as TaskRow | undefined;

        if (!task) {
          return {
            content: [{ type: 'text' as const, text: JSON.stringify({ error: `Task ${params.task_id} not found` }) }],
            isError: true
          };
        }
        if (task.status !== 'active') {
          return {
            content: [{ type: 'text' as const, text: JSON.stringify({ error: `Task is ${task.status}, must be active to log` }) }],
            isError: true
          };
        }

        const entryId = randomUUID();
        db.prepare(`
          INSERT INTO entries (id, task_id, type, content, alternatives, reasoning, tokens_wasted)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          entryId,
          params.task_id,
          params.type,
          params.content,
          params.alternatives ? JSON.stringify(params.alternatives) : null,
          params.reasoning ?? null,
          params.tokens_wasted ?? null
        );

        let warningId: string | undefined;
        if (params.create_warning === true && params.type === 'stuck') {
          if (!params.warning_scope) {
            return {
              content: [{ type: 'text' as const, text: JSON.stringify({ error: 'warning_scope required when create_warning is true' }) }],
              isError: true
            };
          }
          warningId = randomUUID();
          db.prepare(`
            INSERT INTO warnings (id, scope, warning, severity, source_task_id)
            VALUES (?, ?, ?, ?, ?)
          `).run(warningId, params.warning_scope, params.content, params.warning_severity, params.task_id);
        }

        db.prepare(`UPDATE tasks SET updated_at=datetime('now') WHERE id = ?`).run(params.task_id);

        const entry = db.prepare('SELECT created_at FROM entries WHERE id = ?').get(entryId) as { created_at: string };
        const result: Record<string, unknown> = {
          entry_id: entryId,
          type: params.type,
          created_at: entry.created_at
        };
        if (warningId) result['warning_id'] = warningId;

        return {
          content: [{ type: 'text' as const, text: JSON.stringify(result) }]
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
