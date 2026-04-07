import { z } from 'zod';
import { getDB } from '../../db/store.js';

export const preflightSchema = {
  intent: z.string(),
  files: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  detail: z.enum(['summary', 'full']).default('summary')
};

interface WarningRow {
  id: string;
  warning: string;
  severity: string;
}

interface FileHistoryRow {
  task_count: number;
  last_touched: string | null;
}

interface TaskRow {
  id: string;
  name: string;
  reflection: string | null;
  actual_tokens: number | null;
  tags: string | null;
  description: string | null;
  completed_at: string | null;
}

interface AreaWarningRow {
  warning: string;
  severity: string;
  source_task_id: string | null;
  created_at: string;
}

interface SimilarTaskRow extends TaskRow {
  delta_percent: number | null;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was',
  'have', 'will', 'not', 'but', 'had', 'has', 'been', 'were', 'they',
  'their', 'what', 'when', 'where', 'which', 'who', 'how'
]);

function extractKeywords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/\W+/)
    .filter(w => w.length > 3 && !STOPWORDS.has(w));
}

function relativeTime(dt: string | null): string {
  if (!dt) return 'never';
  const diff = Date.now() - new Date(dt).getTime();
  const days = Math.floor(diff / 86400000);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days}d ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

export function preflightTool() {
  return {
    name: 'preflight' as const,
    description: 'Check context before making changes. Returns warnings, similar past tasks, and suggested estimates.',
    schema: preflightSchema,
    handler: async (params: {
      intent: string;
      files?: string[];
      tags?: string[];
      detail: string;
    }) => {
      try {
        const db = getDB();
        const files = params.files ?? [];
        const tags = params.tags ?? [];
        const isFull = params.detail === 'full';

        // 1. File context
        const fileContext: Record<string, unknown> = {};
        for (const filePath of files) {
          const hist = db.prepare(`
            SELECT COUNT(*) as task_count, MAX(created_at) as last_touched
            FROM file_history WHERE file_path = ?
          `).get(filePath) as FileHistoryRow;

          const fileWarnings = db.prepare(`
            SELECT id, warning, severity FROM warnings
            WHERE scope = ? AND active = 1 ORDER BY severity DESC
          `).all(filePath) as WarningRow[];

          if (isFull) {
            const recentTasks = db.prepare(`
              SELECT t.name, t.reflection, t.actual_tokens FROM tasks t
              JOIN file_history fh ON t.id = fh.task_id
              WHERE fh.file_path = ? ORDER BY t.completed_at DESC LIMIT 3
            `).all(filePath) as { name: string; reflection: string | null; actual_tokens: number | null }[];

            fileContext[filePath] = {
              tasks: hist.task_count,
              last_touched: hist.last_touched,
              warnings: fileWarnings.map(w => ({ id: w.id, text: w.warning, severity: w.severity })),
              recent_tasks: recentTasks
            };
          } else {
            fileContext[filePath] = {
              tasks: hist.task_count,
              last_touched: hist.last_touched,
              warnings: fileWarnings.length,
              top_warning: fileWarnings[0]?.warning ?? null
            };
          }
        }

        // 2. Area warnings (by tag)
        const areaWarnings: string[] = [];
        for (const tag of tags) {
          const warns = db.prepare(`
            SELECT w.warning, w.severity, w.source_task_id, w.created_at
            FROM warnings w WHERE w.scope = ? AND w.active = 1
          `).all(tag) as AreaWarningRow[];
          for (const w of warns) {
            const taskName = w.source_task_id
              ? (db.prepare('SELECT name FROM tasks WHERE id = ?').get(w.source_task_id) as { name: string } | undefined)?.name ?? 'unknown task'
              : 'unknown task';
            areaWarnings.push(`${w.severity === 'danger' ? '🚨' : '⚠'} ${w.warning} (from ${taskName}, ${relativeTime(w.created_at)})`);
          }
        }

        // 3. Similar tasks by keyword scoring
        const keywords = extractKeywords(params.intent);
        const taskScores = new Map<string, { task: SimilarTaskRow; score: number }>();

        for (const kw of keywords) {
          const matches = db.prepare(`
            SELECT id, name, description, tags, reflection, actual_tokens, delta_percent, completed_at
            FROM tasks WHERE status IN ('done', 'abandoned')
            AND (name LIKE ? OR tags LIKE ? OR description LIKE ?)
          `).all(`%${kw}%`, `%${kw}%`, `%${kw}%`) as SimilarTaskRow[];

          for (const t of matches) {
            const entry = taskScores.get(t.id);
            if (entry) {
              entry.score += 1;
            } else {
              taskScores.set(t.id, { task: t, score: 1 });
            }
          }
        }

        const sortedTasks = Array.from(taskScores.values())
          .sort((a, b) => b.score - a.score || new Date(b.task.completed_at ?? 0).getTime() - new Date(a.task.completed_at ?? 0).getTime())
          .slice(0, 5);

        const tokenCounts = sortedTasks
          .map(e => e.task.actual_tokens)
          .filter((t): t is number => t != null);
        const avgActualTokens = tokenCounts.length > 0
          ? Math.round(tokenCounts.reduce((a, b) => a + b, 0) / tokenCounts.length)
          : null;

        const errorPcts = sortedTasks
          .map(e => e.task.delta_percent)
          .filter((p): p is number => p != null)
          .map(p => Math.abs(p));
        const avgOverrun = errorPcts.length > 0
          ? Math.round(errorPcts.reduce((a, b) => a + b, 0) / errorPcts.length)
          : 0;

        const closestReflection = sortedTasks[0]?.task.reflection ?? null;
        const suggestedEstimate = tokenCounts.length >= 2
          ? Math.round(avgActualTokens! / 1000) * 1000
          : null;

        // 4. Flags
        const flags: string[] = [];
        const allWarningCount = Object.values(fileContext).reduce<number>((sum, fc) => {
          if (typeof fc === 'object' && fc !== null && 'warnings' in fc) {
            const w = (fc as { warnings: unknown }).warnings;
            return sum + (typeof w === 'number' ? w : (Array.isArray(w) ? (w as unknown[]).length : 0));
          }
          return sum;
        }, 0) + areaWarnings.length;
        if (allWarningCount > 0) flags.push('has_warnings');
        if (Object.values(fileContext).some(fc => (fc as { tasks: number }).tasks > 0)) flags.push('history_available');
        if (avgOverrun > 30) flags.push('high_overrun_history');

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              files: fileContext,
              area_warnings: areaWarnings,
              similar_tasks: {
                count: sortedTasks.length,
                avg_actual_tokens: avgActualTokens,
                avg_overrun_percent: avgOverrun,
                closest_reflection: closestReflection
              },
              suggested_estimate: suggestedEstimate,
              flags,
              data_note: 'Token counts are AI-estimated'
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
