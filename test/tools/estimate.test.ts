import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { initDB, closeDB } from '../../src/db/store.js';
import { initSession } from '../../src/mcp/session.js';
import { estimateTool } from '../../src/mcp/tools/estimate.js';
import type { Config } from '../../src/utils/config.js';

const config: Config = {
  project: 'test',
  dashboard_port: 5577,
  db_path: ':memory:',
  default_model: 'claude-sonnet-4',
  model_pricing: {
    'claude-sonnet-4': { input_per_1k: 0.003, output_per_1k: 0.015 },
    'claude-opus-4': { input_per_1k: 0.015, output_per_1k: 0.075 }
  },
  context_mode: 'light',
  tags_preset: [],
  estimation_buffer: 1.0
};

describe('estimate tool', () => {
  let sessionId: string;

  beforeEach(() => {
    initDB(':memory:');
    sessionId = initSession(config);
  });

  afterEach(() => {
    closeDB();
  });

  it('creates a task and returns task_id + cost', async () => {
    const tool = estimateTool(sessionId, config);
    const result = await tool.handler({
      name: 'Add login page',
      category: 'feature',
      estimated_tokens: 5000,
      confidence: 'medium'
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.task_id).toBeDefined();
    expect(data.name).toBe('Add login page');
    expect(data.estimated_tokens).toBe(5000);
    expect(data.estimated_cost_usd).toBeGreaterThan(0);
  });

  it('calculates cost correctly for sonnet-4', async () => {
    const tool = estimateTool(sessionId, config);
    const result = await tool.handler({
      name: 'Test task',
      category: 'test',
      estimated_tokens: 1000,
      confidence: 'high'
    });
    const data = JSON.parse(result.content[0]!.text);
    // 1000 tokens: 400 input * 0.003/1k + 600 output * 0.015/1k = 0.0012 + 0.009 = 0.0102
    expect(data.estimated_cost_usd).toBeCloseTo(0.0102, 4);
  });

  it('uses opus model when specified', async () => {
    const tool = estimateTool(sessionId, config);
    const result = await tool.handler({
      name: 'Opus task',
      category: 'feature',
      estimated_tokens: 1000,
      confidence: 'medium',
      model: 'claude-opus-4'
    });
    const data = JSON.parse(result.content[0]!.text);
    // 1000 tokens: 400 * 0.015/1k + 600 * 0.075/1k = 0.006 + 0.045 = 0.051
    expect(data.estimated_cost_usd).toBeCloseTo(0.051, 4);
  });

  it('falls back to default model pricing for unknown model', async () => {
    const tool = estimateTool(sessionId, config);
    const result = await tool.handler({
      name: 'Unknown model task',
      category: 'feature',
      estimated_tokens: 1000,
      confidence: 'medium',
      model: 'claude-unknown-99'
    });
    const data = JSON.parse(result.content[0]!.text);
    // Falls back to sonnet-4 pricing
    expect(data.estimated_cost_usd).toBeCloseTo(0.0102, 4);
  });
});
