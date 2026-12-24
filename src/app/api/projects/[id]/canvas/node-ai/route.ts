import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { buildCanvasContext } from "@/lib/ai/canvas-context";
import { AiConfigurationError, getAiProviderForTask } from "@/lib/ai/provider";
import { getProjectCanvasBoard } from "@/lib/data/canvas-repo";
import { CanvasBoardNode, CanvasEdge } from "@/types/domain";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id: projectId } = await context.params;

  let body: {
    mode?: "expand" | "regenerate";
    nodeId?: string;
    instruction?: string;
    canvasSnapshot?: {
      nodes?: CanvasBoardNode[];
      edges?: CanvasEdge[];
    };
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const nodeId = String(body.nodeId || "").trim();
  const mode = body.mode === "regenerate" ? "regenerate" : "expand";
  if (!nodeId) {
    return NextResponse.json({ error: "nodeId is required" }, { status: 400 });
  }

  try {
    const boardRes = await getProjectCanvasBoard(projectId, auth.user);
    if (!boardRes || !boardRes.canEdit) {
      return NextResponse.json(
        { error: "Canvas edit permission required" },
        { status: 403 }
      );
    }

    const builtContext = await buildCanvasContext(projectId, auth.user, {
      contextMode: "selected_nodes",
      selectedNodeIds: [nodeId],
      clientCanvasSnapshot: body.canvasSnapshot ?? null,
    });

    if (!builtContext) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const targetNode = (body.canvasSnapshot?.nodes ?? boardRes.board.nodes).find(
      (n) => n.id === nodeId
    );
    if (!targetNode) {
      return NextResponse.json({ error: "Node not found on canvas" }, { status: 404 });
    }

    const provider = getAiProviderForTask("creative");
    const systemInstruction = [
      `You are DATAI2I's Senior Creative Director & Prompt Engineer.`,
      `Your task is to ${
        mode === "expand"
          ? "EXPAND the selected canvas node with deeper production-ready details, camera/lighting cues, dialogues, or step-by-step execution specifics while keeping existing intent."
          : "REGENERATE the selected canvas node with a sharper, fresher, higher-impact creative angle tailored strictly to the verified project brief."
      }`,
      `Return ONLY valid JSON (no markdown fence) matching:`,
      `{"title":"Updated concise title","text":"Rich production-ready node content"}`,
    ].join("\n");

    const promptText = [
      `Target Node ID: ${targetNode.id}`,
      `Role/Tag: ${targetNode.nodeRole || targetNode.tag || targetNode.kind}`,
      `Current Title: ${targetNode.title || "(untitled)"}`,
      `Current Text:\n${targetNode.text || "(empty)"}`,
      body.instruction?.trim()
        ? `User Direction: ${body.instruction.trim().slice(0, 800)}`
        : null,
    ]
      .filter(Boolean)
      .join("\n\n");

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60_000);
    let raw = "";
    try {
      for await (const chunk of provider.streamResponse({
        systemInstruction,
        turns: [{ role: "user", text: promptText }],
        contextParts: builtContext.contextParts,
        maxOutputTokens: 1600,
        signal: controller.signal,
      })) {
        if (chunk.textDelta) raw += chunk.textDelta;
      }
    } finally {
      clearTimeout(timeoutId);
    }

    const cleaned = raw
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    let nextTitle = targetNode.title || "";
    let nextText = raw.trim();
    try {
      const parsed = JSON.parse(cleaned) as { title?: string; text?: string };
      if (typeof parsed.title === "string" && parsed.title.trim()) {
        nextTitle = parsed.title.trim().slice(0, 180);
      }
      if (typeof parsed.text === "string" && parsed.text.trim()) {
        nextText = parsed.text.trim().slice(0, 6000);
      }
    } catch {
      // Keep raw output cleanly if model returned plain prose
    }

    return NextResponse.json({
      nodeId,
      mode,
      title: nextTitle,
      text: nextText,
      model: provider.getModelName(),
    });
  } catch (err) {
    if (err instanceof AiConfigurationError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Node AI update failed" },
      { status: 500 }
    );
  }
}
