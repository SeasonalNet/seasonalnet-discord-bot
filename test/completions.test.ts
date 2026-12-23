import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  AnthropicCompatibleClient,
  OpenAICompatibleClient,
} from '../src/integrations/completions.js';

const originalFetch = globalThis.fetch;

test.afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('OpenAI-compatible client sends chat completions requests and normalizes responses', async () => {
  let request: { url: string; init?: RequestInit } | undefined;
  globalThis.fetch = async (input, init) => {
    request = { url: String(input), init };
    return new Response(JSON.stringify({
      model: 'llama-3',
      choices: [{ message: { content: 'hello' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const result = await new OpenAICompatibleClient('http://llama.local/v1', 'secret').complete({
    model: 'llama-3',
    messages: [{ role: 'user', content: 'hi' }],
    max_completion_tokens: 77,
  });

  assert.equal(request?.url, 'http://llama.local/v1/chat/completions');
  assert.equal(request?.init?.headers && new Headers(request.init.headers).get('authorization'), 'Bearer secret');
  assert.deepEqual(JSON.parse(String(request?.init?.body)), {
    model: 'llama-3',
    messages: [{ role: 'user', content: 'hi' }],
    max_completion_tokens: 77,
    stream: false,
  });
  assert.deepEqual(result, {
    text: 'hello',
    model: 'llama-3',
    finish_reason: 'stop',
    usage: { input_tokens: 3, output_tokens: 2, total_tokens: 5 },
  });
});

test('Anthropic-compatible client translates system messages and normalizes responses', async () => {
  let request: { url: string; init?: RequestInit } | undefined;
  globalThis.fetch = async (input, init) => {
    request = { url: String(input), init };
    return new Response(JSON.stringify({
      model: 'claude-compatible',
      content: [{ type: 'text', text: 'hello' }, { type: 'thinking', text: 'ignored' }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 4, output_tokens: 6 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const result = await new AnthropicCompatibleClient('http://anthropic.local/v1', 'secret').complete({
    model: 'claude-compatible',
    messages: [
      { role: 'system', content: 'Be concise.' },
      { role: 'user', content: 'hi' },
    ],
    max_tokens: 77,
  });

  const headers = new Headers(request?.init?.headers);
  assert.equal(request?.url, 'http://anthropic.local/v1/messages');
  assert.equal(headers.get('x-api-key'), 'secret');
  assert.equal(headers.get('anthropic-version'), '2026-10-21');
  assert.deepEqual(JSON.parse(String(request?.init?.body)), {
    model: 'claude-compatible',
    max_tokens: 77,
    system: 'Be concise.',
    messages: [{ role: 'user', content: 'hi' }],
  });
  assert.deepEqual(result, {
    text: 'hello',
    model: 'claude-compatible',
    finish_reason: 'end_turn',
    usage: { input_tokens: 4, output_tokens: 6, total_tokens: 10 },
  });
});
