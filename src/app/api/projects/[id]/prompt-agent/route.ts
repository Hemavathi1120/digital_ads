import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { buildCanvasContext } from "@/lib/ai/canvas-context";
import {
  ACTION_LABELS,
  buildPromptAgentSystemInstruction,
  extractPromptAgentMeta,
} from "@/lib/ai/prompt-agent-instructions";
import { AiConfigurationError, getDefaultAiProvider } from "@/lib/ai/provider";
import {
  CanvasBoardNode,
  CanvasStroke,
  PromptAgentAction,
  PromptAgentContextMode,
} from "@/types/domain";

const VALID_ACTIONS = new Set<PromptAgentAction>([
  "generate_ideas",
  "image_prompt",
  "video_prompt",
  "storyboard",
  "website_prompt",
  "campaign_strategy",
  "improve_prompt",
  "analyze_canvas",
  "custom",
]);

// Lightweight per-user sliding-window rate limiter (20 requests / 60s)
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const userRateBucket = new Map<string, number[]>();

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const prev = (userRateBucket.get(userId) ?? []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  if (prev.length >= RATE_LIMIT_MAX_REQUESTS) {
    userRateBucket.set(userId, prev);
    return false;
  }
  prev.push(now);
  userRateBucket.set(userId, prev);
  return true;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id: projectId } = await context.params;

  if (!checkRateLimit(auth.user.id)) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait a moment before sending another AI request." },
      { status: 429 }
    );
  }

  let body: {
    message?: string;
    action?: PromptAgentAction;
    contextMode?: PromptAgentContextMode;
    selectedNodeIds?: string[];
    canvasSnapshot?: {
      nodes?: CanvasBoardNode[];
      strokes?: CanvasStroke[];
    } | null;
    history?: Array<{ role: "user" | "model"; text: string }>;
    targetTool?: string;
    preferences?: {
      duration?: string;
      aspectRatio?: string;
      tone?: string;
    };
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const action: PromptAgentAction =
    body.action && VALID_ACTIONS.has(body.action) ? body.action : "custom";
  const contextMode: PromptAgentContextMode =
    body.contextMode === "selected_nodes" ? "selected_nodes" : "entire_canvas";
  const targetTool = String(body.targetTool ?? "Gemini").trim().slice(0, 60) || "Gemini";
  const rawMessage = String(body.message ?? "").trim().slice(0, 4000);

  const effectiveUserMessage =
    rawMessage ||
    `Run quick action "${ACTION_LABELS[action]}" for ${targetTool} based on the current canvas context.`;

  const history = Array.isArray(body.history)
    ? body.history
        .slice(-14)
        .filter((h) => h && (h.role === "user" || h.role === "model") && typeof h.text === "string")
        .map((h) => ({
          role: h.role,
          text: h.text.slice(0, 4000),
        }))
    : [];

  const prefNotes: string[] = [];
  if (body.preferences?.duration) prefNotes.push(`Duration: ${String(body.preferences.duration).slice(0, 40)}`);
  if (body.preferences?.aspectRatio) prefNotes.push(`Aspect Ratio: ${String(body.preferences.aspectRatio).slice(0, 30)}`);
  if (body.preferences?.tone) prefNotes.push(`Tone: ${String(body.preferences.tone).slice(0, 60)}`);

  const finalTurnText =
    prefNotes.length > 0
      ? `${effectiveUserMessage}\n\nPreferences: ${prefNotes.join(" · ")}`
      : effectiveUserMessage;

  try {
    const builtContext = await buildCanvasContext(projectId, auth.user, {
      contextMode,
      selectedNodeIds: Array.isArray(body.selectedNodeIds)
        ? body.selectedNodeIds.slice(0, 50)
        : [],
      clientCanvasSnapshot: body.canvasSnapshot ?? null,
    });

    if (!builtContext) {
      return NextResponse.json(
        { error: "Project not found or access denied" },
        { status: 404 }
      );
    }

    const provider = getDefaultAiProvider();
    const systemInstruction = buildPromptAgentSystemInstruction({
      action,
      contextMode,
      targetTool,
    });

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 120_000);
    const onRequestAbort = () => controller.abort();
    request.signal.addEventListener("abort", onRequestAbort);

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(streamController) {
        const sendLine = (payload: Record<string, unknown>) => {
          streamController.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        };

        try {
          sendLine({
            type: "meta",
            model: provider.getModelName(),
            contextSummary: builtContext.contextSummary,
          });

          let accumulated = "";
          for await (const chunk of provider.streamResponse({
            systemInstruction,
            turns: [...history, { role: "user", text: finalTurnText }],
            contextParts: builtContext.contextParts,
            maxOutputTokens: 3500,
            signal: controller.signal,
          })) {
            if (chunk.textDelta) {
              accumulated += chunk.textDelta;
              // Hold back trailing HTML meta comment if partial at the tail
              const metaStart = accumulated.lastIndexOf("<!--AGENT_META:");
              const safeDisplay =
                metaStart >= 0 ? accumulated.slice(0, metaStart).trimEnd() : accumulated;
              sendLine({ type: "replace", text: safeDisplay });
            }
          }

          const parsed = extractPromptAgentMeta(accumulated);
          sendLine({
            type: "done",
            text: parsed.cleanText,
            metadata: {
              suggestedTitle: parsed.suggestedTitle || ACTION_LABELS[action],
              suggestedTool: parsed.suggestedTool || targetTool,
              suggestedModel: parsed.suggestedModel || provider.getModelName(),
              referencedNodeIds: parsed.referencedNodeIds ?? [],
              contextSummary: builtContext.contextSummary,
            },
          });
        } catch (err) {
          if (controller.signal.aborted) {
            sendLine({ type: "aborted" });
          } else if (err instanceof AiConfigurationError) {
            sendLine({ type: "error", error: err.message });
          } else {
            const rawMsg = err instanceof Error ? err.message : "AI generation failed";
            const statusHint = (err as { status?: number })?.status;
            const causeCode = (err as { cause?: { code?: string } })?.cause?.code;
            const isConnectTimeout =
              causeCode === "UND_ERR_CONNECT_TIMEOUT" ||
              causeCode === "ECONNREFUSED" ||
              /Connect Timeout|fetch failed|ECONNREFUSED/i.test(rawMsg);
            const safeMsg =
              statusHint === 429
                ? "AI gateway rate limit reached. Please retry in a few seconds."
                : statusHint === 401 || statusHint === 403
                ? "GPU gateway rejected credentials (401/403). Verify DG_GPU_API_KEY configuration."
                : isConnectTimeout
                ? "Unable to reach the DizitalGini GPU gateway from this server. Verify port 8005 IP allowlist and gateway status."
                : rawMsg.slice(0, 240);
            sendLine({ type: "error", error: safeMsg });
          }
        } finally {
          clearTimeout(timeoutId);
          request.signal.removeEventListener("abort", onRequestAbort);
          streamController.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    if (err instanceof AiConfigurationError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    return NextResponse.json(
      { error: "Unable to initialize Prompt Agent request" },
      { status: 500 }
    );
  }
}
