import type { ChatInputCommandInteraction } from 'discord.js';

import type { AppContext } from '../../core/app-context.js';
import type { AgentProvider, Settings } from '../../core/config.js';
import type { BotChatResponse } from '../../integrations/seasonal-agent.js';
import type { CompletionMessage } from '../../integrations/completions.js';

export type AgentTargetId = string;
export type DirectProvider = Exclude<AgentProvider, 'seasonal_agent'>;

export interface ResolvedAgentTarget {
  readonly id: AgentTargetId;
  readonly display_name: string;
  readonly description: string;
  readonly provider: AgentProvider;
  readonly agent_profile?: string;
  readonly model?: string;
  readonly system_prompt?: string;
  readonly enabled: boolean;
}

export function listEnabledAgentTargets(settings: Settings): ResolvedAgentTarget[] {
  return Object.entries(settings.agents.targets)
    .filter(([, target]) => target.enabled)
    .map(([id, target]) => ({ id, ...target }));
}

export function resolveAgentTarget(settings: Settings, targetId: AgentTargetId): ResolvedAgentTarget {
  const target = settings.agents.targets[targetId];
  if (!target || !target.enabled) {
    throw new Error(`Unknown or disabled agent target: ${targetId}`);
  }

  return { id: targetId, ...target };
}

export function buildSessionId(interaction: ChatInputCommandInteraction, target: AgentTargetId): string {
  const guildId = interaction.guildId ?? 'dm';
  const channelId = interaction.channelId;
  const userId = interaction.user.id;
  return `discord:${guildId}:${channelId}:${userId}:target:${target}`;
}

function directProviderClient(context: AppContext, provider: DirectProvider) {
  const client = context.completionClients[provider];
  if (!client) {
    throw new Error(`${provider} completion provider is not configured.`);
  }
  return client;
}

function directModel(context: AppContext, interaction: ChatInputCommandInteraction, target: ResolvedAgentTarget, override?: string): string {
  const provider = target.provider as DirectProvider;
  return override
    ?? context.database.getModelPreference(interaction.user.id, provider)
    ?? target.model
    ?? context.settings.integrations[provider].default_model;
}

function directMessages(target: ResolvedAgentTarget, question: string): CompletionMessage[] {
  return [
    ...(target.system_prompt ? [{ role: 'system' as const, content: target.system_prompt }] : []),
    { role: 'user', content: question },
  ];
}

async function askDirect(
  context: AppContext,
  interaction: ChatInputCommandInteraction,
  target: ResolvedAgentTarget,
  question: string,
  modelOverride?: string,
): Promise<BotChatResponse> {
  const provider = target.provider as DirectProvider;
  const model = directModel(context, interaction, target, modelOverride).trim();
  if (!model) {
    throw new Error(`No model is configured for ${provider}; use /model or configure a default model.`);
  }

  const response = await directProviderClient(context, provider).complete({
    model,
    messages: directMessages(target, question),
  });
  const now = new Date().toISOString();
  return {
    ok: true,
    session_id: buildSessionId(interaction, target.id),
    reply: response.text,
    assistant_message: response.text,
    tool_rounds: 0,
    used_tools: [],
    created_at: now,
    model: response.model,
  };
}

export async function askAgent(
  context: AppContext,
  interaction: ChatInputCommandInteraction,
  targetId: AgentTargetId,
  question: string,
  modelOverride?: string,
): Promise<BotChatResponse> {
  const target = resolveAgentTarget(context.settings, targetId);
  const sessionId = buildSessionId(interaction, target.id);

  context.database.touchAgentSession(
    sessionId,
    target.id,
    interaction.user.id,
    interaction.guildId ?? undefined,
    interaction.channelId ?? undefined,
  );

  if (target.provider !== 'seasonal_agent') {
    return askDirect(context, interaction, target, question, modelOverride);
  }
  if (modelOverride) {
    throw new Error('The model option is only supported for OpenAI and Anthropic targets.');
  }

  const channelName = interaction.channel && 'name' in interaction.channel
    ? (interaction.channel.name ?? undefined)
    : undefined;

  return context.seasonalAgent.botChat({
    message: question,
    session_id: sessionId,
    persist_history: true,
    target: target.id,
    agent_profile: target.agent_profile,
    caller_context: {
      source: 'seasonalnet-discord-bot',
      transport: 'discord-slash-command',
      user_id: interaction.user.id,
      user_name: interaction.user.username,
      guild_id: interaction.guildId ?? undefined,
      guild_name: interaction.guild?.name ?? undefined,
      channel_id: interaction.channelId ?? undefined,
      channel_name: channelName,
      target: target.id,
      metadata: {
        session_mode: context.settings.agents.session_mode,
        requested_target: target.id,
        target_display_name: target.display_name,
        resolved_agent_profile: target.agent_profile,
      },
    },
  });
}
