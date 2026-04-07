#!/usr/bin/env node
// @ts-check

import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from 'fs';
import { join, dirname } from 'path';
import { homedir } from 'os';
import { createInterface } from 'readline';

const command = process.argv[2];
const projectDir = process.env.PM_TRACKER_PROJECT ?? process.cwd();

// ── Helpers ────────────────────────────────────────────────────────────────

function readJSON(path) {
  try { return JSON.parse(readFileSync(path, 'utf-8')); }
  catch { return {}; }
}

function writeJSON(path, data) {
  const dir = dirname(path);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
}

function findSettingsPath() {
  const projectSettings = join(projectDir, '.claude', 'settings.json');
  const userSettings = join(homedir(), '.claude', 'settings.json');
  const legacySettings = join(homedir(), '.claude.json');

  if (existsSync(projectSettings)) return { path: projectSettings, read: projectSettings };
  // User-level exists but no project-level: create project-level (scoped to project)
  if (existsSync(userSettings)) return { path: projectSettings, read: null };
  // Legacy ~/.claude.json: merge into it
  if (existsSync(legacySettings)) return { path: legacySettings, read: legacySettings };
  // Nothing exists: create project-level
  return { path: projectSettings, read: null };
}

function injectMCPConfig() {
  const { path: settingsPath, read: readFrom } = findSettingsPath();
  const settings = readFrom ? readJSON(readFrom) : {};

  if (!settings.mcpServers) settings.mcpServers = {};
  settings.mcpServers['pm-tracker'] = {
    command: 'npx',
    args: ['@zetabox/pm-tracker', 'serve'],
    env: { PM_TRACKER_PROJECT: projectDir }
  };

  if (Array.isArray(settings.allowedMCPServers)) {
    if (!settings.allowedMCPServers.includes('pm-tracker')) {
      settings.allowedMCPServers.push('pm-tracker');
    }
  }

  writeJSON(settingsPath, settings);
  console.log(`✓ Added pm-tracker to ${settingsPath}`);
}

function detectProjectName() {
  const pkgPath = join(projectDir, 'package.json');
  if (existsSync(pkgPath)) {
    const pkg = readJSON(pkgPath);
    if (pkg.name) return pkg.name;
  }
  return projectDir.split('/').pop() ?? 'unknown';
}

function addToGitignore() {
  const gitignorePath = join(projectDir, '.gitignore');
  const entry = '.pm-tracker/\n';
  if (existsSync(gitignorePath)) {
    const content = readFileSync(gitignorePath, 'utf-8');
    if (content.includes('.pm-tracker')) return;
    appendFileSync(gitignorePath, `\n${entry}`);
  } else {
    writeFileSync(gitignorePath, entry);
  }
  console.log('✓ Added .pm-tracker/ to .gitignore');
}

// ── Commands ───────────────────────────────────────────────────────────────

async function handleInit() {
  const superpowers = process.argv.includes('--superpowers');

  // 1. Create .pm-tracker directory and config
  const pmDir = join(projectDir, '.pm-tracker');
  if (!existsSync(pmDir)) mkdirSync(pmDir, { recursive: true });

  const configPath = join(projectDir, '.pm-tracker.json');
  if (!existsSync(configPath)) {
    const templatePath = new URL('../templates/.pm-tracker.json', import.meta.url);
    let template;
    try {
      template = readJSON(templatePath.pathname);
    } catch {
      template = {
        project: detectProjectName(),
        dashboard_port: 5577,
        db_path: '.pm-tracker/tracker.db',
        default_model: 'claude-sonnet-4',
        model_pricing: {
          'claude-sonnet-4': { input_per_1k: 0.003, output_per_1k: 0.015 },
          'claude-opus-4': { input_per_1k: 0.015, output_per_1k: 0.075 }
        },
        context_mode: 'light',
        tags_preset: ['backend', 'frontend', 'database', 'auth', 'testing', 'devops'],
        estimation_buffer: 1.0
      };
    }
    template.project = detectProjectName();
    writeJSON(configPath, template);
    console.log('✓ Created .pm-tracker.json');
  }

  // 2. Inject MCP config into Claude Code settings
  injectMCPConfig();

  // 3. CLAUDE.md
  if (!superpowers) {
    const claudePath = join(projectDir, 'CLAUDE.md');
    const templatePath = new URL('../templates/CLAUDE.md', import.meta.url);
    let templateContent = '';
    try {
      templateContent = readFileSync(templatePath.pathname, 'utf-8');
    } catch {
      templateContent = '# PM-TRACKER — Your AI Coding Memory\n\nSee pm-tracker documentation for usage.';
    }

    const marker_start = '<!-- pm-tracker start -->';
    const marker_end = '<!-- pm-tracker end -->';
    const section = `\n\n---\n\n${marker_start}\n${templateContent}\n${marker_end}\n`;

    if (existsSync(claudePath)) {
      const existing = readFileSync(claudePath, 'utf-8');
      if (!existing.includes(marker_start)) {
        appendFileSync(claudePath, section);
        console.log('✓ Appended pm-tracker section to CLAUDE.md');
      } else {
        console.log('ℹ CLAUDE.md already has pm-tracker section, skipping');
      }
    } else {
      writeFileSync(claudePath, templateContent);
      console.log('✓ Created CLAUDE.md');
    }
  } else {
    console.log('ℹ Superpowers skill handles tracking behavior.');
    console.log('ℹ Verify Superpowers installed: /plugin list');
  }

  // 4. .gitignore
  addToGitignore();

  console.log('\n' + [
    `✓ Created .pm-tracker/tracker.db (on first serve)`,
    `✓ Created .pm-tracker.json`,
    `✓ Added pm-tracker to Claude Code MCP config`,
    superpowers ? `✗ Skipped CLAUDE.md — Superpowers mode` : `✓ CLAUDE.md prompt ready`,
    `✓ Added .pm-tracker/ to .gitignore`,
    ``,
    `Run 'pm-tracker serve' or let Claude Code auto-start it.`,
    `Dashboard: http://127.0.0.1:5577`
  ].join('\n'));
}

