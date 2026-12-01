import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import {
  ClothingAttributesSchema,
  DetectedItemsSchema,
  OutfitPlanSchema,
  ShoppingPlanSchema,
  TrendReportSchema,
  type ClothingAttributes,
  type DetectedItems,
  type OutfitPlan,
  type ShoppingPlan,
  type TrendReport,
} from './schemas.js';
import type { AiClient, OutfitRequest, ShoppingRequest, TrendRequest } from './types.js';
import { AiError } from './types.js';
import {
  DETECTION_SYSTEM_PROMPT,
  OUTFIT_SYSTEM_PROMPT,
  SHOPPING_SYSTEM_PROMPT,
  TAGGING_SYSTEM_PROMPT,
  TREND_SYSTEM_PROMPT,
  outfitUserPrompt,
  shoppingUserPrompt,
  trendUserPrompt,
} from './prompts.js';

type Effort = 'low' | 'medium' | 'high';

// On a policy decline, the API retries the same request on the model's default
// fallback inside the same call instead of returning a refusal.
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
// Long research turns can pause; each resume is one more request.
const MAX_RESEARCH_TURNS = 6;

export class ClaudeAiClient implements AiClient {
  constructor(
    private readonly client: Anthropic,
    private readonly model: string,
  ) {}

  async describeClothing(image: { data: Buffer; mediaType: 'image/jpeg' }): Promise<ClothingAttributes> {
    return this.parse({
      system: TAGGING_SYSTEM_PROMPT,
      effort: 'low',
      schema: ClothingAttributesSchema,
      content: [
        {
          type: 'image',
          source: { type: 'base64', media_type: image.mediaType, data: image.data.toString('base64') },
        },
        { type: 'text', text: 'Describe this item.' },
      ],
    });
  }

  async detectItems(image: { data: Buffer; mediaType: 'image/jpeg' }): Promise<DetectedItems> {
    return this.parse({
      system: DETECTION_SYSTEM_PROMPT,
      effort: 'medium',
      schema: DetectedItemsSchema,
      content: [
        {
          type: 'image',
          source: { type: 'base64', media_type: image.mediaType, data: image.data.toString('base64') },
        },
        { type: 'text', text: 'Find and describe every wearable item in this photo.' },
      ],
    });
  }

  async suggestOutfits(request: OutfitRequest): Promise<OutfitPlan> {
    return this.parse({
      system: OUTFIT_SYSTEM_PROMPT,
      effort: 'medium',
      schema: OutfitPlanSchema,
      content: [{ type: 'text', text: outfitUserPrompt(request) }],
    });
  }

  async researchTrends(request: TrendRequest): Promise<{ report: TrendReport; sourceUrls: string[] }> {
    const { result, sourceUrls } = await this.research({
      system: TREND_SYSTEM_PROMPT,
      prompt: trendUserPrompt(request),
      maxSearches: 6,
      submitTool: {
        name: 'submit_trend_report',
        description: 'Submit the finished trend report. Call this exactly once, after researching.',
        schema: TrendReportSchema,
      },
    });
    return { report: result, sourceUrls };
  }

  async findPieces(request: ShoppingRequest): Promise<{ plan: ShoppingPlan; sourceUrls: string[] }> {
    const { result, sourceUrls } = await this.research({
      system: SHOPPING_SYSTEM_PROMPT,
      prompt: shoppingUserPrompt(request),
      maxSearches: 10,
      submitTool: {
        name: 'submit_shopping_suggestions',
        description: 'Submit the finished shopping suggestions. Call this exactly once, after searching.',
        schema: ShoppingPlanSchema,
      },
    });
    return { plan: result, sourceUrls };
  }

  /** One request whose answer must match `schema` (structured outputs). */
  private async parse<T>(options: {
    system: string;
    effort: Effort;
    schema: z.ZodType<T>;
    content: Anthropic.Beta.BetaContentBlockParam[];
  }): Promise<T> {
    const response = await this.call(() =>
      this.client.beta.messages.parse({
        model: this.model,
        max_tokens: 16000,
        system: options.system,
        messages: [{ role: 'user', content: options.content }],
        output_config: { effort: options.effort, format: betaZodOutputFormat(options.schema) },
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
      }),
    );
    assertNotRefused(response.stop_reason);
    if (response.stop_reason === 'max_tokens') {
      throw new AiError('ai_incomplete', 'Claude ran out of output tokens before finishing');
    }
    if (!response.parsed_output) {
      throw new AiError('ai_invalid_output', 'Claude returned output that does not match the expected shape');
    }
    return response.parsed_output as T;
  }

