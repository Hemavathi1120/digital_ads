export type AiMultimodalPart =
  | { type: "text"; text: string }
  | { type: "image"; mimeType: string; base64Data: string; label: string };

export interface AiChatTurn {
  role: "user" | "model";
  text: string;
}

export interface AiStreamOptions {
  systemInstruction: string;
  turns: AiChatTurn[];
  contextParts: AiMultimodalPart[];
  maxOutputTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}

export interface AiStreamChunk {
  textDelta?: string;
  reasoningDelta?: string;
  finishReason?: string;
}

export interface AiProvider {
  readonly id: string;
  getModelName(): string;
  streamResponse(options: AiStreamOptions): AsyncGenerator<AiStreamChunk>;
}

export class AiConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiConfigurationError";
  }
}

export class AiGatewayRequestError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "AiGatewayRequestError";
    this.status = status;
  }
}

export type GpuProviderKey = "qwen" | "muse";

interface GpuEndpointSpec {
  id: GpuProviderKey;
  path: string;
  model: string;
  minMaxTokens: number;
  defaultMaxTokens: number;
}

const GPU_SPECS: Record<GpuProviderKey, GpuEndpointSpec> = {
  qwen: {
    id: "qwen",
    path: "/v1/chat/completions",
    model: "current-model",
    minMaxTokens: 500,
    defaultMaxTokens: 3200,
  },
  muse: {
    id: "muse",
    path: "/muse/v1/chat/completions",
    model: "muse-glimmer-1.5",
    minMaxTokens: 1500,
    defaultMaxTokens: 3200,
  },
};

function getGatewayCredentials(): { baseUrl: string; apiKey: string } {
  const rawBase = process.env.GPU_BASE_URL?.trim();
  const apiKey = process.env.DG_GPU_API_KEY?.trim();

  if (!rawBase || !apiKey) {
    throw new AiConfigurationError(
      "GPU gateway environment variables (GPU_BASE_URL and DG_GPU_API_KEY) are not configured on the server."
    );
  }

  const baseUrl = rawBase.replace(/\/+$/, "");
  if (!/^https?:\/\/[^/\s]+/i.test(baseUrl)) {
    throw new AiConfigurationError("GPU_BASE_URL must be a valid HTTP or HTTPS URL.");
  }

  return { baseUrl, apiKey };
}

type OpenAiContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

interface OpenAiMessage {
  role: "system" | "user" | "assistant";
  content: string | OpenAiContentPart[];
}

function buildOpenAiMessages(
  options: AiStreamOptions,
  includeImages: boolean
): OpenAiMessage[] {
  const messages: OpenAiMessage[] = [
    { role: "system", content: options.systemInstruction },
  ];

  const turns = options.turns;
  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i];
    const role: "user" | "assistant" = turn.role === "model" ? "assistant" : "user";
    const isLastUser = i === turns.length - 1 && role === "user";

    if (!isLastUser || options.contextParts.length === 0) {
      messages.push({ role, content: turn.text });
      continue;
    }

    const textSections: string[] = [];
    const imageParts: OpenAiContentPart[] = [];

    for (const part of options.contextParts) {
      if (part.type === "text") {
        textSections.push(part.text);
      } else if (includeImages) {
        imageParts.push({
          type: "text",
          text: `[Attached reference image: ${part.label}]`,
        });
        imageParts.push({
          type: "image_url",
          image_url: { url: `data:${part.mimeType};base64,${part.base64Data}` },
        });
      }
    }

    textSections.push(turn.text);
    const combinedText = textSections.join("\n\n");

    if (imageParts.length > 0) {
      messages.push({
        role: "user",
        content: [{ type: "text", text: combinedText }, ...imageParts],
      });
    } else {
      messages.push({ role: "user", content: combinedText });
    }
  }

  return messages;
}

/**
 * OpenAI-compatible client for a single DizitalGini GPU gateway endpoint (Qwen or Muse).
 */
export class OpenAiCompatibleGpuProvider implements AiProvider {
  readonly id: GpuProviderKey;
  private readonly spec: GpuEndpointSpec;

  constructor(providerKey: GpuProviderKey) {
    this.spec = GPU_SPECS[providerKey];
    this.id = this.spec.id;
  }

  getModelName(): string {
    return this.spec.model;
  }

  private resolveMaxTokens(requested?: number): number {
    const target = Number.isFinite(requested)
      ? Math.round(Number(requested))
      : this.spec.defaultMaxTokens;
    return Math.min(8192, Math.max(this.spec.minMaxTokens, target));
  }

