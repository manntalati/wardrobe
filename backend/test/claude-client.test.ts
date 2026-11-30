import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { ClaudeAiClient } from '../src/ai/claude-client.js';
import { AiError } from '../src/ai/types.js';
import { TREND_REPORT, attributes } from './support/fakes.js';

type Params = Record<string, any>;

/** Stands in for the SDK: records each request and replays canned responses. */
function stubSdk(responses: { stream?: Params[]; parse?: Params[] }) {
  const requests: { stream: Params[]; parse: Params[] } = { stream: [], parse: [] };
  const sdk = {
    beta: {
      messages: {
        stream: (params: Params) => {
          requests.stream.push(structuredClone(params)); // the client keeps mutating `messages`
          return { finalMessage: async () => next(responses.stream, 'stream') };
        },
        parse: async (params: Params) => {
          requests.parse.push(params); // holds the zod format's functions, so can't be cloned
          return next(responses.parse, 'parse');
        },
      },
    },
  };
  return { client: new ClaudeAiClient(sdk as unknown as Anthropic, 'claude-opus-5-5'), requests };
}

function next(queue: Params[] | undefined, name: string): Params {
  const response = queue?.shift();
  if (!response) throw new Error(`unexpected ${name} call`);
  if (response instanceof Error) throw response;
  return response;
}

const searchResults = (...urls: string[]) => [
  { type: 'server_tool_use', id: 'srv_1', name: 'web_search', input: { query: 'winter trends' } },
  {
    type: 'web_search_tool_result',
    tool_use_id: 'srv_1',
    content: urls.map((url) => ({ type: 'web_search_result', url, title: url, encrypted_content: 'x', page_age: null })),
  },
];

const submit = (input: unknown, id = 'toolu_1') => ({ type: 'tool_use', id, name: 'submit_trend_report', input });

const TREND_REQUEST = { seasonLabel: 'Winter 2026–27', hemisphere: 'northern' as const, today: '2026-12-01' };

