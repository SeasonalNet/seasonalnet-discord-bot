import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { config as loadDotEnv } from 'dotenv';
import YAML from 'yaml';

export interface ScopeGrantMatch {
  guild_ids?: string[];
  role_ids?: string[];
  role_names?: string[];
}

export interface ScopeGrant {
  match: ScopeGrantMatch;
  scopes: string[];
}

export type ModerationNoticeAction =
  | 'warn'
  | 'note'
  | 'timeout'
  | 'untimeout'
  | 'kick'
  | 'ban'
  | 'unban'
  | 'softban';

export interface ModerationNoticeTemplate {
  enabled: boolean;
  title: string;
  body: string;
}

export type PresenceActivityType = 'Playing' | 'Watching' | 'Listening' | 'Competing';

export interface PresenceActivityEntry {
  /**
   * Supports tokens: {guild_count}, {member_count}, {command_count}
   */
  type: PresenceActivityType;
  name: string;
}

export interface PresenceConfig {
  interval_ms: number;
  activities: PresenceActivityEntry[];
}

export type AgentProvider = 'seasonal_agent' | 'openai' | 'anthropic';

export interface CompletionProviderSettings {
  enabled: boolean;
  base_url: string;
  timeout_ms: number;
  api_key_env: string;
  default_model: string;
}

export interface AgentTargetSettings {
  display_name: string;
  description: string;
  provider: AgentProvider;
  agent_profile?: string;
  model?: string;
  system_prompt?: string;
  enabled: boolean;
}

export type WelcomeMode = 'channel' | 'dm' | 'channel_and_dm';

export interface WelcomeGuildSettings {
  enabled: boolean;
  mode: WelcomeMode;
  channel_id?: string;
  mention_user: boolean;
  delete_after_seconds: number;
  title: string;
  body: string;
  footer: string;
}

export interface WelcomeConfig {
  enabled: boolean;
  guilds: Record<string, WelcomeGuildSettings>;
}

export interface FoxGuildSettings {
  enabled: boolean;
  channel_id: string;
  time: string;
  timezone: string;
}

export interface FoxConfig {
  enabled: boolean;
  guilds: Record<string, FoxGuildSettings>;
}

export interface CommunityConfig {
  suggestions: {
    guilds: Record<string, { channel_id: string }>;
  };
}

export interface Settings {
  commands: {
    auto_sync: boolean;
  };
  bot: {
    token_env: string;
    client_id_env: string;
    guild_id_env?: string;
    status: 'online' | 'idle' | 'dnd' | 'invisible';
    allowed_guild_ids: string[];
    /** @deprecated Use bot.presence.activities instead. */
    activity: string;
    presence: PresenceConfig;
  };
  database: {
    path: string;
  };
  logging: {
    level: 'debug' | 'info' | 'warn' | 'error';
  };
  scopes: {
    defaults: string[];
    grants: ScopeGrant[];
  };
  integrations: {
    seasonal_agent: {
      enabled: boolean;
      base_url: string;
      timeout_ms: number;
      bot_token_env: string;
    };
    openai: CompletionProviderSettings;
    anthropic: CompletionProviderSettings;
  };
  agents: {
    max_question_length: number;
    session_mode: 'per_user_in_channel';
    default_target: string;
    targets: Record<string, AgentTargetSettings>;
  };
  moderation: {
    max_purge_count: number;
    lock_reason: string;
    unlock_reason: string;
    dm_notices: {
      enabled: boolean;
      footer: string;
      actions: Record<ModerationNoticeAction, ModerationNoticeTemplate>;
    };
  };
  welcome: WelcomeConfig;
  fox: FoxConfig;
  community: CommunityConfig;
  cdn: {
    /** Base URL for the SeasonalNet icon CDN. Defaults to https://cdn.seasonalnet.org */
    icon_base_url: string;
  };
}

