import { Routes, type RESTPostAPIChatInputApplicationCommandsJSONBody } from 'discord.js';

export interface GuildCommandRest {
  put(
    route: string,
    options: { body: RESTPostAPIChatInputApplicationCommandsJSONBody[] },
  ): Promise<unknown>;
}

export async function syncGuildCommands(
  guildIds: Iterable<string>,
  clientId: string,
  commands: RESTPostAPIChatInputApplicationCommandsJSONBody[],
  rest: GuildCommandRest,
  onGuildError: (guildId: string, error: unknown) => void,
): Promise<void> {
  for (const guildId of new Set(guildIds)) {
    try {
      await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
    } catch (error) {
      onGuildError(guildId, error);
    }
  }
}