  /**
   * A web-search research turn that ends when Claude calls the submit tool with
   * input matching `schema`. Returns that input plus every URL that appeared in
   * the search results, so callers can drop links Claude didn't actually find.
   */
  private async research<T>(options: {
    system: string;
    prompt: string;
    maxSearches: number;
    submitTool: { name: string; description: string; schema: z.ZodType<T> };
  }): Promise<{ result: T; sourceUrls: string[] }> {
    const { submitTool } = options;
    const tools: Anthropic.Beta.BetaToolUnion[] = [
      {
        type: 'web_search_20260209',
        name: 'web_search',
        max_uses: options.maxSearches,
        // Direct calls only, so every result (and its URL) comes back in the
        // response and links can be checked against them.
        allowed_callers: ['direct'],
      },
      {
        name: submitTool.name,
        description: submitTool.description,
        input_schema: toInputSchema(submitTool.schema),
        eager_input_streaming: true,
      },
    ];
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: options.prompt }];
    const sourceUrls = new Set<string>();

    for (let turn = 0; turn < MAX_RESEARCH_TURNS; turn++) {
      const response = await this.call(() =>
        this.client.beta.messages
          .stream({
            model: this.model,
            max_tokens: 64000,
            system: options.system,
            messages,
            tools,
            output_config: { effort: 'medium' },
            betas: [FALLBACK_BETA],
            fallbacks: 'default',
          })
          .finalMessage(),
      );
      collectSourceUrls(response.content, sourceUrls);
      assertNotRefused(response.stop_reason);
      messages.push({ role: 'assistant', content: response.content as Anthropic.Beta.BetaContentBlockParam[] });

      const submission = response.content.find(
        (block): block is Anthropic.Beta.BetaToolUseBlock =>
          block.type === 'tool_use' && block.name === submitTool.name,
      );
      if (submission) {
        // Eager input streaming means the API doesn't validate tool input; do it here.
        const parsed = submitTool.schema.safeParse(submission.input);
        if (parsed.success) return { result: parsed.data, sourceUrls: [...sourceUrls] };
        messages.push({
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: submission.id,
              is_error: true,
              content: `The input didn't match the schema:\n${z.prettifyError(parsed.error)}\nCall ${submitTool.name} again with corrected input.`,
            },
          ],
        });
        continue;
      }

      if (response.stop_reason === 'pause_turn') continue; // The server resumes from the trailing tool call.
      if (response.stop_reason === 'max_tokens') {
        throw new AiError('ai_incomplete', 'Claude ran out of output tokens before finishing');
      }
      messages.push({ role: 'user', content: `Call ${submitTool.name} now with your final answer.` });
    }

    throw new AiError('ai_incomplete', `Claude did not call ${submitTool.name} within ${MAX_RESEARCH_TURNS} turns`);
  }

  private async call<R>(fn: () => Promise<R>): Promise<R> {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) {
        throw new AiError('ai_auth_failed', 'The Anthropic API key was rejected', { cause: err });
      }
      if (err instanceof Anthropic.RateLimitError) {
        throw new AiError('ai_rate_limited', 'Claude is rate limited right now; try again shortly', { cause: err });
      }
      if (err instanceof Anthropic.APIError) {
        throw new AiError('ai_failed', `Claude API error${err.status ? ` ${err.status}` : ''}: ${err.message}`, {
          cause: err,
        });
      }
      throw err;
    }
  }
}

function assertNotRefused(stopReason: string | null): void {
  if (stopReason === 'refusal') {
    throw new AiError('ai_refused', 'Claude declined this request');
  }
}

function toInputSchema(schema: z.ZodType): Anthropic.Beta.BetaTool.InputSchema {
  const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(schema) as Record<string, unknown>;
  return jsonSchema as Anthropic.Beta.BetaTool.InputSchema;
}

function collectSourceUrls(content: Anthropic.Beta.BetaContentBlock[], into: Set<string>): void {
  for (const block of content) {
    if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
      for (const result of block.content) into.add(result.url);
    } else if (block.type === 'text') {
      for (const citation of block.citations ?? []) {
        if (citation.type === 'web_search_result_location') into.add(citation.url);
      }
    }
  }
}
