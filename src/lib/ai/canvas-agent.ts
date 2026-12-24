import {
  autoLayoutWorkflowBoard,
  placeNonOverlappingNode,
  WORKFLOW_NODE_ROLE_META,
} from "@/lib/ai/canvas-layout";
import {
  AiCanvasOperation,
  AiCanvasOperationType,
  AiProposedCanvasPlan,
  CanvasBoardNode,
  CanvasEdge,
  CanvasNodeStatus,
  CanvasOperationLog,
  CanvasStroke,
  CanvasVersionSnapshot,
  CanvasWorkflowNodeRole,
} from "@/types/domain";

const VALID_OPS = new Set<AiCanvasOperationType>([
  "CREATE_NODE",
  "UPDATE_NODE",
  "DELETE_NODE",
  "CONNECT_NODES",
  "DISCONNECT_NODES",
  "EXPAND_NODE",
  "REGENERATE_NODE",
  "CREATE_GROUP",
  "AUTO_LAYOUT",
  "CREATE_VERSION",
  "ANALYZE_WORKFLOW",
]);

const VALID_ROLES = new Set<CanvasWorkflowNodeRole>(
  Object.keys(WORKFLOW_NODE_ROLE_META) as CanvasWorkflowNodeRole[]
);

const VALID_STATUSES = new Set<CanvasNodeStatus>([
  "draft",
  "ready",
  "in_progress",
  "approved",
  "done",
]);

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function extractBalancedJsonObject(
  input: string,
  openBraceIndex: number
): { jsonStr: string; endIndex: number; complete: boolean } {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = openBraceIndex; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return {
          jsonStr: input.slice(openBraceIndex, i + 1),
          endIndex: i + 1,
          complete: true,
        };
      }
    }
  }

  return {
    jsonStr: input.slice(openBraceIndex),
    endIndex: input.length,
    complete: false,
  };
}

function salvageTruncatedPlanJson(partialJson: string): {
  summary?: string;
  layoutDirection?: "horizontal" | "vertical";
  operations: unknown[];
} | null {
  const opsMarker = partialJson.indexOf('"operations"');
  if (opsMarker === -1) return null;
  const arrStart = partialJson.indexOf("[", opsMarker);
  if (arrStart === -1) return null;

  const operations: unknown[] = [];
  let cursor = arrStart + 1;
  while (cursor < partialJson.length) {
    const ch = partialJson[cursor];
    if (ch === "]") break;
    if (ch === "{") {
      const obj = extractBalancedJsonObject(partialJson, cursor);
      if (!obj.complete) break;
      try {
        operations.push(JSON.parse(obj.jsonStr));
      } catch {
        // Ignore malformed partial object
      }
      cursor = obj.endIndex;
      continue;
    }
    cursor++;
  }

  if (operations.length === 0) return null;

  const summaryMatch = partialJson.match(/"summary"\s*:\s*"((?:\\.|[^"\\])*)"/);
  const layoutMatch = partialJson.match(/"layoutDirection"\s*:\s*"(horizontal|vertical)"/);
  return {
    summary: summaryMatch?.[1],
    layoutDirection: layoutMatch?.[1] === "vertical" ? "vertical" : "horizontal",
    operations,
  };
}

