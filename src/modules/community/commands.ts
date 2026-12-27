import { MessageFlags, SlashCommandBuilder, type ChatInputCommandInteraction } from 'discord.js';

import type { AppContext } from '../../core/app-context.js';
import type { BotModule, ChatCommand } from '../../core/types.js';
import { infoEmbed, successEmbed } from '../../ui/embeds.js';

const faqEntries = [
  { title: 'Getting help', text: 'Use `/help` to see the bot commands available to you. Commands are filtered by your server permissions.' },
  { title: 'Ping and health', text: 'Use `/ping` to check Discord latency. Staff can use `/health` for bot and upstream status.' },
  { title: 'Moderation audit', text: 'Authorized staff can use `/audit`, `/modlog`, `/history`, and `/case` to review moderation activity.' },
  { title: 'Member information', text: 'Use `/whoami` to view your effective bot scopes in this server.' },
  { title: 'Fun command', text: 'Use `/8ball question:<text>` to get a randomized answer.' },
  { title: 'SeasonalNet assistant', text: 'Use `/ask` with a configured target to ask the SeasonalNet assistant a question.' },
  { title: 'Events', text: 'Use `/event create` to announce an event, `/event list` to browse upcoming events, and `/event rsvp` to join one.' },
  { title: 'Suggestions', text: 'Use `/suggest` to privately submit an idea to the server suggestions channel.' },
  { title: 'Privacy', text: 'The bot stores event RSVPs and suggestion routing data in its local SQLite database.' },
];

function requireGuild(interaction: ChatInputCommandInteraction): string {
  if (!interaction.guildId) throw new Error('This command can only be used in a server.');
  return interaction.guildId;
}

const eventCommand: ChatCommand = {
  name: 'event',
  scope: 'utility.use',
  guildOnly: true,
  data: new SlashCommandBuilder()
    .setName('event')
    .setDescription('Create, browse, or RSVP to community events.')
    .addSubcommand((sub) => sub.setName('create').setDescription('Create an event.').addStringOption((option) => option.setName('title').setDescription('Event title').setRequired(true).setMaxLength(100)).addStringOption((option) => option.setName('starts_at').setDescription('Start time as a Unix timestamp in seconds').setRequired(true)).addStringOption((option) => option.setName('description').setDescription('Optional event details').setMaxLength(500)))
    .addSubcommand((sub) => sub.setName('list').setDescription('List upcoming events.'))
    .addSubcommand((sub) => sub.setName('rsvp').setDescription('RSVP to an event.').addIntegerOption((option) => option.setName('id').setDescription('Event ID').setRequired(true).setMinValue(1)))
    .addSubcommand((sub) => sub.setName('cancel').setDescription('Cancel an event you created.').addIntegerOption((option) => option.setName('id').setDescription('Event ID').setRequired(true).setMinValue(1))),
  async execute(context, interaction) {
    const guildId = requireGuild(interaction);
    const subcommand = interaction.options.getSubcommand();
    if (subcommand === 'create') {
      const title = interaction.options.getString('title', true).trim();
      const startsAt = Number(interaction.options.getString('starts_at', true)) * 1000;
      if (!title || !Number.isSafeInteger(startsAt) || startsAt < Date.now() + 60_000 || startsAt > Date.now() + 365 * 24 * 60 * 60 * 1000) {
        throw new Error('Provide a title and a future Unix timestamp (between 1 minute and 1 year from now).');
      }
      const id = context.database.createCommunityEvent({ guildId, creatorId: interaction.user.id, title, description: interaction.options.getString('description')?.trim() ?? '', startsAt, channelId: interaction.channelId });
      await interaction.reply({ embeds: [successEmbed('Event created', `**${title}** · ID #${id}\n<t:${Math.floor(startsAt / 1000)}:F>\nMembers can RSVP using the event RSVP command for ID #${id}.`)] });
      return;
    }
    if (subcommand === 'list') {
      const events = context.database.listCommunityEvents(guildId, Date.now());
      const description = events.length ? events.map((event) => `**#${event.id} · ${event.title}**\n<t:${Math.floor(event.startsAt / 1000)}:F> · ${context.database.getEventRsvps(event.id, guildId).length} RSVP(s)${event.description ? `\n${event.description}` : ''}`).join('\n\n') : 'No upcoming events are scheduled.';
      await interaction.reply({ embeds: [infoEmbed('Upcoming events', description)], flags: MessageFlags.Ephemeral });
      return;
    }
    const id = interaction.options.getInteger('id', true);
    if (subcommand === 'rsvp') {
      if (!context.database.addEventRsvp(id, guildId, interaction.user.id)) throw new Error('That event was not found or has been cancelled.');
      await interaction.reply({ embeds: [successEmbed('RSVP saved', `You are on the RSVP list for event #${id}. A reminder will be sent by direct message about one hour before it starts.`)], flags: MessageFlags.Ephemeral });
      return;
    }
    if (!context.database.cancelCommunityEvent(id, guildId, interaction.user.id)) throw new Error('You can only cancel an event you created, and it must still be active.');
    await interaction.reply({ embeds: [successEmbed('Event cancelled', `Event #${id} was cancelled.`)], flags: MessageFlags.Ephemeral });
  },
};

