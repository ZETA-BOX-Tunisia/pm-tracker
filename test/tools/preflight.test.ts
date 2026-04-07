import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { initDB, getDB, closeDB } from '../../src/db/store.js';
import { initSession } from '../../src/mcp/session.js';
import { estimateTool } from '../../src/mcp/tools/estimate.js';
import { beginTool } from '../../src/mcp/tools/begin.js';
import { doneTool } from '../../src/mcp/tools/done.js';
import { preflightTool } from '../../src/mcp/tools/preflight.js';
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

describe('preflight tool', () => {
  let sessionId: string;

  beforeEach(() => {
    initDB(':memory:');
    sessionId = initSession(config);
  });

  afterEach(() => {
    closeDB();
  });

  it('returns empty results on empty DB without error', async () => {
    const result = await preflightTool().handler({
      intent: 'add authentication middleware',
      detail: 'summary'
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.files).toEqual({});
    expect(data.area_warnings).toEqual([]);
    expect(data.similar_tasks.count).toBe(0);
    expect(data.suggested_estimate).toBeNull();
    expect(data.flags).toEqual([]);
  });

  it('returns file context from file_history', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Auth work', category: 'feature', estimated_tokens: 3000, confidence: 'medium'
    });
    const taskId = JSON.parse(estResult.content[0]!.text).task_id;
    await beginTool(sessionId).handler({ task_id: taskId });
    await doneTool(config).handler({
      task_id: taskId,
      actual_tokens: 3000,
      reflection: 'Done',
      files_touched: ['src/auth.ts']
    });

    const result = await preflightTool().handler({
      intent: 'update auth logic',
      files: ['src/auth.ts'],
      detail: 'summary'
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.files['src/auth.ts'].tasks).toBe(1);
  });

  it('includes active warnings for file scope', async () => {
    const db = getDB();
    db.prepare("INSERT INTO warnings (id, scope, warning, severity, active) VALUES ('w1', 'src/auth.ts', 'Token refresh broken', 'danger', 1)").run();

    const result = await preflightTool().handler({
      intent: 'fix auth',
      files: ['src/auth.ts'],
      detail: 'summary'
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.files['src/auth.ts'].top_warning).toContain('Token refresh broken');
    expect(data.flags).toContain('has_warnings');
  });

  it('excludes dismissed warnings (active=0)', async () => {
    const db = getDB();
    db.prepare("INSERT INTO warnings (id, scope, warning, severity, active) VALUES ('w1', 'src/auth.ts', 'Old stale warning', 'caution', 0)").run();

    const result = await preflightTool().handler({
      intent: 'fix auth',
      files: ['src/auth.ts'],
      detail: 'summary'
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.files['src/auth.ts'].warnings).toBe(0);
    expect(data.files['src/auth.ts'].top_warning).toBeNull();
  });

  it('finds similar tasks by keyword and returns suggested_estimate with 2+ matches', async () => {
    for (let i = 0; i < 2; i++) {
      const estResult = await estimateTool(sessionId, config).handler({
        name: `Add authentication feature ${i}`, category: 'feature', estimated_tokens: 2000, confidence: 'medium'
      });
      const taskId = JSON.parse(estResult.content[0]!.text).task_id;
      await beginTool(sessionId).handler({ task_id: taskId });
      await doneTool(config).handler({ task_id: taskId, actual_tokens: 2200, reflection: 'Done' });
    }

    const result = await preflightTool().handler({
      intent: 'implement authentication system',
      detail: 'summary'
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.similar_tasks.count).toBeGreaterThanOrEqual(1);
    expect(data.suggested_estimate).not.toBeNull();
  });

  it('returns null suggested_estimate with only 1 similar task', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Add authentication feature', category: 'feature', estimated_tokens: 2000, confidence: 'medium'
    });
    const taskId = JSON.parse(estResult.content[0]!.text).task_id;
    await beginTool(sessionId).handler({ task_id: taskId });
    await doneTool(config).handler({ task_id: taskId, actual_tokens: 2200, reflection: 'Done' });

    const result = await preflightTool().handler({
      intent: 'add authentication',
      detail: 'summary'
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.suggested_estimate).toBeNull();
  });

  it('summary mode response is compact (no warning texts array in file context)', async () => {
    const db = getDB();
    db.prepare("INSERT INTO warnings (id, scope, warning, severity, active) VALUES ('w1', 'src/auth.ts', 'Some issue', 'caution', 1)").run();

    const result = await preflightTool().handler({
      intent: 'fix something',
      files: ['src/auth.ts'],
      detail: 'summary'
    });
    const data = JSON.parse(result.content[0]!.text);
    const fileCtx = data.files['src/auth.ts'];
    // Summary mode: warnings is a count (number), not an array
    expect(typeof fileCtx.warnings).toBe('number');
    // top_warning is a string (first warning text), not an array
    expect(typeof fileCtx.top_warning).toBe('string');
    // No recent_tasks in summary mode
    expect(fileCtx.recent_tasks).toBeUndefined();
  });

  it('full mode returns warning texts array and recent_tasks', async () => {
    const db = getDB();
    db.prepare("INSERT INTO warnings (id, scope, warning, severity, active) VALUES ('w1', 'src/auth.ts', 'Token refresh broken', 'danger', 1)").run();

    const result = await preflightTool().handler({
      intent: 'fix auth',
      files: ['src/auth.ts'],
      detail: 'full'
    });
    const data = JSON.parse(result.content[0]!.text);
    const fileCtx = data.files['src/auth.ts'];
    // Full mode: warnings is an array of objects
    expect(Array.isArray(fileCtx.warnings)).toBe(true);
    // recent_tasks array present
    expect(Array.isArray(fileCtx.recent_tasks)).toBe(true);
  });

  it('sets high_overrun_history flag when avg overrun > 30%', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Poorly estimated task one', category: 'feature', estimated_tokens: 1000, confidence: 'low'
    });
    const taskId1 = JSON.parse(estResult.content[0]!.text).task_id;
    await beginTool(sessionId).handler({ task_id: taskId1 });
    await doneTool(config).handler({ task_id: taskId1, actual_tokens: 5000, reflection: 'Way off' });

    const estResult2 = await estimateTool(sessionId, config).handler({
      name: 'Poorly estimated task two', category: 'feature', estimated_tokens: 1000, confidence: 'low'
    });
    const taskId2 = JSON.parse(estResult2.content[0]!.text).task_id;
    await beginTool(sessionId).handler({ task_id: taskId2 });
    await doneTool(config).handler({ task_id: taskId2, actual_tokens: 5000, reflection: 'Way off again' });

    const result = await preflightTool().handler({
      intent: 'poorly estimated task',
      detail: 'summary'
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.flags).toContain('high_overrun_history');
  });
});