const DEFAULT_NOTICE_ACTIONS: Record<ModerationNoticeAction, ModerationNoticeTemplate> = {
  warn: {
    enabled: true,
    title: 'SeasonalNet moderation notice',
    body: [
      'A moderation action was recorded in **{guild_name}**.',
      '',
      'Action: **{action_label}**',
      'Reason: {reason}',
      'Moderator: {moderator_tag}',
      'Case: #{case_id}',
    ].join('\n'),
  },
  note: {
    enabled: true,
    title: 'SeasonalNet moderation note',
    body: [
      'A moderator recorded a note for your account in **{guild_name}**.',
      '',
      'Action: **{action_label}**',
      'Reason: {reason}',
      'Moderator: {moderator_tag}',
      'Case: #{case_id}',
    ].join('\n'),
  },
  timeout: {
    enabled: true,
    title: 'SeasonalNet timeout notice',
    body: [
      'You were timed out in **{guild_name}**.',
      '',
      'Action: **{action_label}**',
      'Duration: {duration_minutes} minute(s)',
      'Reason: {reason}',
      'Moderator: {moderator_tag}',
      'Case: #{case_id}',
    ].join('\n'),
  },
  untimeout: {
    enabled: true,
    title: 'SeasonalNet timeout update',
    body: [
      'Your timeout in **{guild_name}** was cleared.',
      '',
      'Action: **{action_label}**',
      'Reason: {reason}',
      'Moderator: {moderator_tag}',
      'Case: #{case_id}',
    ].join('\n'),
  },
  kick: {
    enabled: true,
    title: 'SeasonalNet removal notice',
    body: [
      'You were removed from **{guild_name}**.',
      '',
      'Action: **{action_label}**',
      'Reason: {reason}',
      'Moderator: {moderator_tag}',
      'Case: #{case_id}',
    ].join('\n'),
  },
  ban: {
    enabled: true,
    title: 'SeasonalNet ban notice',
    body: [
      'You were banned from **{guild_name}**.',
      '',
      'Action: **{action_label}**',
      'Reason: {reason}',
      'Moderator: {moderator_tag}',
      'Case: #{case_id}',
    ].join('\n'),
  },
  unban: {
    enabled: true,
    title: 'SeasonalNet unban notice',
    body: [
      'Your ban in **{guild_name}** was lifted.',
      '',
      'Action: **{action_label}**',
      'Reason: {reason}',
      'Moderator: {moderator_tag}',
      'Case: #{case_id}',
    ].join('\n'),
  },
  softban: {
    enabled: true,
    title: 'SeasonalNet softban notice',
    body: [
      'You were softbanned from **{guild_name}**.',
      '',
      'Action: **{action_label}**',
      'Reason: {reason}',
      'Moderator: {moderator_tag}',
      'Case: #{case_id}',
    ].join('\n'),
  },
};

const DEFAULT_PRESENCE: PresenceConfig = {
  interval_ms: 30_000,
  activities: [
    { type: 'Watching', name: 'SeasonalNet' },
  ],
};

const DEFAULT_WELCOME_GUILD: WelcomeGuildSettings = {
  enabled: false,
  mode: 'channel',
  channel_id: undefined,
  mention_user: true,
  delete_after_seconds: 0,
  title: 'Welcome to {guild_name}',
  body: [
    'Welcome, **{user_tag}**.',
    '',
    'Please read the server rules and information before chatting.',
    'You are member **#{member_count}**.',
  ].join('\n'),
  footer: 'Enjoy your stay.',
};

