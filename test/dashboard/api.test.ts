import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import http from 'node:http';
import { initDB, closeDB } from '../../src/db/store.js';
import { initSession } from '../../src/mcp/session.js';
import { estimateTool } from '../../src/mcp/tools/estimate.js';
import { beginTool } from '../../src/mcp/tools/begin.js';
import { doneTool } from '../../src/mcp/tools/done.js';
import { startDashboard } from '../../src/dashboard/server.js';
import type { Config } from '../../src/utils/config.js';

const config: Config = {
  project: 'test',
  dashboard_port: 0,
  db_path: ':memory:',
  default_model: 'claude-sonnet-4',
  model_pricing: { 'claude-sonnet-4': { input_per_1k: 0.003, output_per_1k: 0.015 } },
  context_mode: 'light',
  tags_preset: [],
  estimation_buffer: 1.0
};

async function get(port: number, path: string): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}${path}`, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode ?? 0, body: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode ?? 0, body: data });
        }
      });
    }).on('error', reject);
  });
}

async function patch(port: number, path: string, body: unknown): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = http.request({
      hostname: '127.0.0.1', port, path, method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode ?? 0, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode ?? 0, body: data }); }
      });
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

describe('dashboard API', () => {
  let port: number;
  let server: http.Server;
  let sessionId: string;

  beforeEach(async () => {
    initDB(':memory:');
    sessionId = initSession(config);

    // Use a random port
    await new Promise<void>((resolve) => {
      server = http.createServer();
      server.listen(0, '127.0.0.1', () => {
        port = (server.address() as { port: number }).port;
        server.close(resolve);
      });
    });

    // Start actual dashboard on that port
    await startDashboard(port);
  });

  afterEach(() => {
    closeDB();
  });

  it('GET /api/tasks returns array', async () => {
    const { status, body } = await get(port, '/api/tasks');
    expect(status).toBe(200);
    expect(Array.isArray(body)).toBe(true);
  });

  it('GET /api/tasks/:id returns 404 for unknown id', async () => {
    const { status } = await get(port, '/api/tasks/nonexistent');
    expect(status).toBe(404);
  });

  it('GET /api/tasks/:id returns task with entries', async () => {
    const estResult = await estimateTool(sessionId, config).handler({
      name: 'Test task', category: 'feature', estimated_tokens: 1000, confidence: 'medium'
    });
    const taskId = (JSON.parse((estResult.content[0] as { text: string }).text)).task_id;

    const { status, body } = await get(port, `/api/tasks/${taskId}`);
    expect(status).toBe(200);
    expect((body as { id: string }).id).toBe(taskId);
    expect(Array.isArray((body as { entries: unknown[] }).entries)).toBe(true);
  });

  it('PATCH /api/warnings/:id dismisses warning', async () => {
    const db = (await import('../../src/db/store.js')).getDB();
    db.prepare("INSERT INTO warnings (id, scope, warning, severity, active) VALUES ('w1', 'src/file.ts', 'Bad thing', 'caution', 1)").run();

    const { status, body } = await patch(port, '/api/warnings/w1', { active: false });
    expect(status).toBe(200);
    expect((body as { active: number }).active).toBe(0);
  });

  it('PATCH /api/warnings/:id returns 404 for unknown id', async () => {
    const { status } = await patch(port, '/api/warnings/nonexistent', { active: false });
    expect(status).toBe(404);
  });

  it('GET /api/stats returns stats object', async () => {
    const { status, body } = await get(port, '/api/stats');
    expect(status).toBe(200);
    expect(typeof (body as { total_tasks: number }).total_tasks).toBe('number');
  });

  it('GET /api/costs/all returns cost summary', async () => {
    const { status, body } = await get(port, '/api/costs/all');
    expect(status).toBe(200);
    expect((body as { period: string }).period).toBe('all');
  });

  it('GET /api/export/json returns JSON attachment', async () => {
    await new Promise<void>((resolve, reject) => {
      http.get(`http://127.0.0.1:${port}/api/export/json`, (res) => {
        expect(res.statusCode).toBe(200);
        expect(res.headers['content-disposition']).toContain('pm-tracker-export.json');
        res.resume();
        res.on('end', resolve);
      }).on('error', reject);
    });
  });
});
