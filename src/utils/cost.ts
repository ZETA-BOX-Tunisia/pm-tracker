import type { ModelPricing } from './config.js';

export function resolveModel(
  explicit?: string,
  sessionModel?: string,
  configDefault?: string
): string {
  return explicit ?? sessionModel ?? configDefault ?? 'claude-sonnet-4';
}

// Assume 40% input, 60% output split
export function tokensToUSD(
  tokens: number,
  model: string,
  pricing: Record<string, ModelPricing>
): number {
  const rates = pricing[model] ?? pricing['claude-sonnet-4'] ?? {
    input_per_1k: 0.003,
    output_per_1k: 0.015
  };
  const inputTokens = Math.round(tokens * 0.4);
  const outputTokens = Math.round(tokens * 0.6);
  return Number(
    ((inputTokens / 1000) * rates.input_per_1k +
      (outputTokens / 1000) * rates.output_per_1k).toFixed(6)
  );
}