async function handleServe() {
  // Import and run the compiled main entry point
  // This blocks on MCP stdio
  await import('../dist/index.js');
}

async function handleStatus() {
  const { initDB, closeDB, getDB } = await import('../dist/db/store.js');
  const { loadConfig } = await import('../dist/utils/config.js');
  const config = loadConfig();
  initDB(config.db_path);
  const db = getDB();

  const sessions = db.prepare('SELECT * FROM sessions ORDER BY started_at DESC LIMIT 5').all();
  const tasks = db.prepare("SELECT COUNT(*) as cnt FROM tasks WHERE status = 'active'").get();
  const totalCost = db.prepare("SELECT COALESCE(SUM(actual_cost_usd),0) as total FROM tasks WHERE status IN ('done','abandoned')").get();

  console.log(`Project: ${config.project}`);
  console.log(`Active tasks: ${tasks.cnt}`);
  console.log(`Total cost: $${totalCost.total.toFixed(4)}`);
  console.log(`\nRecent sessions:`);
  for (const s of sessions) {
    console.log(`  ${s.started_at} — ${s.ended_at ? 'closed' : 'open'} — ${s.total_tokens} tokens ($${(s.total_cost_usd || 0).toFixed(4)})`);
  }
  closeDB();
}

async function handleExport(format = 'json') {
  if (!['json', 'csv', 'md'].includes(format)) {
    console.error(`Unknown format "${format}". Use: json, csv, md`);
    process.exit(1);
  }
  const { initDB, closeDB } = await import('../dist/db/store.js');
  const { loadConfig } = await import('../dist/utils/config.js');
  const { toJSON, toCSV, toMarkdown } = await import('../dist/utils/export.js');
  const config = loadConfig();
  initDB(config.db_path);
  const output = format === 'json' ? toJSON() : format === 'csv' ? toCSV() : toMarkdown();
  console.log(output);
  closeDB();
}

async function handleReset() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await new Promise((resolve) => {
    rl.question('Reset all pm-tracker data? This cannot be undone. Type "yes" to confirm: ', (answer) => {
      rl.close();
      if (answer.trim().toLowerCase() !== 'yes') {
        console.log('Aborted.');
        process.exit(0);
      }
      resolve(undefined);
    });
  });

  const { initDB, closeDB, getDB } = await import('../dist/db/store.js');
  const { loadConfig } = await import('../dist/utils/config.js');
  const config = loadConfig();
  initDB(config.db_path);
  const db = getDB();

  db.exec(`
    DELETE FROM warnings;
    DELETE FROM file_history;
    DELETE FROM entries;
    DELETE FROM tasks;
    DELETE FROM sessions;
    DELETE FROM _meta WHERE key = 'schema_version';
  `);
  closeDB();
  console.log('✓ Reset complete.');
}

function handleVersion() {
  const pkg = readJSON(new URL('../package.json', import.meta.url).pathname);
  console.log(`pm-tracker v${pkg.version}`);
}

// ── Dispatch ───────────────────────────────────────────────────────────────

switch (command) {
  case 'init':    handleInit().catch(err => { console.error(err); process.exit(1); }); break;
  case 'serve':   handleServe().catch(err => { console.error(err); process.exit(1); }); break;
  case 'status':  handleStatus().catch(err => { console.error(err); process.exit(1); }); break;
  case 'export':  handleExport(process.argv[3]).catch(err => { console.error(err); process.exit(1); }); break;
  case 'reset':   handleReset().catch(err => { console.error(err); process.exit(1); }); break;
  case 'version': handleVersion(); break;
  default:
    console.log('Usage: pm-tracker <init|serve|status|export|reset|version>');
    console.log('       pm-tracker init [--superpowers]');
    console.log('       pm-tracker export [json|csv|md]');
    process.exit(1);
}
