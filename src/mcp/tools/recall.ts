import { z } from 'zod';
import { getDB } from '../../db/store.js';

export const recallSchema = {
  query: z.string(),
  limit: z.number().min(1).max(20).default(5)
};

interface TaskMatch {
  id: string;
  name: string;
  category: string;
  status: string;
  completed_at: string | null;
  reflection: string | null;
  tags: string | null;
  description: string | null;
  score: number;
  snippet: string;
  source: 'task';
}

interface EntryMatch {
  id: string;
  task_id: string;
  task_name: string;
  task_category: string;
  task_status: string;
  task_completed_at: string | null;
  type: string;
  content: string;
  created_at: string;
  score: number;
  snippet: string;
  source: 'entry';
}

type AnyMatch = TaskMatch | EntryMatch;

function excerpt(text: string | null, maxLen = 120): string {
  if (!text) return '';
  return text.length > maxLen ? text.slice(0, maxLen) + '…' : text;
}

export function recallTool() {
  return {
    name: 'recall' as const,
    description: 'Search past tasks and entries by keyword.',
    schema: recallSchema,
    handler: async (params: { query: string; limit: number }) => {
      try {
        const db = getDB();
        const keywords = params.query
          .toLowerCase()
          .split(/\W+/)
          .filter(w => w.length > 2);

        if (keywords.length === 0) {
          return {
            content: [{ type: 'text' as const, text: JSON.stringify({ results: [] }) }]
          };
        }

        const taskScores = new Map<string, TaskMatch>();
        const entryScores = new Map<string, EntryMatch>();

        for (const kw of keywords) {
          // Search tasks
          const tasks = db.prepare(`
            SELECT id, name, category, status, completed_at, reflection, tags, description
            FROM tasks
            WHERE name LIKE ? OR description LIKE ? OR tags LIKE ? OR reflection LIKE ?
          `).all(`%${kw}%`, `%${kw}%`, `%${kw}%`, `%${kw}%`) as {
            id: string; name: string; category: string; status: string;
            completed_at: string | null; reflection: string | null;
            tags: string | null; description: string | null;
          }[];

          for (const t of tasks) {
            const existing = taskScores.get(t.id);
            if (existing) {
              existing.score += 1;
            } else {
              taskScores.set(t.id, {
                ...t,
                score: 1,
                snippet: excerpt(t.reflection ?? t.description ?? t.name),
                source: 'task'
              });
            }
          }

          // Search entries
          const entries = db.prepare(`
            SELECT e.id, e.task_id, e.type, e.content, e.created_at,
                   t.name as task_name, t.category as task_category,
                   t.status as task_status, t.completed_at as task_completed_at
            FROM entries e
            JOIN tasks t ON e.task_id = t.id
            WHERE e.content LIKE ? OR e.reasoning LIKE ?
          `).all(`%${kw}%`, `%${kw}%`) as {
            id: string; task_id: string; task_name: string; task_category: string;
            task_status: string; task_completed_at: string | null;
            type: string; content: string; created_at: string;
          }[];

          for (const e of entries) {
            const existing = entryScores.get(e.id);
            if (existing) {
              existing.score += 1;
            } else {
              entryScores.set(e.id, {
                ...e,
                score: 1,
                snippet: excerpt(e.content),
                source: 'entry'
              });
            }
          }
        }

        // Deduplicate entries under parent task:
        // If multiple entries from the same task match, keep only the highest-scored one.
        const bestEntryPerTask = new Map<string, EntryMatch>();
        for (const e of entryScores.values()) {
          const existing = bestEntryPerTask.get(e.task_id);
          if (!existing || e.score > existing.score) {
            bestEntryPerTask.set(e.task_id, e);
          }
        }

        // Merge, sort by score then date
        const all: AnyMatch[] = [
          ...Array.from(taskScores.values()),
          ...Array.from(bestEntryPerTask.values())
        ].sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          const dateA = a.source === 'task' ? a.completed_at : a.created_at;
          const dateB = b.source === 'task' ? b.completed_at : b.created_at;
          return new Date(dateB ?? 0).getTime() - new Date(dateA ?? 0).getTime();
        });

        const results = all.slice(0, params.limit).map(m => {
          if (m.source === 'task') {
            return {
              task_id: m.id,
              task_name: m.name,
              date: m.completed_at,
              category: m.category,
              status: m.status,
              relevant_snippet: m.snippet,
              type: 'task'
            };
          } else {
            return {
              task_id: m.task_id,
              task_name: m.task_name,
              date: m.created_at,
              category: m.task_category,
              status: m.task_status,
              relevant_snippet: m.snippet,
              type: m.type
            };
          }
        });

        return {
          content: [{ type: 'text' as const, text: JSON.stringify({ results }) }]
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
