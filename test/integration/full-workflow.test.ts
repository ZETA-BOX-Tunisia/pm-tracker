import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { initDB, getDB, closeDB } from '../../src/db/store.js';
import { initSession } from '../../src/mcp/session.js';
import { estimateTool } from '../../src/mcp/tools/estimate.js';
import { beginTool } from '../../src/mcp/tools/begin.js';
import { logTool } from '../../src/mcp/tools/log.js';
import { doneTool } from '../../src/mcp/tools/done.js';
import { preflightTool } from '../../src/mcp/tools/preflight.js';
import { costCheckTool } from '../../src/mcp/tools/cost_check.js';
import { recallTool } from '../../src/mcp/tools/recall.js';
import type { Config } from '../../src/utils/config.js';

const config: Config = {
  project: 'integration-test',
  dashboard_port: 5577,
  db_path: ':memory:',
  default_model: 'claude-sonnet-4',
  model_pricing: { 'claude-sonnet-4': { input_per_1k: 0.003, output_per_1k: 0.015 } },
  context_mode: 'light',
  tags_preset: [],
  estimation_buffer: 1.0
};

function parse(result: { content: Array<{ text: string }> }) {
  return JSON.parse(result.content[0]!.text);
}

describe('full workflow integration', () => {
  let sessionId: string;

  beforeEach(() => {
    initDB(':memory:');
    sessionId = initSession(config);
  });

  afterEach(() => {
    closeDB();
  });

  it('completes full estimate → begin → log → done lifecycle', async () => {
    // 1. Estimate
    const estData = parse(await estimateTool(sessionId, config).handler({
      name: 'Add OAuth integration',
      category: 'feature',
      estimated_tokens: 8000,
      confidence: 'medium',
      tags: ['auth', 'backend'],
      description: 'Implement Google OAuth flow'
    }));
    expect(estData.task_id).toBeDefined();
    const taskId = estData.task_id;

    const db = getDB();
    let task = db.prepare('SELECT status FROM tasks WHERE id = ?').get(taskId) as { status: string };
    expect(task.status).toBe('estimated');

    // 2. Begin
    const beginData = parse(await beginTool(sessionId).handler({ task_id: taskId }));
    expect(beginData.started_at).toBeDefined();
    task = db.prepare('SELECT status FROM tasks WHERE id = ?').get(taskId) as { status: string };
    expect(task.status).toBe('active');

    // 3. Log checkpoint
    const ckData = parse(await logTool().handler({
      task_id: taskId,
      type: 'checkpoint',
      content: 'OAuth callback handler complete',
      warning_severity: 'caution'
    }));
    expect(ckData.entry_id).toBeDefined();

    // 4. Log decision
    const decData = parse(await logTool().handler({
      task_id: taskId,
      type: 'decision',
      content: 'Use PKCE flow instead of implicit',
      alternatives: ['implicit', 'client_credentials'],
      reasoning: 'More secure for SPAs',
      warning_severity: 'caution'
    }));
    expect(decData.entry_id).toBeDefined();

    // 5. Log stuck + create warning
    const stuckData = parse(await logTool().handler({
      task_id: taskId,
      type: 'stuck',
      content: 'CORS blocks callback from localhost in Safari',
      tokens_wasted: 600,
      create_warning: true,
      warning_scope: 'src/auth/callback.ts',
      warning_severity: 'danger'
    }));
    expect(stuckData.warning_id).toBeDefined();

    // Verify warning exists and is active
    const warn = db.prepare('SELECT active, severity FROM warnings WHERE id = ?').get(stuckData.warning_id) as { active: number; severity: string };
    expect(warn.active).toBe(1);
    expect(warn.severity).toBe('danger');

    // 6. Done
    const doneData = parse(await doneTool(config).handler({
      task_id: taskId,
      actual_tokens: 10500,
      reflection: 'PKCE flow was more complex than expected; Safari CORS issue requires server-side proxy workaround.',
      files_touched: ['src/auth/callback.ts', 'src/auth/oauth.ts', 'src/middleware/cors.ts'],
      warnings: [{ scope: 'src/auth/oauth.ts', warning: 'Token refresh not implemented yet', severity: 'caution' }]
    }));
    expect(doneData.actual_tokens).toBe(10500);
    expect(doneData.estimated_tokens).toBe(8000);
    // delta_percent = (10500-8000)/8000*100 = 31.25%
    expect(doneData.delta_percent).toBeCloseTo(31.25, 0);

    task = db.prepare('SELECT status FROM tasks WHERE id = ?').get(taskId) as { status: string };
    expect(task.status).toBe('done');

    // Verify file_history
    const files = db.prepare('SELECT file_path FROM file_history WHERE task_id = ?').all(taskId) as { file_path: string }[];
    expect(files).toHaveLength(3);

    // Verify session totals updated
    const session = db.prepare('SELECT total_tokens, total_cost_usd FROM sessions WHERE id = ?').get(sessionId) as { total_tokens: number; total_cost_usd: number };
    expect(session.total_tokens).toBe(10500);
    expect(session.total_cost_usd).toBeGreaterThan(0);
  });

  it('preflight shows warning created during task', async () => {
    // Create and complete a task that touches a file with a warning
    const estData = parse(await estimateTool(sessionId, config).handler({
      name: 'Auth callback fix', category: 'fix', estimated_tokens: 2000, confidence: 'high'
    }));
    const taskId = estData.task_id;
    await beginTool(sessionId).handler({ task_id: taskId });
    await logTool().handler({
      task_id: taskId,
      type: 'stuck',
      content: 'Session cookie not persisted in Firefox',
      create_warning: true,
      warning_scope: 'src/session.ts',
      warning_severity: 'caution'
    });
    await doneTool(config).handler({
      task_id: taskId,
      actual_tokens: 2200,
      reflection: 'Workaround applied',
      files_touched: ['src/session.ts']
    });

    // Preflight should show the warning
    const preData = parse(await preflightTool().handler({
      intent: 'modify session handling',
      files: ['src/session.ts'],
      detail: 'summary'
    }));
    expect(preData.flags).toContain('has_warnings');
    expect(preData.files['src/session.ts'].top_warning).toContain('Firefox');
  });

  it('cost_check reflects completed task', async () => {
    const estData = parse(await estimateTool(sessionId, config).handler({
      name: 'Cost test task', category: 'test', estimated_tokens: 1000, confidence: 'high'
    }));
    await beginTool(sessionId).handler({ task_id: estData.task_id });
    await doneTool(config).handler({
      task_id: estData.task_id,
      actual_tokens: 1000,
      reflection: 'Perfect estimate'
    });

    const costData = parse(await costCheckTool().handler({ period: 'all' }));
    expect(costData.tasks_completed).toBe(1);
    expect(costData.total_tokens).toBe(1000);
    expect(costData.estimation_accuracy_percent).toBe(100);
  });

  it('recall finds task by keyword', async () => {
    const estData = parse(await estimateTool(sessionId, config).handler({
      name: 'Implement OAuth token refresh', category: 'feature', estimated_tokens: 3000, confidence: 'medium'
    }));
    await beginTool(sessionId).handler({ task_id: estData.task_id });
    await doneTool(config).handler({
      task_id: estData.task_id,
      actual_tokens: 3200,
      reflection: 'Used rotating refresh tokens for security'
    });

    const recallData = parse(await recallTool().handler({ query: 'OAuth refresh token', limit: 5 }));
    expect(recallData.results.length).toBeGreaterThan(0);
    expect(recallData.results[0].task_name).toContain('OAuth');
  });

  // ── Edge cases ────────────────────────────────────────────────────────────

  it('begin without estimate returns descriptive error', async () => {
    const result = await beginTool(sessionId).handler({ task_id: 'fake-id' });
    const data = parse(result);
    expect(data.error).toContain('fake-id');
    expect(result.isError).toBe(true);
  });

  it('done on estimated task (no begin) returns helpful error', async () => {
    const estData = parse(await estimateTool(sessionId, config).handler({
      name: 'Skipped begin', category: 'fix', estimated_tokens: 200, confidence: 'high'
    }));
    const result = await doneTool(config).handler({
      task_id: estData.task_id,
      actual_tokens: 200,
      reflection: 'done'
    });
    const data = parse(result);
    expect(data.error).toContain('begin');
    expect(result.isError).toBe(true);
  });

  it('done on abandoned task returns error', async () => {
    const db = getDB();
    const estData = parse(await estimateTool(sessionId, config).handler({
      name: 'Abandoned', category: 'fix', estimated_tokens: 100, confidence: 'high'
    }));
    db.prepare("UPDATE tasks SET status='abandoned' WHERE id = ?").run(estData.task_id);
    const result = await doneTool(config).handler({
      task_id: estData.task_id,
      actual_tokens: 100,
      reflection: 'should fail'
    });
    expect(result.isError).toBe(true);
  });

  it('log on estimated task (not active) returns error', async () => {
    const estData = parse(await estimateTool(sessionId, config).handler({
      name: 'Not started', category: 'docs', estimated_tokens: 100, confidence: 'high'
    }));
    const result = await logTool().handler({
      task_id: estData.task_id,
      type: 'note',
      content: 'Some note',
      warning_severity: 'caution'
    });
    expect(result.isError).toBe(true);
  });

  it('preflight with no history returns all-empty response', async () => {
    const data = parse(await preflightTool().handler({
      intent: 'do something new',
      files: ['src/new-file.ts'],
      tags: ['backend'],
      detail: 'summary'
    }));
    expect(data.suggested_estimate).toBeNull();
    expect(data.flags).not.toContain('has_warnings');
    expect(data.similar_tasks.count).toBe(0);
  });

  it('recall with no matches returns empty results', async () => {
    const data = parse(await recallTool().handler({ query: 'zzz-nothing-matches-this', limit: 5 }));
    expect(data.results).toEqual([]);
  });

  it('cost_check on empty DB returns zeros with 100% accuracy', async () => {
    const data = parse(await costCheckTool().handler({ period: 'all' }));
    expect(data.total_tokens).toBe(0);
    expect(data.tasks_completed).toBe(0);
    expect(data.estimation_accuracy_percent).toBe(100);
  });

  it('stores and retrieves unicode task names correctly', async () => {
    const name = '修复 authentication bug 🔐';
    const estData = parse(await estimateTool(sessionId, config).handler({
      name, category: 'fix', estimated_tokens: 500, confidence: 'high'
    }));
    const db = getDB();
    const task = db.prepare('SELECT name FROM tasks WHERE id = ?').get(estData.task_id) as { name: string };
    expect(task.name).toBe(name);
  });

  it('handles extremely long reflection without truncation', async () => {
    const estData = parse(await estimateTool(sessionId, config).handler({
      name: 'Long task', category: 'docs', estimated_tokens: 500, confidence: 'medium'
    }));
    await beginTool(sessionId).handler({ task_id: estData.task_id });
    const longReflection = 'x'.repeat(10000);
    await doneTool(config).handler({
      task_id: estData.task_id,
      actual_tokens: 500,
      reflection: longReflection
    });
    const db = getDB();
    const task = db.prepare('SELECT reflection FROM tasks WHERE id = ?').get(estData.task_id) as { reflection: string };
    expect(task.reflection).toHaveLength(10000);
  });
});
