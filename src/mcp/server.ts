import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { initDB, getDB } from '../db/store.js';
import { initSession } from './session.js';
import type { Config } from '../utils/config.js';
import { estimateTool } from './tools/estimate.js';
import { beginTool } from './tools/begin.js';
import { logTool } from './tools/log.js';
import { doneTool } from './tools/done.js';
import { abortTool } from './tools/abort.js';
import { preflightTool } from './tools/preflight.js';
import { recallTool } from './tools/recall.js';
import { costCheckTool } from './tools/cost_check.js';

let currentSessionId: string | null = null;

export function getCurrentSessionId(): string {
  if (!currentSessionId) throw new Error('No active session');
  return currentSessionId;
}

export async function startMCPServer(config: Config): Promise<void> {
  const server = new McpServer({
    name: 'pm-tracker',
    version: '1.0.0'
  });

  currentSessionId = initSession(config);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function registerTool(tool: { name: string; description: string; schema: Record<string, any>; handler: (...args: any[]) => any }) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.schema },
      tool.handler
    );
  }

  registerTool(estimateTool(currentSessionId, config));
  registerTool(beginTool(currentSessionId));
  registerTool(logTool());
  registerTool(doneTool(config));
  registerTool(abortTool(config));
  registerTool(preflightTool());
  registerTool(recallTool());
  registerTool(costCheckTool());

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
