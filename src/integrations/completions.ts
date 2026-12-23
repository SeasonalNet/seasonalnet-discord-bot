import { JsonHttpClient } from '../core/http.js';

/** OpenAI OpenAPI schema version used as the compatibility baseline. */
export const OPENAI_CHAT_COMPLETIONS_SCHEMA_VERSION = '2.3.0';
/** Latest Anthropic Messages API version as of December 2026. */
export const ANTHROPIC_MESSAGES_API_VERSION = '2026-10-21';

export type CompletionRole = 'system' | 'developer' | 'user' | 'assistant';

export interface CompletionMessage {
  role: CompletionRole;
  content: string;
}

export interface CompletionRequest {
  model: string;
  messages: CompletionMessage[];
  temperature?: number;
  /** Preferred current OpenAI field; Anthropic uses max_tokens. */
  max_completion_tokens?: number;
  /** Retained for older OpenAI-compatible servers such as llama.cpp. */
  max_tokens?: number;
}

export interface CompletionUsage {
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
}

export interface CompletionResponse {
  text: string;
  model: string;
  finish_reason?: string;
  refusal?: string;
  usage?: CompletionUsage;
}

interface OpenAIResponse {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string | null;
      refusal?: string | null;
    };
    finish_reason?: string | null;
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

interface AnthropicResponse {
  id?: string;
  type?: 'message';
  role?: 'assistant';
  model?: string;
  content?: Array<{
    type?: 'text' | 'thinking' | 'redacted_thinking' | 'tool_use' | string;
    text?: string;
  }>;
  stop_sequence?: string | null;
  stop_reason?: string | null;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
}

function requireText(value: string | null | undefined, provider: string): string {
  if (!value) {
    throw new Error(`${provider} completion response did not contain text.`);
  }
  return value;
}

/** Client for APIs implementing the OpenAI chat-completions contract. */
export class OpenAICompatibleClient {
  private readonly http: JsonHttpClient;

  constructor(baseUrl: string, apiKey?: string, timeoutMs = 30_000) {
    this.http = new JsonHttpClient(
      normalizeBaseUrl(baseUrl),
      apiKey ? { authorization: `Bearer ${apiKey}` } : {},
      timeoutMs,
    );
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const tokenLimit: Record<string, number> = {};
    if (request.max_completion_tokens !== undefined) {
      tokenLimit.max_completion_tokens = request.max_completion_tokens;
    } else if (request.max_tokens !== undefined) {
      tokenLimit.max_tokens = request.max_tokens;
    }

    const response = await this.http.post<OpenAIResponse>('chat/completions', {
      model: request.model,
      messages: request.messages,
      ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
      ...tokenLimit,
      stream: false,
    });

    const choice = response.choices?.[0];
    return {
      text: requireText(choice?.message?.content, 'OpenAI-compatible'),
      model: response.model ?? request.model,
      finish_reason: choice?.finish_reason ?? undefined,
      ...(choice?.message?.refusal ? { refusal: choice.message.refusal } : {}),
      usage: response.usage
        ? {
            input_tokens: response.usage.prompt_tokens,
            output_tokens: response.usage.completion_tokens,
            total_tokens: response.usage.total_tokens,
          }
        : undefined,
    };
  }
}

/** Client for APIs implementing the Anthropic Messages contract. */
export class AnthropicCompatibleClient {
  private readonly http: JsonHttpClient;

  constructor(
    baseUrl: string,
    apiKey?: string,
    timeoutMs = 30_000,
    anthropicVersion = ANTHROPIC_MESSAGES_API_VERSION,
    private readonly defaultMaxTokens = 1024,
  ) {
    this.http = new JsonHttpClient(
      normalizeBaseUrl(baseUrl),
      {
        ...(apiKey ? { 'x-api-key': apiKey } : {}),
        'anthropic-version': anthropicVersion,
      },
      timeoutMs,
    );
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const systemMessages = request.messages.filter(
      (message) => message.role === 'system' || message.role === 'developer',
    );
    const messages = request.messages
      .filter((message) => message.role === 'user' || message.role === 'assistant')
      .map(({ role, content }) => ({ role, content }));
    const response = await this.http.post<AnthropicResponse>('messages', {
      model: request.model,
      max_tokens: request.max_completion_tokens ?? request.max_tokens ?? this.defaultMaxTokens,
      ...(systemMessages.length > 0 ? { system: systemMessages.map((message) => message.content).join('\n\n') } : {}),
      messages,
    });

    const text = response.content
      ?.filter((block) => block.type === undefined || block.type === 'text')
      .map((block) => block.text ?? '')
      .join('');

    return {
      text: requireText(text, 'Anthropic-compatible'),
      model: response.model ?? request.model,
      finish_reason: response.stop_reason ?? undefined,
      usage: response.usage
        ? {
            input_tokens: response.usage.input_tokens,
            output_tokens: response.usage.output_tokens,
            total_tokens:
              response.usage.input_tokens === undefined || response.usage.output_tokens === undefined
                ? undefined
                : response.usage.input_tokens + response.usage.output_tokens,
          }
        : undefined,
    };
  }
}