  async *streamResponse(options: AiStreamOptions): AsyncGenerator<AiStreamChunk> {
    const { baseUrl, apiKey } = getGatewayCredentials();
    const endpointUrl = `${baseUrl}${this.spec.path}`;
    const maxTokens = this.resolveMaxTokens(options.maxOutputTokens);
    const hasImages = options.contextParts.some((p) => p.type === "image");

    const attemptConfigs = hasImages ? [true, false] : [false];
    let lastError: unknown = null;

    for (let attemptIdx = 0; attemptIdx < attemptConfigs.length; attemptIdx++) {
      if (options.signal?.aborted) return;
      const includeImages = attemptConfigs[attemptIdx];
      const messages = buildOpenAiMessages(options, includeImages);

      const res = await fetch(endpointUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: this.spec.model,
          messages,
          max_tokens: maxTokens,
          temperature: options.temperature ?? 0.65,
          stream: true,
          reasoning_effort: "low",
        }),
        signal: options.signal,
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        // If multimodal payload rejected, fall back cleanly to text-only on the same endpoint
        if (
          includeImages &&
          attemptIdx < attemptConfigs.length - 1 &&
          (res.status === 400 || res.status === 415 || res.status === 422)
        ) {
          lastError = new AiGatewayRequestError(
            `${this.spec.id} gateway rejected multimodal input (${res.status})`,
            res.status
          );
          continue;
        }
        throw new AiGatewayRequestError(
          errBody ? `${this.spec.id} error (${res.status}): ${errBody.slice(0, 200)}` : `${this.spec.id} returned HTTP ${res.status}`,
          res.status
        );
      }

      if (!res.body) {
        throw new AiGatewayRequestError(`${this.spec.id} returned an empty response stream.`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let emittedContentChars = 0;
      let finishReason: string | undefined;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (options.signal?.aborted) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith("data:")) continue;
            const payload = trimmed.slice(5).trim();
            if (payload === "[DONE]") continue;

            try {
              const parsed = JSON.parse(payload) as {
                choices?: Array<{
                  delta?: {
                    content?: string | null;
                    reasoning?: string | null;
                    reasoning_content?: string | null;
                  };
                  finish_reason?: string | null;
                }>;
              };
              const choice = parsed.choices?.[0];
              if (!choice) continue;
              if (choice.finish_reason) {
                finishReason = choice.finish_reason;
              }
              const deltaText = choice.delta?.content;
              if (typeof deltaText === "string" && deltaText.length > 0) {
                emittedContentChars += deltaText.length;
                yield { textDelta: deltaText, finishReason };
              } else {
                const reasoningText =
                  choice.delta?.reasoning ?? choice.delta?.reasoning_content;
                if (typeof reasoningText === "string" && reasoningText.length > 0) {
                  yield { reasoningDelta: reasoningText, finishReason };
                }
              }
            } catch {
              // Ignore partial or heartbeat SSE comment frames
            }
          }
        }
      } finally {
        reader.releaseLock();
      }

      if (options.signal?.aborted) {
        return;
      }

      if (emittedContentChars === 0) {
        lastError = new AiGatewayRequestError(
          `${this.spec.id} completed without emitting visible content${finishReason ? ` (${finishReason})` : ""}.`
        );
        if (includeImages && attemptIdx < attemptConfigs.length - 1) {
          continue;
        }
        throw lastError;
      }

      if (finishReason) {
        yield { finishReason };
      }
      return;
    }

    if (lastError) {
      throw lastError;
    }
  }
}

/**
 * Centralized AI orchestrator: supports selecting Qwen (planning, reasoning, structured
 * workflow generation) or Muse (creative prompt generation & refinement) as primary,
 * falling back seamlessly to the secondary model if the primary emits no visible content.
 */
export class ResilientGpuAiProvider implements AiProvider {
  readonly id = "dizitalgini-gpu";
  private readonly ordered: OpenAiCompatibleGpuProvider[];
  private activeModelName: string;

  constructor(preferredPrimary: GpuProviderKey = "qwen") {
    const qwen = new OpenAiCompatibleGpuProvider("qwen");
    const muse = new OpenAiCompatibleGpuProvider("muse");
    this.ordered = preferredPrimary === "muse" ? [muse, qwen] : [qwen, muse];
    this.activeModelName = this.ordered[0].getModelName();
  }

  getModelName(): string {
    return this.activeModelName;
  }

  async *streamResponse(options: AiStreamOptions): AsyncGenerator<AiStreamChunk> {
    // Validate env upfront so missing configuration surfaces immediately as 503
    getGatewayCredentials();

    const orderedProviders = this.ordered;
    let lastErr: unknown = null;

    for (let i = 0; i < orderedProviders.length; i++) {
      if (options.signal?.aborted) return;
      const provider = orderedProviders[i];
      this.activeModelName = provider.getModelName();
      let yieldedAny = false;

      try {
        for await (const chunk of provider.streamResponse(options)) {
          if (chunk.textDelta) yieldedAny = true;
          yield chunk;
        }
        return;
      } catch (err) {
        lastErr = err;
        // Only fall back when the user didn't abort and nothing was emitted yet
        if (yieldedAny || options.signal?.aborted || i === orderedProviders.length - 1) {
          throw err;
        }
      }
    }

    if (lastErr) {
      throw lastErr;
    }
  }
}

export function getDefaultAiProvider(providerKey?: GpuProviderKey): AiProvider {
  return new ResilientGpuAiProvider(providerKey ?? "qwen");
}

export function getAiProviderForTask(
  task: "planning" | "creative",
  explicitKey?: GpuProviderKey
): AiProvider {
  if (explicitKey) {
    return new ResilientGpuAiProvider(explicitKey);
  }
  return new ResilientGpuAiProvider(task === "creative" ? "muse" : "qwen");
}
