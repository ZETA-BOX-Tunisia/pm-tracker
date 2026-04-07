import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { initDB, getDB, closeDB } from '../../src/db/store.js';
import { initSession } from '../../src/mcp/session.js';
import { estimateTool } from '../../src/mcp/tools/estimate.js';
import { beginTool } from '../../src/mcp/tools/begin.js';
import { doneTool } from '../../src/mcp/tools/done.js';
import type { Config } from '../../src/utils/config.js';

const config: Config = {
  project: 'test',
  dashboard_port: 5577,
  db_path: ':memory:',
  default_model: 'claude-sonnet-4',
  model_pricing: { 'claude-sonnet-4': { input_per_1k: 0.003, output_per_1k: 0.015 } },
  context_mode: 'light',
  tags_preset: [],
  estimation_buffer: 1.0
};

async function setupActiveTask(sessionId: string): Promise<string> {
  const estResult = await estimateTool(sessionId, config).handler({
    name: 'Implement feature',
    category: 'feature',
    estimated_tokens: 2000,
    confidence: 'medium'
  });
  const taskId = JSON.parse(estResult.content[0]!.text).task_id;
  await beginTool(sessionId).handler({ task_id: taskId });
  return taskId;
}

describe('done tool', () => {
  let sessionId: string;

  beforeEach(() => {
    initDB(':memory:');
    sessionId = initSession(config);
  });

  afterEach(() => {
    closeDB();
  });

  it('marks task as done and returns deltas', async () => {
    const taskId = await setupActiveTask(sessionId);
    const result = await doneTool(config).handler({
      task_id: taskId,
      actual_tokens: 2500,
      reflection: 'Took longer due to CSS complexity'
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.task_id).toBe(taskId);
    expect(data.actual_tokens).toBe(2500);
    expect(data.estimated_tokens).toBe(2000);
    expect(data.delta_percent).toBeCloseTo(25, 0);
    expect(data.actual_cost_usd).toBeGreaterThan(0);
  });

  it('updates session totals', async () => {
    const taskId = await setupActiveTask(sessionId);
    await doneTool(config).handler({
      task_id: taskId,
      actual_tokens: 2000,
      reflection: 'Done'
    });
    const db = getDB();
    const session = db.prepare('SELECT total_tokens, total_cost_usd FROM sessions WHERE id = ?').get(sessionId) as { total_tokens: number; total_cost_usd: number };
    expect(session.total_tokens).toBe(2000);
    expect(session.total_cost_usd).toBeGreaterThan(0);
  });

  it('creates file_history for each file touched', async () => {
    const taskId = await setupActiveTask(sessionId);
    await doneTool(config).handler({
      task_id: taskId,
      actual_tokens: 1000,
      reflection: 'Done',
      files_touched: ['src/auth.ts', 'src/middleware.ts']
    });
    const db = getDB();
    const files = db.prepare('SELECT file_path FROM file_history WHERE task_id = ?').all(taskId) as { file_path: string }[];
    expect(files.map(f => f.file_path).sort()).toEqual(['src/auth.ts', 'src/middleware.ts'].sort());
  });

  it('creates warnings from warnings array', async () => {
    const taskId = await setupActiveTask(sessionId);
    await doneTool(config).handler({
      task_id: taskId,
      actual_tokens: 1000,
      reflection: 'Found gotcha',
      warnings: [{ scope: 'src/auth.ts', warning: 'Token refresh breaks here', severity: 'danger' }]
    });
    const db = getDB();
    const warns = db.prepare('SELECT warning, severity FROM warnings WHERE source_task_id = ?').all(taskId) as { warning: string; severity: string }[];
    expect(warns).toHaveLength(1);
    expect(warns[0]!.severity).toBe('danger');
  });

  it('returns error if task is still estimated (begin not called)', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Skip begin',
      category: 'fix',
      estimated_tokens: 500,
      confidence: 'high'
    });
    const taskId = JSON.parse(estResult.content[0]!.text).task_id;
    const result = await doneTool(config).handler({
      task_id: taskId,
      actual_tokens: 500,
      reflection: 'done'
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.error).toContain('begin');
    expect(result.isError).toBe(true);
  });

  it('returns error if task is abandoned', async () => {
    const db = getDB();
    const taskId = await setupActiveTask(sessionId);
    db.prepare("UPDATE tasks SET status='abandoned' WHERE id = ?").run(taskId);
    const result = await doneTool(config).handler({
      task_id: taskId,
      actual_tokens: 500,
      reflection: 'should fail'
    });
    expect(result.isError).toBe(true);
  });
});
