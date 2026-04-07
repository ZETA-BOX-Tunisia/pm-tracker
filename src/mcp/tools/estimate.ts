import { z } from 'zod';
import { randomUUID } from 'crypto';
import { getDB } from '../../db/store.js';
import { tokensToUSD, resolveModel } from '../../utils/cost.js';
import type { Config } from '../../utils/config.js';

export const estimateSchema = {
  name: z.string().describe('Task name'),
  category: z.enum(['feature', 'fix', 'refactor', 'test', 'docs', 'debug', 'explore']),
  estimated_tokens: z.number().describe('Predicted total token cost'),
  confidence: z.enum(['low', 'medium', 'high']).default('medium'),
  tags: z.array(z.string()).optional().describe('Relevant area tags'),
  description: z.string().optional().describe('Context for future sessions'),
  model: z.string().optional().describe('Model override for cost calc')
};

export function estimateTool(
  sessionId: string,
  config: Config
) {
  return {
    name: 'estimate' as const,
    description: 'Predict token cost before starting a task. Call before begin.',
    schema: estimateSchema,
    handler: async (params: {
      name: string;
      category: string;
      estimated_tokens: number;
      confidence: string;
      tags?: string[];
      description?: string;
      model?: string;
    }) => {
      try {
        const db = getDB();
        const taskId = randomUUID();
        const model = resolveModel(params.model, undefined, config.default_model);
        const estimatedCost = tokensToUSD(params.estimated_tokens, model, config.model_pricing);

        db.prepare(`
          INSERT INTO tasks (id, session_id, name, description, category,
            estimated_tokens, estimated_cost_usd, confidence, tags, model)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          taskId,
          sessionId,
          params.name,
          params.description ?? null,
          params.category,
          params.estimated_tokens,
          estimatedCost,
          params.confidence,
          params.tags ? JSON.stringify(params.tags) : null,
          model
        );

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              task_id: taskId,
              name: params.name,
              estimated_tokens: params.estimated_tokens,
              estimated_cost_usd: estimatedCost
            })
          }]
        };
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: JSON.stringify({ error: String(err) }) }],
          isError: true
        };
      }
    }
  };
}
