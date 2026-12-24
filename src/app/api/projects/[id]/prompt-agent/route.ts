import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { extractCanvasPlanFromResponse } from "@/lib/ai/canvas-agent";
import { buildCanvasContext } from "@/lib/ai/canvas-context";
import {
  ACTION_LABELS,
  buildPromptAgentSystemInstruction,
  extractPromptAgentMeta,
} from "@/lib/ai/prompt-agent-instructions";
import { AiConfigurationError, getAiProviderForTask } from "@/lib/ai/provider";
import {
  CanvasBoardNode,
  CanvasEdge,
  CanvasStroke,
  PromptAgentAction,
  PromptAgentContextMode,
} from "@/types/domain";

const VALID_ACTIONS = new Set<PromptAgentAction>([
  "plan_workflow",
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

const CREATIVE_ACTIONS = new Set<PromptAgentAction>([
  "generate_ideas",
  "image_prompt",
  "video_prompt",
  "storyboard",
  "website_prompt",
  "improve_prompt",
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

function stripPartialAgentTags(raw: string): string {
  const idxPlan = raw.indexOf("<!--CANVAS_PLAN:");
  const idxMeta = raw.indexOf("<!--AGENT_META:");
  const cuts = [idxPlan, idxMeta].filter((i) => i >= 0);
  if (cuts.length === 0) return raw;
  const firstCut = Math.min(...cuts);
  return raw.slice(0, firstCut).trimEnd();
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
      edges?: CanvasEdge[];
      strokes?: CanvasStroke[];
    } | null;
    attachments?: Array<{
      name: string;
      url?: string;
      excerpt?: string;
    }>;
    history?: Array<{ role: "user" | "model"; text: string }>;
    targetTool?: string;
    preferredProvider?: "qwen" | "muse";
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

  const taskKind = CREATIVE_ACTIONS.has(action) ? "creative" : "planning";
  const explicitProvider =
    body.preferredProvider === "muse" || body.preferredProvider === "qwen"
      ? body.preferredProvider
      : undefined;
  const provider = getAiProviderForTask(taskKind, explicitProvider);
  const systemInstruction = buildPromptAgentSystemInstruction({
    action,
    contextMode,
    targetTool,
  });

  const controller = new AbortController();
  let timeoutAborted = false;
  let clientDisconnected = false;
  const timeoutId = setTimeout(() => {
    timeoutAborted = true;
    controller.abort();
  }, 270_000);
  const onRequestAbort = () => {
    clientDisconnected = true;
    controller.abort();
  };
  request.signal.addEventListener("abort", onRequestAbort);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(streamController) {
      let streamClosed = false;
      const sendLine = (payload: Record<string, unknown>) => {
        if (streamClosed || clientDisconnected) return;
        try {
          streamController.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        } catch {
          streamClosed = true;
        }
      };

      const heartbeatId = setInterval(() => {
        sendLine({ type: "ping" });
      }, 3500);

      let accumulated = "";
      let activeContextSummary: Record<string, unknown> | undefined;

      try {
        sendLine({ type: "stage", stage: "Understanding your request" });
        sendLine({ type: "stage", stage: "Reading project context" });

        const builtContext = await buildCanvasContext(projectId, auth.user, {
          contextMode,
          selectedNodeIds: Array.isArray(body.selectedNodeIds)
            ? body.selectedNodeIds.slice(0, 50)
            : [],
          clientCanvasSnapshot: body.canvasSnapshot ?? null,
          attachments: Array.isArray(body.attachments)
            ? body.attachments.slice(0, 8)
            : undefined,
        });

        if (!builtContext) {
          sendLine({ type: "error", error: "Project not found or access denied" });
          return;
        }

        activeContextSummary = builtContext.contextSummary as unknown as Record<string, unknown>;

        sendLine({
          type: "meta",
          model: provider.getModelName(),
          contextSummary: builtContext.contextSummary,
        });

        sendLine({
          type: "stage",
          stage:
            taskKind === "creative"
              ? "Developing creative concepts"
              : "Building execution strategy",
        });

        let reasoningChars = 0;
        let emittedNodeGenStage = false;
        let emittedStrategyStage = false;

        for await (const chunk of provider.streamResponse({
          systemInstruction,
          turns: [...history, { role: "user", text: finalTurnText }],
          contextParts: builtContext.contextParts,
          maxOutputTokens: 7600,
          signal: controller.signal,
        })) {
          if (chunk.reasoningDelta) {
            reasoningChars += chunk.reasoningDelta.length;
            if (!emittedStrategyStage && reasoningChars > 80) {
              emittedStrategyStage = true;
              sendLine({ type: "stage", stage: "Developing creative concepts" });
            }
          }
          if (chunk.textDelta) {
            accumulated += chunk.textDelta;

            if (!emittedStrategyStage && accumulated.length > 160) {
              emittedStrategyStage = true;
              sendLine({ type: "stage", stage: "Developing creative concepts" });
            }
            if (
              !emittedNodeGenStage &&
              (accumulated.includes("<!--CANVAS_PLAN:") || accumulated.length > 360)
            ) {
              emittedNodeGenStage = true;
              sendLine({ type: "stage", stage: "Generating workflow nodes" });
            }

            const safeDisplay = stripPartialAgentTags(accumulated);
            sendLine({ type: "replace", text: safeDisplay });
          }
        }

        sendLine({ type: "stage", stage: "Connecting dependencies" });
        const { cleanText: textWithoutPlan, plan } =
          extractCanvasPlanFromResponse(accumulated);

        if (plan) {
          sendLine({ type: "stage", stage: "Organizing the canvas" });
        }

        sendLine({ type: "stage", stage: "Validating the plan" });
        const parsedMeta = extractPromptAgentMeta(textWithoutPlan);

        sendLine({
          type: "done",
          text: parsedMeta.cleanText,
          proposedPlan: plan,
          metadata: {
            suggestedTitle: parsedMeta.suggestedTitle || ACTION_LABELS[action],
            suggestedTool: parsedMeta.suggestedTool || targetTool,
            suggestedModel: parsedMeta.suggestedModel || provider.getModelName(),
            referencedNodeIds: parsedMeta.referencedNodeIds ?? [],
            contextSummary: builtContext.contextSummary,
          },
        });
      } catch (err) {
        if (timeoutAborted && accumulated.includes("<!--CANVAS_PLAN:")) {
          const { cleanText: salvagedText, plan: salvagedPlan } =
            extractCanvasPlanFromResponse(accumulated);
          if (salvagedPlan && salvagedPlan.operations.length > 0) {
            const parsedMeta = extractPromptAgentMeta(salvagedText);
            sendLine({
              type: "done",
              text:
                parsedMeta.cleanText ||
                "Generated workflow nodes cleanly within server time budget.",
              proposedPlan: salvagedPlan,
              metadata: {
                suggestedTitle: parsedMeta.suggestedTitle || ACTION_LABELS[action],
                suggestedTool: parsedMeta.suggestedTool || targetTool,
                suggestedModel: parsedMeta.suggestedModel || provider.getModelName(),
                referencedNodeIds: parsedMeta.referencedNodeIds ?? [],
                contextSummary: activeContextSummary,
              },
            });
            return;
          }
        }

        if (timeoutAborted) {
          sendLine({
            type: "error",
            error:
              "AI generation timed out before completing. Retry or switch to Fast Studio (Muse) mode for rapid canvas building.",
          });
        } else if (clientDisconnected || controller.signal.aborted) {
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
        clearInterval(heartbeatId);
        clearTimeout(timeoutId);
        request.signal.removeEventListener("abort", onRequestAbort);
        streamClosed = true;
        try {
          streamController.close();
        } catch {
          // already closed
        }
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
}
