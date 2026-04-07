import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

describe('loadConfig', () => {
  let dir: string;
  let origEnv: string | undefined;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pm-tracker-config-'));
    origEnv = process.env.PM_TRACKER_PROJECT;
    process.env.PM_TRACKER_PROJECT = dir;
  });

  afterEach(() => {
    rmSync(dir, { recursive: true });
    if (origEnv === undefined) delete process.env.PM_TRACKER_PROJECT;
    else process.env.PM_TRACKER_PROJECT = origEnv;
  });

  it('returns defaults when .pm-tracker.json does not exist', async () => {
    const { loadConfig } = await import('../../src/utils/config.js');
    const config = loadConfig();
    expect(config.dashboard_port).toBe(5577);
    expect(config.default_model).toBe('claude-sonnet-4');
    expect(config.estimation_buffer).toBe(1.0);
  });

  it('does not crash on missing config file', async () => {
    const { loadConfig } = await import('../../src/utils/config.js');
    expect(() => loadConfig()).not.toThrow();
  });

  it('merges file config over defaults', async () => {
    writeFileSync(join(dir, '.pm-tracker.json'), JSON.stringify({
      dashboard_port: 9999,
      project: 'my-project'
    }));
    const { loadConfig } = await import('../../src/utils/config.js');
    const config = loadConfig();
    expect(config.dashboard_port).toBe(9999);
    expect(config.project).toBe('my-project');
    // Defaults preserved for unset fields
    expect(config.default_model).toBe('claude-sonnet-4');
  });

  it('resolves db_path relative to project directory', async () => {
    const { loadConfig } = await import('../../src/utils/config.js');
    const config = loadConfig();
    expect(config.db_path).toContain(dir);
    expect(config.db_path.startsWith('/')).toBe(true);
  });

  it('auto-detects project name from package.json', async () => {
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: '@myorg/my-app' }));
    const { loadConfig } = await import('../../src/utils/config.js');
    const config = loadConfig();
    expect(config.project).toBe('@myorg/my-app');
  });

  it('does not crash on malformed JSON config', async () => {
    writeFileSync(join(dir, '.pm-tracker.json'), 'not json {{{');
    const { loadConfig } = await import('../../src/utils/config.js');
    expect(() => loadConfig()).not.toThrow();
  });
});