const faqCommand: ChatCommand = {
  name: 'search',
  scope: 'utility.use',
  data: new SlashCommandBuilder().setName('search').setDescription('Search bot commands and community FAQs.').addStringOption((option) => option.setName('query').setDescription('Words to search').setRequired(true).setMaxLength(100)),
  async execute(_context, interaction) {
    const query = interaction.options.getString('query', true).trim().toLowerCase();
    if (!query) throw new Error('Enter at least one search term.');
    const terms = query.split(/\\s+/).filter(Boolean);
    const results = faqEntries.filter((entry) => {
      const searchable = `${entry.title} ${entry.text}`.toLowerCase();
      return terms.every((term) => searchable.includes(term));
    });
    const description = results.length ? results.map((entry) => `**${entry.title}**\n${entry.text}`).join('\n\n') : 'No matching FAQ entry found. Try `/help` to browse available commands.';
    await interaction.reply({ embeds: [infoEmbed('Search results', description)], flags: MessageFlags.Ephemeral });
  },
};

const suggestionCommand: ChatCommand = {
  name: 'suggest',
  scope: 'utility.use',
  guildOnly: true,
  data: new SlashCommandBuilder().setName('suggest').setDescription('Privately submit an idea for this server.').addStringOption((option) => option.setName('idea').setDescription('Your suggestion').setRequired(true).setMinLength(5).setMaxLength(1000)),
  async execute(context, interaction) {
    const guildId = requireGuild(interaction);
    const destination = context.settings.community.suggestions.guilds[guildId]?.channel_id;
    if (!destination) throw new Error('Suggestions are not configured for this server yet.');
    const channel = await context.client.channels.fetch(destination);
    if (!channel?.isTextBased() || !('send' in channel)) throw new Error('The configured suggestions channel is unavailable.');
    const idea = interaction.options.getString('idea', true).trim();
    if (!idea) throw new Error('Suggestion cannot be empty.');
    const message = await channel.send({ embeds: [infoEmbed('Member suggestion', idea)], allowedMentions: { parse: [] } });
    const suggestionId = context.database.saveSuggestion({ guildId, userId: interaction.user.id, messageId: message.id, content: idea });
    let threadLink = '';
    try {
      const thread = await message.startThread({
        name: `Suggestion #${suggestionId}: ${idea}`.slice(0, 100),
        autoArchiveDuration: 1440,
      });
      threadLink = ` Discussion: ${thread}.`;
    } catch (error) {
      context.logger.warn('Could not open a public thread for suggestion.', {
        guildId,
        suggestionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    await interaction.reply({ embeds: [successEmbed('Suggestion sent', `Your suggestion was sent to the community suggestions channel.${threadLink}`)], flags: MessageFlags.Ephemeral });
  },
};

export const communityModule: BotModule = {
  name: 'community',
  commands: [eventCommand, faqCommand, suggestionCommand],
  register(context: AppContext) {
    const remindersInFlight = new Set<number>();
    const timer = setInterval(() => {
      if (!context.client.isReady()) return;
      for (const event of context.database.getDueCommunityReminders(Date.now())) {
        if (remindersInFlight.has(event.id)) continue;
        remindersInFlight.add(event.id);
        const attendees = context.database.getEventRsvps(event.id, event.guildId);
        void Promise.all(attendees.map(async (userId) => {
          const user = await context.client.users.fetch(userId).catch(() => null);
          await user?.send({ embeds: [infoEmbed('Event reminder', `**${event.title}** starts <t:${Math.floor(event.startsAt / 1000)}:R>.${event.description ? `\n${event.description}` : ''}`)] }).catch(() => undefined);
        })).then(() => context.database.markCommunityReminderSent(event.id)).finally(() => remindersInFlight.delete(event.id));
      }
    }, 60_000);
    timer.unref();
  },
};
