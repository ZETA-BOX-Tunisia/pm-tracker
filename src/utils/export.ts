import { getDB } from '../db/store.js';

interface TaskRow {
  id: string;
  session_id: string;
  name: string;
  description: string | null;
  category: string;
  status: string;
  estimated_tokens: number | null;
  actual_tokens: number | null;
  delta_tokens: number | null;
  delta_percent: number | null;
  estimated_cost_usd: number | null;
  actual_cost_usd: number | null;
  model: string | null;
  confidence: string;
  reflection: string | null;
  tags: string | null;
  files_touched: string | null;
  abort_reason: string | null;
  estimated_at: string;
  started_at: string | null;
  completed_at: string | null;
}

interface EntryRow {
  id: string;
  task_id: string;
  type: string;
  content: string;
  alternatives: string | null;
  reasoning: string | null;
  tokens_wasted: number | null;
  created_at: string;
}

function fetchAll(): { tasks: TaskRow[]; entries: EntryRow[] } {
  const db = getDB();
  const tasks = db.prepare('SELECT * FROM tasks ORDER BY estimated_at ASC').all() as TaskRow[];
  const entries = db.prepare('SELECT * FROM entries ORDER BY created_at ASC').all() as EntryRow[];
  return { tasks, entries };
}

export function toJSON(): string {
  return JSON.stringify(fetchAll(), null, 2);
}

export function toCSV(): string {
  const { tasks } = fetchAll();
  if (tasks.length === 0) return '';
  const headers = Object.keys(tasks[0]!) as (keyof TaskRow)[];
  const escape = (v: unknown): string => {
    const s = v == null ? '' : String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  const lines = [
    headers.join(','),
    ...tasks.map(row => headers.map(h => escape(row[h])).join(','))
  ];
  return lines.join('\n');
}

export function toMarkdown(): string {
  const { tasks, entries } = fetchAll();
  const entriesByTask: Record<string, EntryRow[]> = {};
  for (const e of entries) {
    (entriesByTask[e.task_id] ??= []).push(e);
  }

  const lines: string[] = ['# PM-Tracker Export', ''];

  for (const task of tasks) {
    lines.push(`## ${task.name}`);
    lines.push(`- **Status:** ${task.status}  **Category:** ${task.category}`);
    if (task.estimated_tokens != null)
      lines.push(`- **Estimated:** ${task.estimated_tokens} tokens ($${task.estimated_cost_usd?.toFixed(4) ?? '?'})`);
    if (task.actual_tokens != null)
      lines.push(`- **Actual:** ${task.actual_tokens} tokens ($${task.actual_cost_usd?.toFixed(4) ?? '?'})  Delta: ${task.delta_percent?.toFixed(1) ?? '?'}%`);
    if (task.reflection) lines.push(`- **Reflection:** ${task.reflection}`);
    if (task.abort_reason) lines.push(`- **Abort reason:** ${task.abort_reason}`);
    lines.push('');

    const taskEntries = entriesByTask[task.id] ?? [];
    for (const e of taskEntries) {
      lines.push(`### ${e.type}: ${e.created_at}`);
      lines.push(e.content);
      if (e.reasoning) lines.push(`> Reasoning: ${e.reasoning}`);
      lines.push('');
    }
  }

  return lines.join('\n');
}
