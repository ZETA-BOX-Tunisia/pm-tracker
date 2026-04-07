import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.test.ts'],
    server: {
      deps: {
        external: ['better-sqlite3']
      }
    },
    isolate: true
  }
});
