import { z } from 'zod';
import { randomUUID } from 'crypto';
import { getDB } from '../../db/store.js';
import { tokensToUSD } from '../../utils/cost.js';
import type { Config } from '../../utils/config.js';

export const abortSchema = {
  task_id: z.string(),
  reason: z.string(),
  tokens_burned: z.number(),
  warnings: z.array(z.object({
    scope: z.string(),
    warning: z.string(),
    severity: z.enum(['info', 'caution', 'danger']).default('caution')
  })).optional()
};

interface TaskRow {
  status: string;
  session_id: string;
  model: string | null;
}

export function abortTool(config: Config) {
  return {
    name: 'abort' as const,
    description: 'Abandon a task. Record tokens burned and create warnings from failure.',
    schema: abortSchema,
    handler: async (params: {
      task_id: string;
      reason: string;
      tokens_burned: number;
      warnings?: Array<{ scope: string; warning: string; severity: string }>;
    }) => {
      try {
        const db = getDB();
        const task = db.prepare('SELECT status, session_id, model FROM tasks WHERE id = ?').get(params.task_id) as TaskRow | undefined;

        if (!task) {
          return {
            content: [{ type: 'text' as const, text: JSON.stringify({ error: `Task ${params.task_id} not found` }) }],
            isError: true
          };
        }
        if (task.status !== 'estimated' && task.status !== 'active') {
          return {
            content: [{ type: 'text' as const, text: JSON.stringify({ error: `Task is ${task.status}, can only abort estimated or active tasks` }) }],
            isError: true
          };
        }

        const model = task.model ?? config.default_model;
        const costBurned = tokensToUSD(params.tokens_burned, model, config.model_pricing);

        db.prepare(`
          UPDATE tasks SET
            status='abandoned', actual_tokens=?,
            abort_reason=?, actual_cost_usd=?,
            completed_at=datetime('now'), updated_at=datetime('now')
          WHERE id = ?
        `).run(params.tokens_burned, params.reason, costBurned, params.task_id);

        const warningsList = params.warnings ?? [];
        for (const w of warningsList) {
          db.prepare(`
            INSERT INTO warnings (id, scope, warning, severity, source_task_id)
            VALUES (?, ?, ?, ?, ?)
          `).run(randomUUID(), w.scope, w.warning, w.severity, params.task_id);
        }

        // Update session totals
        db.prepare(`
          UPDATE sessions SET
            total_tokens = total_tokens + ?,
            total_cost_usd = total_cost_usd + ?,
            updated_at = datetime('now')
          WHERE id = ?
        `).run(params.tokens_burned, costBurned, task.session_id);

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              task_id: params.task_id,
              tokens_burned: params.tokens_burned,
              cost_burned_usd: costBurned,
              warnings_created: warningsList.length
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
