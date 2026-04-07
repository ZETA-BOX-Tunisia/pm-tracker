import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { initDB, closeDB } from '../../src/db/store.js';
import { initSession } from '../../src/mcp/session.js';
import { estimateTool } from '../../src/mcp/tools/estimate.js';
import { beginTool } from '../../src/mcp/tools/begin.js';
import { doneTool } from '../../src/mcp/tools/done.js';
import { costCheckTool } from '../../src/mcp/tools/cost_check.js';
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

describe('cost_check tool', () => {
  let sessionId: string;

  beforeEach(() => {
    initDB(':memory:');
    sessionId = initSession(config);
  });

  afterEach(() => {
    closeDB();
  });

  it('returns zeros on empty DB', async () => {
    const result = await costCheckTool().handler({ period: 'all' });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.total_tokens).toBe(0);
    expect(data.total_cost_usd).toBe(0);
    expect(data.tasks_completed).toBe(0);
  });

  it('accuracy is 100% when no error', async () => {
    const result = await costCheckTool().handler({ period: 'all' });
    const data = JSON.parse(result.content[0]!.text);
    // With 0% avg_error: 100 * (1 / (1 + 0/100)) = 100
    expect(data.estimation_accuracy_percent).toBe(100);
  });

  it('accuracy is ~50% at 100% error', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Task with big error', category: 'feature', estimated_tokens: 1000, confidence: 'low'
    });
    const taskId = JSON.parse(estResult.content[0]!.text).task_id;
    await beginTool(sessionId).handler({ task_id: taskId });
    await doneTool(config).handler({
      task_id: taskId,
      actual_tokens: 2000, // 100% overrun
      reflection: 'Way off'
    });

    const result = await costCheckTool().handler({ period: 'all' });
    const data = JSON.parse(result.content[0]!.text);
    // 100 * (1 / (1 + 100/100)) = 100 * 0.5 = 50
    expect(data.estimation_accuracy_percent).toBeCloseTo(50, 0);
  });

  it('accuracy is never negative', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Huge overrun', category: 'feature', estimated_tokens: 100, confidence: 'low'
    });
    const taskId = JSON.parse(estResult.content[0]!.text).task_id;
    await beginTool(sessionId).handler({ task_id: taskId });
    await doneTool(config).handler({
      task_id: taskId,
      actual_tokens: 450, // 350% overrun
      reflection: 'Massive underestimate'
    });

    const result = await costCheckTool().handler({ period: 'all' });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.estimation_accuracy_percent).toBeGreaterThan(0);
  });

  it('sums correctly for completed tasks', async () => {
    for (const tokens of [1000, 2000]) {
      const estResult = await estimateTool(sessionId, config).handler({
        name: `Task ${tokens}`, category: 'feature', estimated_tokens: tokens, confidence: 'medium'
      });
      const taskId = JSON.parse(estResult.content[0]!.text).task_id;
      await beginTool(sessionId).handler({ task_id: taskId });
      await doneTool(config).handler({ task_id: taskId, actual_tokens: tokens, reflection: 'Done' });
    }

    const result = await costCheckTool().handler({ period: 'all' });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.total_tokens).toBe(3000);
    expect(data.tasks_completed).toBe(2);
  });

  it('includes top_category breakdown', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Big feature', category: 'feature', estimated_tokens: 5000, confidence: 'medium'
    });
    const taskId = JSON.parse(estResult.content[0]!.text).task_id;
    await beginTool(sessionId).handler({ task_id: taskId });
    await doneTool(config).handler({ task_id: taskId, actual_tokens: 5000, reflection: 'Done' });

    const result = await costCheckTool().handler({ period: 'all' });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.top_category).not.toBeNull();
    expect(data.top_category.name).toBe('feature');
  });
});
