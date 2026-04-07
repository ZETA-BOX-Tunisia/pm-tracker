import { describe, it, expect } from 'vitest';
import { tokensToUSD, resolveModel } from '../../src/utils/cost.js';

const pricing = {
  'claude-sonnet-4': { input_per_1k: 0.003, output_per_1k: 0.015 },
  'claude-opus-4': { input_per_1k: 0.015, output_per_1k: 0.075 }
};

describe('tokensToUSD', () => {
  it('calculates cost correctly for sonnet-4 at 1000 tokens', () => {
    // 400 input * 0.003/1k + 600 output * 0.015/1k = 0.0012 + 0.009 = 0.0102
    const cost = tokensToUSD(1000, 'claude-sonnet-4', pricing);
    expect(cost).toBeCloseTo(0.0102, 4);
  });

  it('calculates cost correctly for opus-4 at 1000 tokens', () => {
    // 400 input * 0.015/1k + 600 output * 0.075/1k = 0.006 + 0.045 = 0.051
    const cost = tokensToUSD(1000, 'claude-opus-4', pricing);
    expect(cost).toBeCloseTo(0.051, 4);
  });

  it('falls back to sonnet-4 pricing for unknown model', () => {
    const cost = tokensToUSD(1000, 'claude-unknown-99', pricing);
    expect(cost).toBeCloseTo(0.0102, 4);
  });

  it('returns 0 for 0 tokens', () => {
    const cost = tokensToUSD(0, 'claude-sonnet-4', pricing);
    expect(cost).toBe(0);
  });

  it('scales linearly with token count', () => {
    const cost1k = tokensToUSD(1000, 'claude-sonnet-4', pricing);
    const cost10k = tokensToUSD(10000, 'claude-sonnet-4', pricing);
    expect(cost10k).toBeCloseTo(cost1k * 10, 5);
  });
});

describe('resolveModel', () => {
  it('returns explicit model when provided', () => {
    expect(resolveModel('claude-opus-4', 'claude-sonnet-4', 'claude-sonnet-4')).toBe('claude-opus-4');
  });

  it('falls back to session model when no explicit model', () => {
    expect(resolveModel(undefined, 'claude-opus-4', 'claude-sonnet-4')).toBe('claude-opus-4');
  });

  it('falls back to config default when no explicit or session model', () => {
    expect(resolveModel(undefined, undefined, 'claude-sonnet-4')).toBe('claude-sonnet-4');
  });

  it('falls back to hardcoded default when nothing provided', () => {
    expect(resolveModel(undefined, undefined, undefined)).toBe('claude-sonnet-4');
  });
});
