import http from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleAPI } from './api.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json'
};

export function startDashboard(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const staticDir = join(__dirname, 'static');

    const server = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, PATCH, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const url = new URL(req.url ?? '/', `http://localhost:${port}`);

      if (url.pathname.startsWith('/api/')) {
        handleAPI(req, res, url);
        return;
      }

      let filePath = url.pathname === '/'
        ? join(staticDir, 'index.html')
        : join(staticDir, url.pathname);

      // Prevent path traversal
      if (!filePath.startsWith(staticDir)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      const ext = extname(filePath);
      if (existsSync(filePath)) {
        res.writeHead(200, { 'Content-Type': CONTENT_TYPES[ext] ?? 'text/plain' });
        createReadStream(filePath).pipe(res);
      } else {
        res.writeHead(404);
        res.end('Not found');
      }
    });

    // CRITICAL: Bind to 127.0.0.1 only — never 0.0.0.0
    server.listen(port, '127.0.0.1', () => resolve());
    server.on('error', (err) => reject(err));
  });
}
