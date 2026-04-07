import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { initDB, getDB, closeDB } from '../../src/db/store.js';
import { initSession } from '../../src/mcp/session.js';
import { estimateTool } from '../../src/mcp/tools/estimate.js';
import { beginTool } from '../../src/mcp/tools/begin.js';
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

describe('begin tool', () => {
  let sessionId: string;
  let taskId: string;

  beforeEach(async () => {
    initDB(':memory:');
    sessionId = initSession(config);
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Fix bug',
      category: 'fix',
      estimated_tokens: 1000,
      confidence: 'medium'
    });
    taskId = JSON.parse(estResult.content[0]!.text).task_id;
  });

  afterEach(() => {
    closeDB();
  });

  it('transitions task status to active', async () => {
    await beginTool(sessionId).handler({ task_id: taskId });
    const db = getDB();
    const task = db.prepare('SELECT status FROM tasks WHERE id = ?').get(taskId) as { status: string };
    expect(task.status).toBe('active');
  });

  it('returns task_id and started_at', async () => {
    const result = await beginTool(sessionId).handler({ task_id: taskId });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.task_id).toBe(taskId);
    expect(data.started_at).toBeDefined();
    expect(data.session_id).toBe(sessionId);
  });

  it('returns error for non-existent task', async () => {
    const result = await beginTool(sessionId).handler({ task_id: 'nonexistent-id' });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.error).toContain('nonexistent-id');
    expect(result.isError).toBe(true);
  });

  it('returns error if task already active', async () => {
    await beginTool(sessionId).handler({ task_id: taskId });
    const result = await beginTool(sessionId).handler({ task_id: taskId });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.error).toContain('active');
    expect(result.isError).toBe(true);
  });
});