const DEFAULTS: Settings = {
  commands: {
    auto_sync: true,
  },
  bot: {
    token_env: 'SEASONALNET_BOT_TOKEN',
    client_id_env: 'SEASONALNET_BOT_CLIENT_ID',
    guild_id_env: 'SEASONALNET_BOT_GUILD_ID',
    activity: 'SeasonalNet workflows',
    status: 'online',
    allowed_guild_ids: [],
    presence: DEFAULT_PRESENCE,
  },
  database: {
    path: './var/seasonalnet_bot.db',
  },
  logging: {
    level: 'info',
  },
  scopes: {
    defaults: ['utility.use'],
    grants: [],
  },
  integrations: {
    seasonal_agent: {
      enabled: true,
      base_url: 'http://127.0.0.1:8765',
      timeout_ms: 30_000,
      bot_token_env: 'SEASONAL_AGENT_BOT_TOKEN',
    },
    openai: {
      enabled: false,
      base_url: 'https://api.openai.com/v1',
      timeout_ms: 30_000,
      api_key_env: 'OPENAI_API_KEY',
      default_model: '',
    },
    anthropic: {
      enabled: false,
      base_url: 'https://api.anthropic.com/v1',
      timeout_ms: 30_000,
      api_key_env: 'ANTHROPIC_API_KEY',
      default_model: '',
    },
  },
  agents: {
    max_question_length: 1500,
    session_mode: 'per_user_in_channel',
    default_target: 'seasonalnet',
    targets: {
      seasonalnet: {
        display_name: 'SeasonalNet',
        description: 'General SeasonalNet assistant workflows.',
        provider: 'seasonal_agent',
        agent_profile: 'seasonalnet',
        enabled: true,
      },
      homelab: {
        display_name: 'Homelab',
        description: 'Homelab and infrastructure inspection workflows.',
        provider: 'seasonal_agent',
        agent_profile: 'homelab',
        enabled: true,
      },
      repo: {
        display_name: 'Repo',
        description: 'Read-only repository inspection workflows.',
        provider: 'seasonal_agent',
        agent_profile: 'repo',
        enabled: true,
      },
    },
  },
  moderation: {
    max_purge_count: 100,
    lock_reason: 'Locked by SeasonalNet bot',
    unlock_reason: 'Unlocked by SeasonalNet bot',
    dm_notices: {
      enabled: true,
      footer: 'If you believe this action was made in error, contact the server staff.',
      actions: DEFAULT_NOTICE_ACTIONS,
    },
  },
  welcome: {
    enabled: false,
    guilds: {},
  },
  fox: {
    enabled: false,
    guilds: {},
  },
  community: {
    suggestions: { guilds: {} },
  },
  cdn: {
    icon_base_url: 'https://cdn.seasonalnet.org',
  },
};

export function resolveConfigPath(): string {
  const fromEnv = process.env.SEASONALNET_BOT_CONFIG;
  return path.resolve(fromEnv ?? './config.yaml');
}

function mergeNoticeActions(
  parsedActions: Partial<Record<ModerationNoticeAction, Partial<ModerationNoticeTemplate>>> | undefined,
): Record<ModerationNoticeAction, ModerationNoticeTemplate> {
  return {
    warn: { ...DEFAULT_NOTICE_ACTIONS.warn, ...(parsedActions?.warn ?? {}) },
    note: { ...DEFAULT_NOTICE_ACTIONS.note, ...(parsedActions?.note ?? {}) },
    timeout: { ...DEFAULT_NOTICE_ACTIONS.timeout, ...(parsedActions?.timeout ?? {}) },
    untimeout: { ...DEFAULT_NOTICE_ACTIONS.untimeout, ...(parsedActions?.untimeout ?? {}) },
    kick: { ...DEFAULT_NOTICE_ACTIONS.kick, ...(parsedActions?.kick ?? {}) },
    ban: { ...DEFAULT_NOTICE_ACTIONS.ban, ...(parsedActions?.ban ?? {}) },
    unban: { ...DEFAULT_NOTICE_ACTIONS.unban, ...(parsedActions?.unban ?? {}) },
    softban: { ...DEFAULT_NOTICE_ACTIONS.softban, ...(parsedActions?.softban ?? {}) },
  };
}

function mergeWelcomeGuilds(
  parsedGuilds: Record<string, Partial<WelcomeGuildSettings>> | undefined,
): Record<string, WelcomeGuildSettings> {
  if (!parsedGuilds) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(parsedGuilds).map(([guildId, value]) => [
      guildId,
      {
        ...DEFAULT_WELCOME_GUILD,
        ...value,
      },
    ]),
  );
}

