import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { initDB, getDB, closeDB } from '../../src/db/store.js';
import { initSession } from '../../src/mcp/session.js';
import { estimateTool } from '../../src/mcp/tools/estimate.js';
import { beginTool } from '../../src/mcp/tools/begin.js';
import { abortTool } from '../../src/mcp/tools/abort.js';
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

describe('abort tool', () => {
  let sessionId: string;

  beforeEach(() => {
    initDB(':memory:');
    sessionId = initSession(config);
  });

  afterEach(() => {
    closeDB();
  });

  it('aborts an active task and records burn', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Bad idea', category: 'feature', estimated_tokens: 5000, confidence: 'low'
    });
    const taskId = JSON.parse(estResult.content[0]!.text).task_id;
    await beginTool(sessionId).handler({ task_id: taskId });

    const result = await abortTool(config).handler({
      task_id: taskId,
      reason: 'Approach does not work',
      tokens_burned: 1200
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.tokens_burned).toBe(1200);
    expect(data.cost_burned_usd).toBeGreaterThan(0);

    const db = getDB();
    const task = db.prepare('SELECT status, abort_reason FROM tasks WHERE id = ?').get(taskId) as { status: string; abort_reason: string };
    expect(task.status).toBe('abandoned');
    expect(task.abort_reason).toBe('Approach does not work');
  });

  it('aborts an estimated task (plan given up before begin)', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Cancelled plan', category: 'refactor', estimated_tokens: 3000, confidence: 'medium'
    });
    const taskId = JSON.parse(estResult.content[0]!.text).task_id;

    const result = await abortTool(config).handler({
      task_id: taskId,
      reason: 'Out of scope',
      tokens_burned: 0
    });
    expect(result.isError).toBeUndefined();
    const db = getDB();
    const task = db.prepare('SELECT status FROM tasks WHERE id = ?').get(taskId) as { status: string };
    expect(task.status).toBe('abandoned');
  });

  it('creates warnings on abort', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Risky task', category: 'debug', estimated_tokens: 2000, confidence: 'low'
    });
    const taskId = JSON.parse(estResult.content[0]!.text).task_id;
    await beginTool(sessionId).handler({ task_id: taskId });

    await abortTool(config).handler({
      task_id: taskId,
      reason: 'Hit a wall',
      tokens_burned: 800,
      warnings: [{ scope: 'src/tricky.ts', warning: 'This file has hidden state', severity: 'caution' }]
    });

    const db = getDB();
    const warns = db.prepare('SELECT warning FROM warnings WHERE source_task_id = ?').all(taskId) as { warning: string }[];
    expect(warns).toHaveLength(1);
    expect(warns[0]!.warning).toContain('hidden state');
  });

  it('returns error when aborting a done task', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Done task', category: 'fix', estimated_tokens: 1000, confidence: 'high'
    });
    const taskId = JSON.parse(estResult.content[0]!.text).task_id;
    const db = getDB();
    db.prepare("UPDATE tasks SET status='done' WHERE id = ?").run(taskId);

    const result = await abortTool(config).handler({
      task_id: taskId,
      reason: 'Too late',
      tokens_burned: 0
    });
    expect(result.isError).toBe(true);
  });
});
