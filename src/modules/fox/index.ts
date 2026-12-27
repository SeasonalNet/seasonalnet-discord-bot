import { Events } from 'discord.js';

import type { BotModule } from '../../core/types.js';
import type { FoxGuildSettings } from '../../core/config.js';
import type { AppContext } from '../../core/app-context.js';

interface FoxApiResponse {
  image?: unknown;
  link?: unknown;
}

interface LocalDateTime {
  date: string;
  time: string;
}

export function getLocalDateTime(date: Date, timezone: string): LocalDateTime {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}`,
  };
}

export async function fetchFoxImage(fetcher: typeof fetch = fetch): Promise<{ image: string; link?: string }> {
  const response = await fetcher('https://randomfox.ca/floof', {
    signal: AbortSignal.timeout(10_000),
    headers: { accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Fox image API returned HTTP ${response.status}.`);
  }

  const payload = await response.json() as FoxApiResponse;
  if (typeof payload.image !== 'string') {
    throw new Error('Fox image API response did not include an image URL.');
  }
  const image = new URL(payload.image);
  if (image.protocol !== 'https:') {
    throw new Error('Fox image API returned a non-HTTPS image URL.');
  }

  const link = typeof payload.link === 'string' ? payload.link : undefined;
  return { image: image.toString(), link };
}

async function postDailyFox(context: AppContext, guildId: string, settings: FoxGuildSettings, localDate: string): Promise<void> {
  try {
    const fox = await fetchFoxImage();
    const channel = await context.client.channels.fetch(settings.channel_id);
    if (!channel?.isSendable()) {
      throw new Error('Configured fox channel is not sendable.');
    }

    await channel.send({
      content: fox.link ? `🦊 Daily fox · <${fox.link}>` : '🦊 Daily fox',
      embeds: [{ image: { url: fox.image } }],
      allowedMentions: { parse: [] },
    });
    context.database.setFoxPostDate(guildId, localDate);
    context.logger.info('Daily fox image posted.', { guildId, channelId: channel.id, localDate, module: 'fox' });
  } catch (error) {
    context.logger.warn('Daily fox image post failed; it will retry on the next scheduler check.', {
      guildId,
      localDate,
      module: 'fox',
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export const foxModule: BotModule = {
  name: 'fox',
  register(context) {
    if (!context.settings.fox.enabled) return;

    const inFlight = new Set<string>();
    const tick = () => {
      const now = new Date();
      for (const [guildId, settings] of Object.entries(context.settings.fox.guilds)) {
        if (!settings.enabled || inFlight.has(guildId)) continue;
        const local = getLocalDateTime(now, settings.timezone);
        if (local.time < settings.time || context.database.getFoxPostDate(guildId) === local.date) continue;
        inFlight.add(guildId);
        void postDailyFox(context, guildId, settings, local.date).finally(() => inFlight.delete(guildId));
      }
    };

    context.client.once(Events.ClientReady, () => {
      tick();
      setInterval(tick, 30_000);
    });
  },
};
