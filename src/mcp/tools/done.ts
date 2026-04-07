import { z } from 'zod';
import { randomUUID } from 'crypto';
import { getDB } from '../../db/store.js';
import { tokensToUSD } from '../../utils/cost.js';
import type { Config } from '../../utils/config.js';

export const doneSchema = {
  task_id: z.string(),
  actual_tokens: z.number(),
  reflection: z.string(),
  files_touched: z.array(z.string()).optional(),
  warnings: z.array(z.object({
    scope: z.string(),
    warning: z.string(),
    severity: z.enum(['info', 'caution', 'danger']).default('caution')
  })).optional()
};

interface TaskRow {
  status: string;
  session_id: string;
  estimated_tokens: number | null;
  model: string | null;
}

export function doneTool(config: Config) {
  return {
    name: 'done' as const,
    description: 'Complete a task. Record actual tokens and a reflection for future self.',
    schema: doneSchema,
    handler: async (params: {
      task_id: string;
      actual_tokens: number;
      reflection: string;
      files_touched?: string[];
      warnings?: Array<{ scope: string; warning: string; severity: string }>;
    }) => {
      try {
        const db = getDB();
        const task = db.prepare('SELECT status, session_id, estimated_tokens, model FROM tasks WHERE id = ?').get(params.task_id) as TaskRow | undefined;

        if (!task) {
          return {
            content: [{ type: 'text' as const, text: JSON.stringify({ error: `Task ${params.task_id} not found` }) }],
            isError: true
          };
        }
        if (task.status === 'estimated') {
          return {
            content: [{ type: 'text' as const, text: JSON.stringify({ error: `Task is estimated, must call begin first` }) }],
            isError: true
          };
        }
        if (task.status !== 'active') {
          return {
            content: [{ type: 'text' as const, text: JSON.stringify({ error: `Task is ${task.status}, must be active to complete` }) }],
            isError: true
          };
        }

        const estimatedTokens = task.estimated_tokens ?? 0;
        const deltaTokens = params.actual_tokens - estimatedTokens;
        const deltaPercent = estimatedTokens > 0
          ? (deltaTokens / estimatedTokens) * 100
          : 0;
        const model = task.model ?? config.default_model;
        const actualCost = tokensToUSD(params.actual_tokens, model, config.model_pricing);
        const files = params.files_touched ?? [];

        db.prepare(`
          UPDATE tasks SET
            status='done', actual_tokens=?, delta_tokens=?, delta_percent=?,
            actual_cost_usd=?, reflection=?,
            files_touched=?,
            completed_at=datetime('now'), updated_at=datetime('now')
          WHERE id = ?
        `).run(
          params.actual_tokens,
          deltaTokens,
          deltaPercent,
          actualCost,
          params.reflection,
          JSON.stringify(files),
          params.task_id
        );

        // Record file history
        for (const filePath of files) {
          db.prepare(`
            INSERT INTO file_history (id, task_id, file_path, action)
            VALUES (?, ?, ?, 'modified')
          `).run(randomUUID(), params.task_id, filePath);
        }

        // Record warnings
        for (const w of params.warnings ?? []) {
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
        `).run(params.actual_tokens, actualCost, task.session_id);

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              task_id: params.task_id,
              actual_tokens: params.actual_tokens,
              estimated_tokens: estimatedTokens,
              delta_percent: Math.round(deltaPercent * 10) / 10,
              actual_cost_usd: actualCost,
              reflection: params.reflection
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
