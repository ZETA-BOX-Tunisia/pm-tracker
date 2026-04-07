import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { initDB, closeDB } from '../../src/db/store.js';
import { initSession } from '../../src/mcp/session.js';
import { estimateTool } from '../../src/mcp/tools/estimate.js';
import { beginTool } from '../../src/mcp/tools/begin.js';
import { doneTool } from '../../src/mcp/tools/done.js';
import { logTool } from '../../src/mcp/tools/log.js';
import { recallTool } from '../../src/mcp/tools/recall.js';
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

describe('recall tool', () => {
  let sessionId: string;

  beforeEach(() => {
    initDB(':memory:');
    sessionId = initSession(config);
  });

  afterEach(() => {
    closeDB();
  });

  it('returns empty results when no matches', async () => {
    const result = await recallTool().handler({ query: 'authentication', limit: 5 });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.results).toEqual([]);
  });

  it('finds tasks by name keyword', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Add authentication middleware', category: 'feature', estimated_tokens: 2000, confidence: 'medium'
    });
    const taskId = JSON.parse(estResult.content[0]!.text).task_id;
    await beginTool(sessionId).handler({ task_id: taskId });
    await doneTool(config).handler({ task_id: taskId, actual_tokens: 2000, reflection: 'Used JWT tokens' });

    const result = await recallTool().handler({ query: 'authentication', limit: 5 });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.results.length).toBeGreaterThan(0);
    expect(data.results[0].task_name).toContain('authentication');
  });

  it('finds entries by content keyword', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Fix login bug', category: 'fix', estimated_tokens: 500, confidence: 'high'
    });
    const taskId = JSON.parse(estResult.content[0]!.text).task_id;
    await beginTool(sessionId).handler({ task_id: taskId });
    await logTool().handler({
      task_id: taskId,
      type: 'stuck',
      content: 'CSRF token validation fails intermittently',
      warning_severity: 'caution'
    });
    await doneTool(config).handler({ task_id: taskId, actual_tokens: 500, reflection: 'Fixed' });

    const result = await recallTool().handler({ query: 'CSRF validation', limit: 5 });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.results.length).toBeGreaterThan(0);
    expect(data.results.some((r: { type: string }) => r.type === 'stuck')).toBe(true);
  });

  it('respects the limit parameter', async () => {
    for (let i = 0; i < 5; i++) {
      const estResult = await estimateTool(sessionId, config).handler({
        name: `Feature authentication ${i}`, category: 'feature', estimated_tokens: 1000, confidence: 'medium'
      });
      const taskId = JSON.parse(estResult.content[0]!.text).task_id;
      await beginTool(sessionId).handler({ task_id: taskId });
      await doneTool(config).handler({ task_id: taskId, actual_tokens: 1000, reflection: 'Done' });
    }

    const result = await recallTool().handler({ query: 'feature authentication', limit: 2 });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.results.length).toBeLessThanOrEqual(2);
  });
});
