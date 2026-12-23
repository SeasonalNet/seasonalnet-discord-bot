import assert from 'node:assert/strict';
import test from 'node:test';

import { askAgent } from '../src/modules/agents/service.js';
import type { AppContext } from '../src/core/app-context.js';
import type { Settings } from '../src/core/config.js';

const settings = {
  integrations: {
    openai: { enabled: true, base_url: 'http://openai.local/v1', timeout_ms: 1000, api_key_env: 'OPENAI_KEY', default_model: 'configured-model' },
    anthropic: { enabled: false, base_url: 'http://anthropic.local/v1', timeout_ms: 1000, api_key_env: 'ANTHROPIC_KEY', default_model: '' },
    seasonal_agent: { enabled: true, base_url: 'http://agent.local', timeout_ms: 1000, bot_token_env: 'AGENT_KEY' },
  },
  agents: {
    session_mode: 'per_user_in_channel',
    max_question_length: 1500,
    default_target: 'direct',
    targets: {
      direct: { display_name: 'Direct', description: 'Direct API', provider: 'openai', model: 'target-model', enabled: true },
    },
  },
} as unknown as Settings;

test('askAgent routes direct targets and accepts a one-request model override', async () => {
  let request: { model: string; messages: unknown[] } | undefined;
  const context = {
    settings,
    completionClients: {
      openai: { complete: async (value: typeof request) => {
        request = value;
        return { text: 'answer', model: value?.model ?? 'unknown' };
      } },
    },
    database: {
      touchAgentSession() {},
      getModelPreference() { return undefined; },
    },
  } as unknown as AppContext;
  const interaction = {
    user: { id: 'user-1', username: 'tester' },
    guildId: 'guild-1',
    channelId: 'channel-1',
    channel: null,
    guild: null,
  } as never;

  const response = await askAgent(context, interaction, 'direct', 'hello', 'override-model');

  assert.equal(request?.model, 'override-model');
  assert.deepEqual(request?.messages, [{ role: 'user', content: 'hello' }]);
  assert.equal(response.reply, 'answer');
  assert.deepEqual(response.used_tools, []);
});
