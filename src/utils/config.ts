import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

export interface ModelPricing {
  input_per_1k: number;
  output_per_1k: number;
}

export interface Config {
  project: string;
  dashboard_port: number;
  db_path: string;
  default_model: string;
  model_pricing: Record<string, ModelPricing>;
  context_mode: string;
  tags_preset: string[];
  estimation_buffer: number;
}

const DEFAULTS: Config = {
  project: 'unknown',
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

export function loadConfig(): Config {
  const projectDir = process.env.PM_TRACKER_PROJECT ?? process.cwd();
  const configPath = join(projectDir, '.pm-tracker.json');

  let fileConfig: Partial<Config> = {};
  if (existsSync(configPath)) {
    try {
      fileConfig = JSON.parse(readFileSync(configPath, 'utf-8')) as Partial<Config>;
    } catch {
      // malformed JSON — use defaults
    }
  }

  const config = { ...DEFAULTS, ...fileConfig };

  // Auto-detect project name from package.json if not set
  if (!fileConfig.project || fileConfig.project === 'auto-detected') {
    const pkgPath = join(projectDir, 'package.json');
    if (existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8')) as { name?: string };
        if (pkg.name) config.project = pkg.name;
      } catch {
        // ignore
      }
    }
    if (config.project === 'auto-detected' || config.project === 'unknown') {
      config.project = projectDir.split('/').pop() ?? 'unknown';
    }
  }

  // Resolve db_path relative to projectDir
  if (!config.db_path.startsWith('/')) {
    config.db_path = join(projectDir, config.db_path);
  }

  return config;
}
