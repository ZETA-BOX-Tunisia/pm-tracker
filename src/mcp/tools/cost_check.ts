import { z } from 'zod';
import { getDB } from '../../db/store.js';

export const costCheckSchema = {
  period: z.enum(['today', 'week', 'month', 'all'])
};

interface StatsRow {
  tasks_completed: number;
  total_tokens: number;
  total_cost_usd: number;
  avg_tokens_per_task: number;
  avg_error: number;
}

interface CategoryRow {
  category: string;
  cat_tokens: number;
}

function dateFilter(period: string): string | null {
  switch (period) {
    case 'today': return "datetime('now', 'start of day')";
    case 'week': return "datetime('now', '-7 days')";
    case 'month': return "datetime('now', '-30 days')";
    default: return null;
  }
}

function previousDateFilter(period: string): { start: string; end: string } | null {
  switch (period) {
    case 'today':
      return { start: "datetime('now', '-1 days', 'start of day')", end: "datetime('now', 'start of day')" };
    case 'week':
      return { start: "datetime('now', '-14 days')", end: "datetime('now', '-7 days')" };
    case 'month':
      return { start: "datetime('now', '-60 days')", end: "datetime('now', '-30 days')" };
    default:
      return null;
  }
}

export function costCheckTool() {
  return {
    name: 'cost_check' as const,
    description: 'Get spending summary for a time period.',
    schema: costCheckSchema,
    handler: async (params: { period: string }) => {
      try {
        const db = getDB();
        const start = dateFilter(params.period);
        const whereClause = start
          ? `WHERE status IN ('done','abandoned') AND completed_at >= ${start} AND actual_tokens IS NOT NULL`
          : `WHERE status IN ('done','abandoned') AND actual_tokens IS NOT NULL`;

        const stats = db.prepare(`
          SELECT
            COUNT(*) as tasks_completed,
            COALESCE(SUM(actual_tokens), 0) as total_tokens,
            COALESCE(SUM(actual_cost_usd), 0) as total_cost_usd,
            COALESCE(AVG(actual_tokens), 0) as avg_tokens_per_task,
            COALESCE(AVG(ABS(delta_percent)), 0) as avg_error
          FROM tasks ${whereClause}
        `).get() as StatsRow;

        const accuracy = Math.round(100 * (1 / (1 + stats.avg_error / 100)) * 10) / 10;

        // Top category
        const topCat = db.prepare(`
          SELECT category, SUM(actual_tokens) as cat_tokens
          FROM tasks ${whereClause}
          GROUP BY category ORDER BY cat_tokens DESC LIMIT 1
        `).get() as CategoryRow | undefined;

        const topCategory = topCat
          ? {
              name: topCat.category,
              tokens: topCat.cat_tokens,
              percent: stats.total_tokens > 0
                ? Math.round((topCat.cat_tokens / stats.total_tokens) * 100)
                : 0
            }
          : null;

        // Previous period comparison
        let comparisonToPreviousPeriod: string | null = null;
        const prevFilter = previousDateFilter(params.period);
        if (prevFilter) {
          const prevWhere = `WHERE status IN ('done','abandoned') AND completed_at >= ${prevFilter.start} AND completed_at < ${prevFilter.end} AND actual_tokens IS NOT NULL`;
          const prev = db.prepare(`
            SELECT COALESCE(SUM(actual_tokens), 0) as total_tokens FROM tasks ${prevWhere}
          `).get() as { total_tokens: number };

          if (stats.total_tokens > 0 && prev.total_tokens > 0) {
            const change = Math.round(((stats.total_tokens - prev.total_tokens) / prev.total_tokens) * 100);
            comparisonToPreviousPeriod = change >= 0 ? `+${change}%` : `${change}%`;
          }
        }

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              period: params.period,
              total_tokens: stats.total_tokens,
              total_cost_usd: Math.round(stats.total_cost_usd * 1000000) / 1000000,
              tasks_completed: stats.tasks_completed,
              avg_tokens_per_task: Math.round(stats.avg_tokens_per_task),
              estimation_accuracy_percent: accuracy,
              avg_estimation_error_percent: Math.round(stats.avg_error * 10) / 10,
              top_category: topCategory,
              comparison_to_previous_period: comparisonToPreviousPeriod,
              data_source: 'ai-estimated'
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