export function extractCanvasPlanFromResponse(rawText: string): {
  cleanText: string;
  plan: AiProposedCanvasPlan | null;
} {
  const markerIdx = rawText.indexOf("<!--CANVAS_PLAN:");
  if (markerIdx === -1) {
    return { cleanText: rawText, plan: null };
  }

  const afterMarkerStart = markerIdx + "<!--CANVAS_PLAN:".length;
  const braceOffset = rawText.slice(afterMarkerStart).indexOf("{");
  if (braceOffset === -1) {
    return { cleanText: rawText.slice(0, markerIdx).trim(), plan: null };
  }

  const openBraceIdx = afterMarkerStart + braceOffset;
  const extracted = extractBalancedJsonObject(rawText, openBraceIdx);

  let afterEndIdx = extracted.endIndex;
  const tailAfterBrace = rawText.slice(extracted.endIndex);
  const closeMatch = tailAfterBrace.match(/^(?:\s*```)?\s*-->\s*/);
  if (closeMatch) {
    afterEndIdx += closeMatch[0].length;
  }

  const cleanText = (
    rawText.slice(0, markerIdx).trimEnd() +
    (extracted.complete && closeMatch ? `\n${rawText.slice(afterEndIdx)}` : "")
  ).trim();

  const sanitizedJson = extracted.jsonStr.replace(/<\|[^|>]*\|>/g, "").trim();

  try {
    const rawPlan = (
      extracted.complete
        ? JSON.parse(sanitizedJson)
        : salvageTruncatedPlanJson(sanitizedJson)
    ) as {
      summary?: string;
      layoutDirection?: "horizontal" | "vertical";
      operations?: unknown[];
      missingInfoQuestions?: unknown[];
      recommendedTeamRoles?: Array<{
        roleLabel?: string;
        suggestedMemberName?: string;
        reason?: string;
      }>;
    } | null;

    if (!rawPlan) {
      return { cleanText, plan: null };
    }

    const validatedOps = validateAndSanitizeOperations(rawPlan.operations ?? []);
    if (validatedOps.length === 0) {
      return { cleanText, plan: null };
    }

    const hasDestructiveOps = validatedOps.some(
      (op) => op.op === "DELETE_NODE" || op.op === "DISCONNECT_NODES"
    );

    return {
      cleanText,
      plan: {
        id: makeId("plan"),
        summary:
          typeof rawPlan.summary === "string" && rawPlan.summary.trim()
            ? rawPlan.summary.trim().slice(0, 280)
            : `Proposed ${validatedOps.length} studio workflow updates`,
        layoutDirection:
          rawPlan.layoutDirection === "vertical" ? "vertical" : "horizontal",
        operations: validatedOps,
        hasDestructiveOps,
        missingInfoQuestions: Array.isArray(rawPlan.missingInfoQuestions)
          ? rawPlan.missingInfoQuestions
              .slice(0, 6)
              .map((q) => String(q).trim().slice(0, 240))
              .filter(Boolean)
          : undefined,
        recommendedTeamRoles: Array.isArray(rawPlan.recommendedTeamRoles)
          ? rawPlan.recommendedTeamRoles.slice(0, 6).map((r) => ({
              roleLabel: String(r?.roleLabel || "Creative").slice(0, 60),
              suggestedMemberName: r?.suggestedMemberName
                ? String(r.suggestedMemberName).slice(0, 80)
                : undefined,
              reason: String(r?.reason || "").slice(0, 180),
            }))
          : undefined,
      },
    };
  } catch {
    const salvaged = salvageTruncatedPlanJson(sanitizedJson);
    if (!salvaged) {
      return { cleanText, plan: null };
    }
    const validatedOps = validateAndSanitizeOperations(salvaged.operations);
    if (validatedOps.length === 0) {
      return { cleanText, plan: null };
    }
    return {
      cleanText,
      plan: {
        id: makeId("plan"),
        summary:
          typeof salvaged.summary === "string" && salvaged.summary.trim()
            ? salvaged.summary.trim().slice(0, 280)
            : `Proposed ${validatedOps.length} studio workflow updates`,
        layoutDirection: salvaged.layoutDirection ?? "horizontal",
        operations: validatedOps,
        hasDestructiveOps: validatedOps.some(
          (op) => op.op === "DELETE_NODE" || op.op === "DISCONNECT_NODES"
        ),
      },
    };
  }
}

export function validateAndSanitizeOperations(
  rawOps: unknown[]
): AiCanvasOperation[] {
  if (!Array.isArray(rawOps)) return [];
  const out: AiCanvasOperation[] = [];

  for (const item of rawOps.slice(0, 60)) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const opName = String(raw.op || "") as AiCanvasOperationType;
    if (!VALID_OPS.has(opName)) continue;

    const rawRole = String(raw.nodeRole || "") as CanvasWorkflowNodeRole;
    const nodeRole = VALID_ROLES.has(rawRole) ? rawRole : undefined;

    const rawStatus = String(raw.status || "") as CanvasNodeStatus;
    const status = VALID_STATUSES.has(rawStatus) ? rawStatus : undefined;

    const rawSceneMeta =
      raw.sceneMeta && typeof raw.sceneMeta === "object"
        ? (raw.sceneMeta as Record<string, unknown>)
        : undefined;

    out.push({
      op: opName,
      tempId: typeof raw.tempId === "string" ? raw.tempId.slice(0, 80) : undefined,
      nodeId: typeof raw.nodeId === "string" ? raw.nodeId.slice(0, 80) : undefined,
      nodeRole,
      kind:
        raw.kind === "sticky" ||
        raw.kind === "text" ||
        raw.kind === "frame" ||
        raw.kind === "image"
          ? raw.kind
          : raw.kind === "idea"
            ? "idea"
            : undefined,
      title: typeof raw.title === "string" ? raw.title.slice(0, 180) : undefined,
      text: typeof raw.text === "string" ? raw.text.slice(0, 6000) : undefined,
      color: typeof raw.color === "string" ? raw.color.slice(0, 40) : undefined,
      tag: typeof raw.tag === "string" ? raw.tag.slice(0, 60) : undefined,
      toolName: typeof raw.toolName === "string" ? raw.toolName.slice(0, 80) : undefined,
      recommendedRole:
        typeof raw.recommendedRole === "string"
          ? raw.recommendedRole.slice(0, 80)
          : undefined,
      status,
      sceneMeta: rawSceneMeta
        ? {
            duration:
              typeof rawSceneMeta.duration === "string"
                ? rawSceneMeta.duration.slice(0, 30)
                : undefined,
            aspectRatio:
              typeof rawSceneMeta.aspectRatio === "string"
                ? rawSceneMeta.aspectRatio.slice(0, 24)
                : undefined,
            camera:
              typeof rawSceneMeta.camera === "string"
                ? rawSceneMeta.camera.slice(0, 80)
                : undefined,
          }
        : undefined,
      sourceId: typeof raw.sourceId === "string" ? raw.sourceId.slice(0, 80) : undefined,
      targetId: typeof raw.targetId === "string" ? raw.targetId.slice(0, 80) : undefined,
      edgeId: typeof raw.edgeId === "string" ? raw.edgeId.slice(0, 100) : undefined,
      label: typeof raw.label === "string" ? raw.label.slice(0, 60) : undefined,
      childIds: Array.isArray(raw.childIds)
        ? raw.childIds.slice(0, 30).map((id) => String(id).slice(0, 80))
        : undefined,
      layoutDirection:
        raw.layoutDirection === "vertical" ? "vertical" : "horizontal",
      versionLabel:
        typeof raw.versionLabel === "string"
          ? raw.versionLabel.slice(0, 60)
          : undefined,
    });
  }

  return out;
}

export interface AppliedCanvasResult {
  nodes: CanvasBoardNode[];
  edges: CanvasEdge[];
  strokes: CanvasStroke[];
  versions: CanvasVersionSnapshot[];
  operationLogs: CanvasOperationLog[];
  activeVersionLabel: string;
  createdNodeIds: string[];
  updatedNodeIds: string[];
  deletedNodeIds: string[];
}

/**
 * Controlled application-side execution engine for validated AI Canvas Operations.
 * Preserves manually positioned existing nodes unless AUTO_LAYOUT is explicitly requested.
 */
export function applyCanvasPlanToBoard(params: {
  plan: AiProposedCanvasPlan;
  currentNodes: CanvasBoardNode[];
  currentEdges: CanvasEdge[];
  currentStrokes: CanvasStroke[];
  currentVersions: CanvasVersionSnapshot[];
  currentLogs: CanvasOperationLog[];
  activeVersionLabel: string;
  actorName: string;
  allowDestructive?: boolean;
}): AppliedCanvasResult {
  const ts = new Date().toISOString();
  let nextNodes = params.currentNodes.map((n) => ({ ...n }));
  let nextEdges = params.currentEdges.map((e) => ({ ...e }));
  const nextStrokes = params.currentStrokes.map((s) => ({ ...s }));
  const nextVersions = params.currentVersions.map((v) => ({ ...v }));
  const nextLogs = params.currentLogs.map((l) => ({ ...l }));
  let nextVersionLabel = params.activeVersionLabel || "v1";

  const tempIdMap = new Map<string, string>();
  const createdNodeIds: string[] = [];
  const updatedNodeIds: string[] = [];
  const deletedNodeIds: string[] = [];

  const resolveRefId = (rawId?: string): string | null => {
    if (!rawId) return null;
    if (tempIdMap.has(rawId)) return tempIdMap.get(rawId)!;
    if (nextNodes.some((n) => n.id === rawId)) return rawId;
    return null;
  };

  // Pre-pass CREATE_VERSION so existing work is preserved cleanly before mutations
  for (const op of params.plan.operations) {
    if (op.op === "CREATE_VERSION") {
      const snapLabel = op.versionLabel || nextVersionLabel;
      nextVersions.push({
        id: makeId("ver"),
        label: snapLabel,
        createdAt: ts,
        createdByName: params.actorName,
        summary: `Saved ${snapLabel} (${nextNodes.length} nodes) before AI update`,
        nodes: nextNodes.map((n) => ({ ...n })),
        edges: nextEdges.map((e) => ({ ...e })),
        strokes: nextStrokes.map((s) => ({ ...s })),
      });
      const numMatch = snapLabel.match(/(\d+)/);
      const nextNum = numMatch ? Number(numMatch[1]) + 1 : nextVersions.length + 1;
      nextVersionLabel = `v${nextNum}`;
    }
  }

  // First pass: CREATE_NODE, UPDATE_NODE, EXPAND_NODE, REGENERATE_NODE, DELETE_NODE
  for (const op of params.plan.operations) {
    if (op.op === "CREATE_NODE") {
      const role: CanvasWorkflowNodeRole = op.nodeRole ?? "idea";
      const roleMeta = WORKFLOW_NODE_ROLE_META[role];
      const newId = makeId("node");
      if (op.tempId) tempIdMap.set(op.tempId, newId);

      const baseNode: CanvasBoardNode = {
        id: newId,
        kind: op.kind ?? (role === "note" ? "sticky" : "idea"),
        nodeRole: role,
        status: op.status ?? "draft",
        x: 80,
        y: 80,
        width: roleMeta.defaultWidth,
        height: roleMeta.defaultHeight,
        title: op.title || roleMeta.label,
        text: op.text ?? "",
        color: op.color || roleMeta.accentHex,
        tag: op.tag || roleMeta.label,
        toolName: op.toolName,
        recommendedRole: op.recommendedRole,
        sceneMeta: op.sceneMeta,
        isAiGenerated: true,
        sourceNodeIds: op.sourceId ? [resolveRefId(op.sourceId) ?? op.sourceId] : undefined,
        createdByName: `AI Agent (${params.actorName})`,
        createdAt: ts,
        updatedAt: ts,
        history: [{ at: ts, by: `AI Agent (${params.actorName})`, summary: "Created node" }],
      };

      const pos = placeNonOverlappingNode(baseNode, nextNodes);
      baseNode.x = pos.x;
      baseNode.y = pos.y;
      nextNodes.push(baseNode);
      createdNodeIds.push(newId);
    } else if (
      op.op === "UPDATE_NODE" ||
      op.op === "EXPAND_NODE" ||
      op.op === "REGENERATE_NODE"
    ) {
      const targetId = resolveRefId(op.nodeId);
      if (!targetId) continue;
      nextNodes = nextNodes.map((node) => {
        if (node.id !== targetId) return node;
        const prevHist = node.history ?? [];
        const updatedText =
          op.op === "EXPAND_NODE" && op.text && !op.text.includes(node.text.slice(0, 24))
            ? `${node.text.trim()}\n\n${op.text.trim()}`.trim()
            : op.text ?? node.text;
        updatedNodeIds.push(targetId);
        return {
          ...node,
          title: op.title ?? node.title,
          text: updatedText,
          nodeRole: op.nodeRole ?? node.nodeRole,
          tag: op.tag ?? node.tag,
          status: op.status ?? node.status,
          toolName: op.toolName ?? node.toolName,
          recommendedRole: op.recommendedRole ?? node.recommendedRole,
          sceneMeta: op.sceneMeta ?? node.sceneMeta,
          updatedAt: ts,
          history: [
            ...prevHist.slice(-12),
            {
              at: ts,
              by: `AI Agent (${params.actorName})`,
              summary:
                op.op === "EXPAND_NODE"
                  ? "Expanded details with AI"
                  : op.op === "REGENERATE_NODE"
                    ? "Regenerated content with AI"
                    : "Updated node via conversation",
            },
          ],
        };
      });
    } else if (op.op === "DELETE_NODE" && params.allowDestructive) {
      const targetId = resolveRefId(op.nodeId);
      if (!targetId) continue;
      nextNodes = nextNodes.filter((n) => n.id !== targetId);
      nextEdges = nextEdges.filter(
        (e) => e.source !== targetId && e.target !== targetId
      );
      deletedNodeIds.push(targetId);
    }
  }

  // Second pass: CONNECT_NODES & DISCONNECT_NODES
  for (const op of params.plan.operations) {
    if (op.op === "CONNECT_NODES") {
      const src = resolveRefId(op.sourceId);
      const tgt = resolveRefId(op.targetId);
      if (!src || !tgt || src === tgt) continue;
      const exists = nextEdges.some((e) => e.source === src && e.target === tgt);
      if (!exists) {
        nextEdges.push({
          id: makeId("edge"),
          source: src,
          target: tgt,
          label: op.label,
          animated: true,
          isAiGenerated: true,
        });
      }
    } else if (op.op === "DISCONNECT_NODES" && params.allowDestructive) {
      const src = resolveRefId(op.sourceId);
      const tgt = resolveRefId(op.targetId);
      nextEdges = nextEdges.filter(
        (e) =>
          e.id !== op.edgeId &&
          !(src && tgt && e.source === src && e.target === tgt)
      );
    }
  }

  // Auto-layout newly created nodes cleanly (or all nodes if AUTO_LAYOUT requested)
  const hasFullAutoLayout = params.plan.operations.some((op) => op.op === "AUTO_LAYOUT");
  const direction =
    params.plan.operations.find((op) => op.op === "AUTO_LAYOUT")?.layoutDirection ??
    params.plan.layoutDirection ??
    "horizontal";

  if (hasFullAutoLayout) {
    nextNodes = autoLayoutWorkflowBoard(nextNodes, nextEdges, direction);
  } else if (createdNodeIds.length >= 2) {
    nextNodes = autoLayoutWorkflowBoard(
      nextNodes,
      nextEdges,
      direction,
      new Set(createdNodeIds)
    );
  }

  // Third pass: CREATE_GROUP frames wrapping resolved children after positions stabilize
  let createdGroupCoversBatch = false;
  for (const op of params.plan.operations) {
    if (op.op === "CREATE_GROUP") {
      const childIds = (op.childIds ?? [])
        .map((id) => resolveRefId(id))
        .filter((id): id is string => Boolean(id));
      const children = nextNodes.filter((n) => childIds.includes(n.id));
      if (children.length === 0) continue;

      if (createdNodeIds.length > 0 && children.length >= Math.max(2, Math.floor(createdNodeIds.length * 0.7))) {
        createdGroupCoversBatch = true;
      }

      const minX = Math.min(...children.map((c) => c.x));
      const minY = Math.min(...children.map((c) => c.y));
      const maxX = Math.max(...children.map((c) => c.x + c.width));
      const maxY = Math.max(...children.map((c) => c.y + c.height));
      const groupId = makeId("group");

      const frameNode: CanvasBoardNode = {
        id: groupId,
        kind: "frame",
        x: Math.max(28, minX - 32),
        y: Math.max(32, minY - 54),
        width: Math.max(260, maxX - minX + 64),
        height: Math.max(180, maxY - minY + 86),
        title: op.title || "Workflow Section",
        text: "",
        color: "#592CE5",
        isAiGenerated: true,
        createdByName: `AI Agent (${params.actorName})`,
        createdAt: ts,
        updatedAt: ts,
      };
      nextNodes = [frameNode, ...nextNodes];
      createdNodeIds.push(groupId);
    }
  }

  // Automatically wrap multi-node prompt batches in a dedicated Section Frame so separate prompts stay clearly organized
  const createdContentNodes = nextNodes.filter(
    (n) => n.kind !== "frame" && createdNodeIds.includes(n.id)
  );
  if (createdContentNodes.length >= 2 && !createdGroupCoversBatch) {
    const existingFrameCount = nextNodes.filter((n) => n.kind === "frame").length;
    const minX = Math.min(...createdContentNodes.map((c) => c.x));
    const minY = Math.min(...createdContentNodes.map((c) => c.y));
    const maxX = Math.max(...createdContentNodes.map((c) => c.x + c.width));
    const maxY = Math.max(...createdContentNodes.map((c) => c.y + c.height));
    const sectionId = makeId("section");
    const sectionFrame: CanvasBoardNode = {
      id: sectionId,
      kind: "frame",
      x: Math.max(28, minX - 32),
      y: Math.max(32, minY - 54),
      width: Math.max(260, maxX - minX + 64),
      height: Math.max(180, maxY - minY + 86),
      title: `Prompt #${existingFrameCount + 1} · ${params.plan.summary.slice(0, 68)}`,
      text: "",
      color: "#592CE5",
      isAiGenerated: true,
      createdByName: `AI Agent (${params.actorName})`,
      createdAt: ts,
      updatedAt: ts,
    };
    nextNodes = [sectionFrame, ...nextNodes];
  }

  nextLogs.push({
    id: makeId("log"),
    at: ts,
    by: params.actorName,
    source: "ai",
    action: "APPLY_AI_PLAN",
    summary: `${params.plan.summary} (+${createdNodeIds.length} nodes, ~${updatedNodeIds.length} updated)`,
  });

  return {
    nodes: nextNodes,
    edges: nextEdges,
    strokes: nextStrokes,
    versions: nextVersions,
    operationLogs: nextLogs.slice(-60),
    activeVersionLabel: nextVersionLabel,
    createdNodeIds,
    updatedNodeIds,
    deletedNodeIds,
  };
}
