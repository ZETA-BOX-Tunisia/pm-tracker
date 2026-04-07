import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { initDB, getDB, closeDB } from '../../src/db/store.js';
import { initSession } from '../../src/mcp/session.js';
import { estimateTool } from '../../src/mcp/tools/estimate.js';
import { beginTool } from '../../src/mcp/tools/begin.js';
import { logTool } from '../../src/mcp/tools/log.js';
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

describe('log tool', () => {
  let sessionId: string;
  let taskId: string;

  beforeEach(async () => {
    initDB(':memory:');
    sessionId = initSession(config);
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Refactor auth', category: 'refactor', estimated_tokens: 3000, confidence: 'medium'
    });
    taskId = JSON.parse(estResult.content[0]!.text).task_id;
    await beginTool(sessionId).handler({ task_id: taskId });
  });

  afterEach(() => {
    closeDB();
  });

  it('creates a checkpoint entry', async () => {
    const result = await logTool().handler({
      task_id: taskId,
      type: 'checkpoint',
      content: 'Extracted middleware into separate file',
      warning_severity: 'caution'
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.entry_id).toBeDefined();
    expect(data.type).toBe('checkpoint');
  });

  it('creates a decision entry with alternatives and reasoning', async () => {
    await logTool().handler({
      task_id: taskId,
      type: 'decision',
      content: 'Use JWT instead of sessions',
      alternatives: ['sessions', 'API keys'],
      reasoning: 'Stateless scales better',
      warning_severity: 'caution'
    });
    const db = getDB();
    const entry = db.prepare('SELECT alternatives, reasoning FROM entries WHERE task_id = ?').get(taskId) as { alternatives: string; reasoning: string };
    expect(JSON.parse(entry.alternatives)).toContain('sessions');
    expect(entry.reasoning).toContain('Stateless');
  });

  it('creates a stuck entry with tokens_wasted', async () => {
    await logTool().handler({
      task_id: taskId,
      type: 'stuck',
      content: 'Cookie parsing broken in Safari',
      tokens_wasted: 500,
      warning_severity: 'caution'
    });
    const db = getDB();
    const entry = db.prepare('SELECT tokens_wasted FROM entries WHERE task_id = ?').get(taskId) as { tokens_wasted: number };
    expect(entry.tokens_wasted).toBe(500);
  });

  it('creates a warning when create_warning=true on stuck type', async () => {
    const result = await logTool().handler({
      task_id: taskId,
      type: 'stuck',
      content: 'Circular dependency in this module',
      create_warning: true,
      warning_scope: 'src/auth/index.ts',
      warning_severity: 'danger'
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.warning_id).toBeDefined();

    const db = getDB();
    const warn = db.prepare('SELECT scope, severity FROM warnings WHERE id = ?').get(data.warning_id) as { scope: string; severity: string };
    expect(warn.scope).toBe('src/auth/index.ts');
    expect(warn.severity).toBe('danger');
  });

  it('returns error when create_warning=true but warning_scope missing', async () => {
    const result = await logTool().handler({
      task_id: taskId,
      type: 'stuck',
      content: 'Something is broken',
      create_warning: true,
      warning_severity: 'caution'
    });
    const data = JSON.parse(result.content[0]!.text);
    expect(data.error).toContain('warning_scope');
    expect(result.isError).toBe(true);
  });

  it('returns error if task is not active', async () => {
    const estResult2 = await estimateTool(sessionId, config).handler({
      name: 'Not started', category: 'fix', estimated_tokens: 100, confidence: 'high'
    });
    const notStartedId = JSON.parse(estResult2.content[0]!.text).task_id;
    const result = await logTool().handler({
      task_id: notStartedId,
      type: 'note',
      content: 'Should fail',
      warning_severity: 'caution'
    });
    expect(result.isError).toBe(true);
  });
});
