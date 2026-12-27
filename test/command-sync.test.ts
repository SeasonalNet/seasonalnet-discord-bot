import assert from 'node:assert/strict';
import test from 'node:test';

import type { RESTPostAPIChatInputApplicationCommandsJSONBody } from 'discord.js';
import { syncGuildCommands, type GuildCommandRest } from '../src/core/command-sync.js';

const command: RESTPostAPIChatInputApplicationCommandsJSONBody = {
  name: 'ping',
  description: 'Check availability.',
  type: 1,
};

test('syncs command definitions once to each distinct connected guild', async () => {
  const calls: Array<{ route: string; body: RESTPostAPIChatInputApplicationCommandsJSONBody[] }> = [];
  const rest: GuildCommandRest = {
    async put(route, options) {
      calls.push({ route, body: options.body });
    },
  };

  await syncGuildCommands(['guild-a', 'guild-a', 'guild-b'], 'client-id', [command], rest, () => {
    assert.fail('unexpected guild sync failure');
  });

  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map(({ route }) => route), [
    '/applications/client-id/guilds/guild-a/commands',
    '/applications/client-id/guilds/guild-b/commands',
  ]);
  assert.deepEqual(calls[0]?.body, [command]);
});

test('continues syncing remaining guilds when one guild sync fails', async () => {
  const attemptedGuilds: string[] = [];
  const failures: Array<{ guildId: string; error: unknown }> = [];
  const rest: GuildCommandRest = {
    async put(route) {
      const guildId = route.split('/')[4];
      attemptedGuilds.push(guildId ?? '');
      if (guildId === 'guild-a') {
        throw new Error('Discord unavailable');
      }
    },
  };

  await syncGuildCommands(['guild-a', 'guild-b'], 'client-id', [command], rest, (guildId, error) => {
    failures.push({ guildId, error });
  });

  assert.deepEqual(attemptedGuilds, ['guild-a', 'guild-b']);
  assert.equal(failures.length, 1);
  assert.equal(failures[0]?.guildId, 'guild-a');
  assert.equal((failures[0]?.error as Error).message, 'Discord unavailable');
});
