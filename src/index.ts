import { initDB, closeDB } from './db/store.js';
import { startMCPServer, getCurrentSessionId } from './mcp/server.js';
import { startDashboard } from './dashboard/server.js';
import { closeSession } from './mcp/session.js';
import { loadConfig } from './utils/config.js';

async function main() {
  const config = loadConfig();

  // Step 1: Initialize database
  initDB(config.db_path);

  // Step 2: Start HTTP dashboard (async, non-blocking)
  // MUST happen before MCP server starts.
  // All output goes to stderr — never stdout.
  try {
    await startDashboard(config.dashboard_port);
    console.error(`Dashboard: http://127.0.0.1:${config.dashboard_port}`);
  } catch (err: unknown) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === 'EADDRINUSE') {
      console.error(`Dashboard already running on :${config.dashboard_port}, skipping.`);
    } else {
      console.error('Dashboard failed to start:', e.message);
    }
  }

  // Step 3: Register shutdown handlers before MCP blocks
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      const sessionId = getCurrentSessionId();
      closeSession(sessionId);
    } catch { /* session may not exist */ }
    closeDB();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Step 4: Start MCP server on stdio (blocks)
  // From this point NOTHING can write to stdout except MCP messages.
  console.error(`pm-tracker MCP server ready (project: ${config.project})`);
  await startMCPServer(config);
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