describe('ClaudeAiClient research turns', () => {
  it('sends web search plus a submit tool, with server-side refusal fallbacks', async () => {
    const { client, requests } = stubSdk({
      stream: [{ stop_reason: 'tool_use', content: [...searchResults('https://a.example.com'), submit(TREND_REPORT)] }],
    });

    await client.researchTrends(TREND_REQUEST);

    const [params] = requests.stream;
    expect(params).toMatchObject({
      model: 'claude-opus-5-5',
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      messages: [{ role: 'user', content: expect.stringContaining('Season: Winter 2026–27 (northern hemisphere)') }],
    });
    expect(params?.thinking).toBeUndefined();
    const [search, submitTool] = params?.tools;
    expect(search).toEqual({ type: 'web_search_20260209', name: 'web_search', max_uses: 6, allowed_callers: ['direct'] });
    expect(submitTool).toMatchObject({ name: 'submit_trend_report', eager_input_streaming: true });
    expect(submitTool.input_schema).toMatchObject({ type: 'object', additionalProperties: false });
    expect(submitTool.input_schema.$schema).toBeUndefined();
  });

  it('returns the submission and every URL seen in search results or citations', async () => {
    const { client } = stubSdk({
      stream: [
        {
          stop_reason: 'tool_use',
          content: [
            ...searchResults('https://a.example.com', 'https://b.example.com'),
            {
              type: 'text',
              text: 'Brown is big.',
              citations: [{ type: 'web_search_result_location', url: 'https://c.example.com', title: 'c', cited_text: '', encrypted_index: '' }],
            },
            submit(TREND_REPORT),
          ],
        },
      ],
    });

    const result = await client.researchTrends(TREND_REQUEST);

    expect(result.report).toEqual(TREND_REPORT);
    expect(result.sourceUrls).toEqual(['https://a.example.com', 'https://b.example.com', 'https://c.example.com']);
  });

  it('resumes a paused turn without adding a user message', async () => {
    const paused = { stop_reason: 'pause_turn', content: searchResults('https://a.example.com') };
    const { client, requests } = stubSdk({
      stream: [paused, { stop_reason: 'tool_use', content: [submit(TREND_REPORT)] }],
    });

    const result = await client.researchTrends(TREND_REQUEST);

    expect(result.sourceUrls).toEqual(['https://a.example.com']);
    const resumed = requests.stream[1]?.messages;
    expect(resumed).toHaveLength(2);
    expect(resumed[1]).toEqual({ role: 'assistant', content: paused.content });
  });

  it('sends schema errors back as a tool error and accepts the corrected submission', async () => {
    const { client, requests } = stubSdk({
      stream: [
        { stop_reason: 'tool_use', content: [submit({ season_label: 'Winter' }, 'toolu_bad')] },
        { stop_reason: 'tool_use', content: [submit(TREND_REPORT, 'toolu_good')] },
      ],
    });

    const result = await client.researchTrends(TREND_REQUEST);

    expect(result.report).toEqual(TREND_REPORT);
    const retry = requests.stream[1]?.messages.at(-1);
    expect(retry.role).toBe('user');
    expect(retry.content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'toolu_bad', is_error: true });
    expect(retry.content[0].content).toMatch(/summary/);
  });

  it('asks for the submission if Claude ends its turn without one', async () => {
    const { client, requests } = stubSdk({
      stream: [
        { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Here are the trends…' }] },
        { stop_reason: 'tool_use', content: [submit(TREND_REPORT)] },
      ],
    });

    await client.researchTrends(TREND_REQUEST);

    expect(requests.stream[1]?.messages.at(-1)).toEqual({
      role: 'user',
      content: 'Call submit_trend_report now with your final answer.',
    });
  });

  it('gives up after repeated turns without a submission', async () => {
    const endTurn = { stop_reason: 'end_turn', content: [{ type: 'text', text: '…' }] };
    const { client } = stubSdk({ stream: Array.from({ length: 6 }, () => structuredClone(endTurn)) });

    await expect(client.researchTrends(TREND_REQUEST)).rejects.toMatchObject({ code: 'ai_incomplete' });
  });

  it('reports refusals', async () => {
    const { client } = stubSdk({ stream: [{ stop_reason: 'refusal', content: [] }] });

    await expect(client.researchTrends(TREND_REQUEST)).rejects.toEqual(
      new AiError('ai_refused', 'Claude declined this request'),
    );
  });

  it('maps SDK errors to AiError codes', async () => {
    const { client } = stubSdk({
      stream: [new Anthropic.AuthenticationError(401, undefined, 'invalid x-api-key', new Headers())] as never,
    });

    await expect(client.researchTrends(TREND_REQUEST)).rejects.toMatchObject({ code: 'ai_auth_failed' });
  });
});

describe('ClaudeAiClient structured calls', () => {
  it('sends the photo as a base64 image at low effort and returns the parsed attributes', async () => {
    const expected = attributes({ description: 'Navy wool peacoat' });
    const { client, requests } = stubSdk({ parse: [{ stop_reason: 'end_turn', parsed_output: expected }] });

    const result = await client.describeClothing({ data: Buffer.from('jpeg-bytes'), mediaType: 'image/jpeg' });

    expect(result).toEqual(expected);
    const [params] = requests.parse;
    expect(params).toMatchObject({
      model: 'claude-opus-5-5',
      output_config: { effort: 'low' },
      fallbacks: 'default',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from('jpeg-bytes').toString('base64') } },
            { type: 'text', text: 'Describe this item.' },
          ],
        },
      ],
    });
    expect(params?.output_config.format).toBeDefined();
  });

  it('fails clearly when the output does not parse', async () => {
    const { client } = stubSdk({ parse: [{ stop_reason: 'end_turn', parsed_output: null }] });

    await expect(
      client.describeClothing({ data: Buffer.from('x'), mediaType: 'image/jpeg' }),
    ).rejects.toMatchObject({ code: 'ai_invalid_output' });
  });

  it('reports truncated output', async () => {
    const { client } = stubSdk({ parse: [{ stop_reason: 'max_tokens', parsed_output: null }] });

    await expect(
      client.describeClothing({ data: Buffer.from('x'), mediaType: 'image/jpeg' }),
    ).rejects.toMatchObject({ code: 'ai_incomplete' });
  });
});
