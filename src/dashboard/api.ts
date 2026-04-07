import type { IncomingMessage, ServerResponse } from 'node:http';
import { statSync } from 'node:fs';
import { getDB } from '../db/store.js';
import { loadConfig } from '../utils/config.js';
import { toJSON, toCSV, toMarkdown } from '../utils/export.js';

type Handler = (req: IncomingMessage, res: ServerResponse, url: URL) => void;

function json(res: ServerResponse, data: unknown, status = 200) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(body);
}

function notFound(res: ServerResponse) {
  json(res, { error: 'Not found' }, 404);
}

function buildWhereClause(
  params: URLSearchParams,
  fields: { param: string; column: string }[]
): { clause: string; values: unknown[] } {
  const parts: string[] = [];
  const values: unknown[] = [];
  for (const { param, column } of fields) {
    const val = params.get(param);
    if (val !== null) {
      parts.push(`${column} = ?`);
      values.push(val);
    }
  }
  const from = params.get('from');
  const to = params.get('to');
  if (from) { parts.push('estimated_at >= ?'); values.push(from); }
  if (to) { parts.push('estimated_at <= ?'); values.push(to); }
  return {
    clause: parts.length > 0 ? 'WHERE ' + parts.join(' AND ') : '',
    values
  };
}

export function handleAPI(req: IncomingMessage, res: ServerResponse, url: URL) {
  const method = req.method ?? 'GET';
  const path = url.pathname;

  // GET /api/tasks
  if (method === 'GET' && path === '/api/tasks') {
    const db = getDB();
    const { clause, values } = buildWhereClause(url.searchParams, [
      { param: 'status', column: 'status' },
      { param: 'category', column: 'category' }
    ]);
    // tag filter via JSON contains
    const tag = url.searchParams.get('tag');
    let tagClause = '';
    if (tag) {
      tagClause = clause ? ` AND tags LIKE ?` : `WHERE tags LIKE ?`;
      values.push(`%${tag}%`);
    }
    const tasks = db.prepare(`SELECT * FROM tasks ${clause}${tagClause} ORDER BY estimated_at DESC`).all(...values);
    return json(res, tasks);
  }

  // GET /api/tasks/:id
  const taskMatch = path.match(/^\/api\/tasks\/([^/]+)$/);
  if (method === 'GET' && taskMatch) {
    const db = getDB();
    const id = taskMatch[1]!;
    const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    if (!task) return notFound(res);
    const entries = db.prepare('SELECT * FROM entries WHERE task_id = ? ORDER BY created_at').all(id);
    const fileHistory = db.prepare('SELECT * FROM file_history WHERE task_id = ? ORDER BY created_at').all(id);
    const warnings = db.prepare('SELECT * FROM warnings WHERE source_task_id = ? ORDER BY created_at DESC').all(id);
    return json(res, { ...task as object, entries, file_history: fileHistory, warnings });
  }

  // GET /api/entries
  if (method === 'GET' && path === '/api/entries') {
    const db = getDB();
    const { clause, values } = buildWhereClause(url.searchParams, [
      { param: 'task_id', column: 'task_id' },
      { param: 'type', column: 'type' }
    ]);
    const entries = db.prepare(`SELECT * FROM entries ${clause} ORDER BY created_at DESC`).all(...values);
    return json(res, entries);
  }

  // GET /api/warnings
  if (method === 'GET' && path === '/api/warnings') {
    const db = getDB();
    const activeParam = url.searchParams.get('active') ?? '1';
    const parts: string[] = [`active = ?`];
    const values: unknown[] = [parseInt(activeParam, 10)];
    const scope = url.searchParams.get('scope');
    const severity = url.searchParams.get('severity');
    if (scope) { parts.push('scope = ?'); values.push(scope); }
    if (severity) { parts.push('severity = ?'); values.push(severity); }
    const warnings = db.prepare(`SELECT * FROM warnings WHERE ${parts.join(' AND ')} ORDER BY created_at DESC`).all(...values);
    return json(res, warnings);
  }

  // PATCH /api/warnings/:id
  const warnMatch = path.match(/^\/api\/warnings\/([^/]+)$/);
  if (method === 'PATCH' && warnMatch) {
    const id = warnMatch[1]!;
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const db = getDB();
        const existing = db.prepare('SELECT * FROM warnings WHERE id = ?').get(id);
        if (!existing) return notFound(res);
        const payload = JSON.parse(body) as { active?: boolean };
        if (typeof payload.active === 'boolean') {
          db.prepare('UPDATE warnings SET active = ? WHERE id = ?').run(payload.active ? 1 : 0, id);
        }
        const updated = db.prepare('SELECT * FROM warnings WHERE id = ?').get(id);
        json(res, updated);
      } catch (err) {
        json(res, { error: String(err) }, 400);
      }
    });
    return;
  }

  // GET /api/files/:path (URL-encoded)
  const fileMatch = path.match(/^\/api\/files\/(.+)$/);
  if (method === 'GET' && fileMatch) {
    const db = getDB();
    const filePath = decodeURIComponent(fileMatch[1]!);
    const hist = db.prepare('SELECT COUNT(*) as task_count, MAX(created_at) as last_touched FROM file_history WHERE file_path = ?').get(filePath) as { task_count: number; last_touched: string | null };
    const warnings = db.prepare('SELECT * FROM warnings WHERE scope = ? AND active = 1 ORDER BY severity DESC').all(filePath);
    const history = db.prepare('SELECT fh.*, t.name as task_name FROM file_history fh JOIN tasks t ON fh.task_id = t.id WHERE fh.file_path = ? ORDER BY fh.created_at DESC').all(filePath);
    return json(res, { file_path: filePath, task_count: hist.task_count, last_touched: hist.last_touched, warnings, history });
  }

  // GET /api/costs/:period
  const costsMatch = path.match(/^\/api\/costs\/(today|week|month|all)$/);
  if (method === 'GET' && costsMatch) {
    const period = costsMatch[1]!;
    const dateFilters: Record<string, string | null> = {
      today: "datetime('now', 'start of day')",
      week: "datetime('now', '-7 days')",
      month: "datetime('now', '-30 days')",
      all: null
    };
    const start = dateFilters[period];
    const db = getDB();
    const where = start
      ? `WHERE status IN ('done','abandoned') AND completed_at >= ${start} AND actual_tokens IS NOT NULL`
      : `WHERE status IN ('done','abandoned') AND actual_tokens IS NOT NULL`;
    const stats = db.prepare(`SELECT COUNT(*) as tasks_completed, COALESCE(SUM(actual_tokens),0) as total_tokens, COALESCE(SUM(actual_cost_usd),0) as total_cost_usd, COALESCE(AVG(actual_tokens),0) as avg_tokens_per_task, COALESCE(AVG(ABS(delta_percent)),0) as avg_error FROM tasks ${where}`).get() as { tasks_completed: number; total_tokens: number; total_cost_usd: number; avg_tokens_per_task: number; avg_error: number };
    const accuracy = Math.round(100 * (1 / (1 + stats.avg_error / 100)) * 10) / 10;
    return json(res, { period, ...stats, estimation_accuracy_percent: accuracy, data_source: 'ai-estimated' });
  }

  // GET /api/stats
  if (method === 'GET' && path === '/api/stats') {
    const db = getDB();
    const config = loadConfig();
    const totals = db.prepare(`SELECT COUNT(*) as total_tasks, COALESCE(SUM(actual_tokens),0) as total_tokens, COALESCE(SUM(actual_cost_usd),0) as total_cost FROM tasks WHERE status IN ('done','abandoned') AND actual_tokens IS NOT NULL`).get() as { total_tasks: number; total_tokens: number; total_cost: number };
    const avgError = db.prepare(`SELECT COALESCE(AVG(ABS(delta_percent)),0) as avg_error FROM tasks WHERE status IN ('done','abandoned') AND actual_tokens IS NOT NULL`).get() as { avg_error: number };
    const accuracy = Math.round(100 * (1 / (1 + avgError.avg_error / 100)) * 10) / 10;
    const categories = db.prepare(`SELECT category, SUM(actual_tokens) as tokens, COUNT(*) as cnt FROM tasks WHERE status IN ('done','abandoned') AND actual_tokens IS NOT NULL GROUP BY category ORDER BY tokens DESC`).all() as { category: string; tokens: number; cnt: number }[];
    const totalTokens = categories.reduce((s, c) => s + c.tokens, 0);
    const recentWarnings = db.prepare(`SELECT COUNT(*) as cnt FROM warnings WHERE active = 1`).get() as { cnt: number };
    let dbSize = '';
    try {
      const bytes = statSync(config.db_path).size;
      dbSize = bytes < 1024 * 1024
        ? `${(bytes / 1024).toFixed(1)} KB`
        : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    } catch { /* DB may not exist yet */ }
    return json(res, {
      ...totals,
      estimation_accuracy: accuracy,
      category_breakdown: categories.map(c => ({ name: c.category, tokens: c.tokens, pct: totalTokens > 0 ? Math.round(c.tokens / totalTokens * 100) : 0 })),
      recent_warnings: recentWarnings.cnt,
      project: config.project,
      db_size: dbSize
    });
  }

  // GET /api/export/:format
  const exportMatch = path.match(/^\/api\/export\/(json|csv|md)$/);
  if (method === 'GET' && exportMatch) {
    const fmt = exportMatch[1]!;
    const contentTypes: Record<string, string> = { json: 'application/json', csv: 'text/csv', md: 'text/markdown' };
    const ext = fmt === 'md' ? 'md' : fmt;
    let body: string;
    if (fmt === 'json') body = toJSON();
    else if (fmt === 'csv') body = toCSV();
    else body = toMarkdown();
    res.writeHead(200, {
      'Content-Type': contentTypes[fmt]!,
      'Content-Disposition': `attachment; filename=pm-tracker-export.${ext}`
    });
    res.end(body);
    return;
  }

  notFound(res);
}