export function loadSettings(): Settings {
  loadDotEnv();

  const configPath = resolveConfigPath();
  let parsed: Partial<Settings> = {};
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf8');
    parsed = YAML.parse(raw) as Partial<Settings>;
  }

  const merged: Settings = {
    ...DEFAULTS,
    ...parsed,
    commands: { ...DEFAULTS.commands, ...(parsed.commands ?? {}) },
    bot: (() => {
      const pb: Partial<Settings['bot']> = parsed.bot ?? {};
      let presence: PresenceConfig;
      if (pb.presence) {
        presence = {
          interval_ms: pb.presence.interval_ms ?? DEFAULT_PRESENCE.interval_ms,
          activities: pb.presence.activities ?? DEFAULT_PRESENCE.activities,
        };
      } else if (pb.activity) {
        presence = { interval_ms: DEFAULT_PRESENCE.interval_ms, activities: [{ type: 'Playing', name: pb.activity }] };
      } else {
        presence = DEFAULT_PRESENCE;
      }
      return { ...DEFAULTS.bot, ...pb, presence };
    })(),
    database: { ...DEFAULTS.database, ...(parsed.database ?? {}) },
    logging: { ...DEFAULTS.logging, ...(parsed.logging ?? {}) },
    scopes: {
      defaults: parsed.scopes?.defaults ?? DEFAULTS.scopes.defaults,
      grants: parsed.scopes?.grants ?? DEFAULTS.scopes.grants,
    },
    integrations: {
      seasonal_agent: {
        ...DEFAULTS.integrations.seasonal_agent,
        ...(parsed.integrations?.seasonal_agent ?? {}),
      },
      openai: {
        ...DEFAULTS.integrations.openai,
        ...(parsed.integrations?.openai ?? {}),
      },
      anthropic: {
        ...DEFAULTS.integrations.anthropic,
        ...(parsed.integrations?.anthropic ?? {}),
      },
    },
    agents: {
      ...DEFAULTS.agents,
      ...(parsed.agents ?? {}),
      targets: Object.fromEntries(
        Object.entries({
          ...DEFAULTS.agents.targets,
          ...(parsed.agents?.targets ?? {}),
        }).map(([targetId, target]) => [
          targetId,
          { ...target, provider: target.provider ?? 'seasonal_agent' },
        ]),
      ) as Settings['agents']['targets'],
    },
    moderation: {
      ...DEFAULTS.moderation,
      ...(parsed.moderation ?? {}),
      dm_notices: {
        ...DEFAULTS.moderation.dm_notices,
        ...(parsed.moderation?.dm_notices ?? {}),
        actions: mergeNoticeActions(parsed.moderation?.dm_notices?.actions),
      },
    },
    welcome: {
      ...DEFAULTS.welcome,
      ...(parsed.welcome ?? {}),
      guilds: mergeWelcomeGuilds(parsed.welcome?.guilds),
    },
    fox: {
      ...DEFAULTS.fox,
      ...(parsed.fox ?? {}),
      guilds: Object.fromEntries(
        Object.entries(parsed.fox?.guilds ?? {}).map(([guildId, value]) => [
          guildId,
          {
            enabled: value.enabled ?? false,
            channel_id: value.channel_id ?? '',
            time: value.time ?? '09:00',
            timezone: value.timezone ?? 'UTC',
          },
        ]),
      ),
    },
    community: {
      suggestions: {
        guilds: Object.fromEntries(Object.entries(parsed.community?.suggestions?.guilds ?? {}).map(([guildId, value]) => [guildId, { channel_id: value.channel_id ?? '' }])),
      },
    },
    cdn: { ...DEFAULTS.cdn, ...(parsed.cdn ?? {}) },
  };

  const enabledTargets = Object.entries(merged.agents.targets).filter(([, target]) => target.enabled);
  if (enabledTargets.length === 0) {
    throw new Error('At least one enabled agent target must be configured.');
  }

  if (!merged.agents.targets[merged.agents.default_target]?.enabled) {
    throw new Error(`agents.default_target must reference an enabled target. Got: ${merged.agents.default_target}`);
  }

  for (const [provider, providerSettings] of Object.entries({
    openai: merged.integrations.openai,
    anthropic: merged.integrations.anthropic,
  })) {
    if (providerSettings.enabled && !providerSettings.default_model.trim()) {
      throw new Error(`integrations.${provider}.default_model must be set when the provider is enabled.`);
    }
  }

  for (const [targetId, target] of Object.entries(merged.agents.targets)) {
    if (!/^[a-z0-9-]{1,32}$/.test(targetId)) {
      throw new Error(`Invalid agent target id: ${targetId}. Use lowercase letters, numbers, and hyphens only.`);
    }

    if (!['seasonal_agent', 'openai', 'anthropic'].includes(target.provider)) {
      throw new Error(`Invalid provider for agent target ${targetId}: ${target.provider}`);
    }

    if (target.provider === 'seasonal_agent' && !target.agent_profile?.trim()) {
      throw new Error(`Agent target ${targetId} must set a non-empty agent_profile for seasonal_agent.`);
    }

    if (target.provider !== 'seasonal_agent') {
      const providerSettings = merged.integrations[target.provider];
      if (!providerSettings.enabled) {
        throw new Error(`Agent target ${targetId} uses disabled provider ${target.provider}.`);
      }
      if (!(target.model ?? providerSettings.default_model).trim()) {
        throw new Error(`Agent target ${targetId} must set model or configure a provider default_model.`);
      }
    }
  }

  for (const [guildId, suggestionSettings] of Object.entries(merged.community.suggestions.guilds)) {
    if (!/^\d{16,20}$/.test(guildId)) {
      throw new Error(`Invalid community suggestions guild id: ${guildId}. Expected a Discord snowflake.`);
    }
    if (!/^\d{16,20}$/.test(suggestionSettings.channel_id)) {
      throw new Error(`Community suggestions guild ${guildId} has an invalid channel_id.`);
    }
  }

  for (const [guildId, guildSettings] of Object.entries(merged.fox.guilds)) {
    if (!/^\d{16,20}$/.test(guildId)) {
      throw new Error(`Invalid fox guild id: ${guildId}. Expected a Discord snowflake.`);
    }
    if (!guildSettings.enabled) continue;
    if (!/^\d{16,20}$/.test(guildSettings.channel_id)) {
      throw new Error(`Fox guild ${guildId} must set a valid channel_id.`);
    }
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(guildSettings.time)) {
      throw new Error(`Fox guild ${guildId} must set time in HH:MM format.`);
    }
    try {
      new Intl.DateTimeFormat('en', { timeZone: guildSettings.timezone });
    } catch {
      throw new Error(`Fox guild ${guildId} has an invalid timezone: ${guildSettings.timezone}`);
    }
  }

  for (const [guildId, guildSettings] of Object.entries(merged.welcome.guilds)) {
    if (!/^\d{16,20}$/.test(guildId)) {
      throw new Error(`Invalid welcome guild id: ${guildId}. Expected a Discord snowflake.`);
    }

    if (!guildSettings.enabled) {
      continue;
    }

    if (!['channel', 'dm', 'channel_and_dm'].includes(guildSettings.mode)) {
      throw new Error(`Invalid welcome mode for guild ${guildId}: ${guildSettings.mode}`);
    }

    if ((guildSettings.mode === 'channel' || guildSettings.mode === 'channel_and_dm') && !guildSettings.channel_id?.trim()) {
      throw new Error(`Welcome guild ${guildId} must set channel_id when mode is channel or channel_and_dm.`);
    }

    if (guildSettings.delete_after_seconds < 0) {
      throw new Error(`Welcome guild ${guildId} must not set a negative delete_after_seconds.`);
    }
  }

  const levelOverride = process.env.SEASONALNET_BOT_LOG_LEVEL as Settings['logging']['level'] | undefined;
  if (levelOverride) {
    merged.logging.level = levelOverride;
  }

  return merged;
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}
