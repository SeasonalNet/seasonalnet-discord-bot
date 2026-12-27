import { MessageFlags, SlashCommandBuilder } from 'discord.js';

import type { ChatCommand } from '../../core/types.js';
import type { AppContext } from '../../core/app-context.js';
import type { Settings } from '../../core/config.js';
import { agentReplyEmbed, successEmbed } from '../../ui/embeds.js';
import { askAgent, listEnabledAgentTargets, resolveAgentTarget, type AgentTargetId } from './service.js';

function buildAskCommand(settings: Settings): ChatCommand {
  const targets = listEnabledAgentTargets(settings);
  if (targets.length === 0) {
    throw new Error('At least one enabled agent target must be configured.');
  }

  if (targets.length > 25) {
    throw new Error('Discord supports at most 25 slash command choices for the ask target option.');
  }

  return {
    name: 'ask',
    scope: 'agents.use',
    data: new SlashCommandBuilder()
      .setName('ask')
      .setDescription('Ask the SeasonalNet agent layer a question.')
      .addStringOption((option) => {
        const configured = option
          .setName('target')
          .setDescription('Which workflow context to use.')
          .setRequired(true);

        for (const target of targets) {
          configured.addChoices({ name: target.display_name, value: target.id });
        }

        return configured;
      })
      .addStringOption((option) =>
        option
          .setName('question')
          .setDescription('What do you want to ask?')
          .setRequired(true)
          .setMaxLength(1500),
      )
      .addStringOption((option) =>
        option
          .setName('model')
          .setDescription('One-request model override for OpenAI or Anthropic targets.')
          .setRequired(false)
          .setMaxLength(200),
      ),
    async execute(context: AppContext, interaction) {
      const targetId = interaction.options.getString('target', true) as AgentTargetId;
      const target = resolveAgentTarget(context.settings, targetId);
      const question = interaction.options.getString('question', true).trim();
      const model = interaction.options.getString('model')?.trim();

      if (question.length > context.settings.agents.max_question_length) {
        throw new Error(`Question exceeds max length of ${context.settings.agents.max_question_length} characters.`);
      }

      await interaction.deferReply();

      const result = await askAgent(context, interaction, target.id, question, model || undefined);

      await interaction.editReply({
        embeds: [
          agentReplyEmbed(target.display_name, {
            reply: result.reply,
            usedTools: result.used_tools,
            model: result.model,
            toolRounds: result.tool_rounds,
          }),
        ],
      });
    },
  };
}

function buildModelCommand(settings: Settings): ChatCommand {
  const providers = (['openai', 'anthropic'] as const).filter(
    (provider) => settings.integrations[provider].enabled,
  );
  return {
    name: 'model',
    scope: 'agents.use',
    data: new SlashCommandBuilder()
      .setName('model')
      .setDescription('Persist your preferred model for direct AI requests.')
      .addStringOption((option) => {
        const configured = option.setName('provider').setDescription('Which API provider to use.').setRequired(true);
        for (const provider of providers) configured.addChoices({ name: provider, value: provider });
        return configured;
      })
      .addStringOption((option) =>
        option.setName('model').setDescription('The model identifier.').setRequired(true).setMaxLength(200),
      ),
    async execute(context: AppContext, interaction) {
      const provider = interaction.options.getString('provider', true) as 'openai' | 'anthropic';
      const model = interaction.options.getString('model', true).trim();
      if (!providers.includes(provider)) throw new Error(`Provider ${provider} is not enabled.`);
      context.database.setModelPreference(interaction.user.id, provider, model);
      await interaction.reply({ embeds: [successEmbed('Model preference saved', `Saved ${provider} model preference: ${model}`)], flags: MessageFlags.Ephemeral });
    },
  };
}

export function loadAgentCommands(settings: Settings): ChatCommand[] {
  const commands = [buildAskCommand(settings)];
  if (settings.integrations.openai.enabled || settings.integrations.anthropic.enabled) {
    commands.push(buildModelCommand(settings));
  }
  return commands;
}
