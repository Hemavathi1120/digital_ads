import {
  CanvasBoardNode,
  CanvasEdge,
  CanvasViewport,
  CanvasWorkflowNodeRole,
} from "@/types/domain";

export interface WorkflowNodeRoleStyle {
  role: CanvasWorkflowNodeRole;
  label: string;
  stageColumn: number;
  accentHex: string;
  badgeBgClass: string;
  badgeTextClass: string;
  defaultWidth: number;
  defaultHeight: number;
}

export const WORKFLOW_NODE_ROLE_META: Record<
  CanvasWorkflowNodeRole,
  WorkflowNodeRoleStyle
> = {
  objective: {
    role: "objective",
    label: "Objective",
    stageColumn: 0,
    accentHex: "#592CE5",
    badgeBgClass: "bg-[#592CE5]/15 dark:bg-[#592CE5]/35",
    badgeTextClass: "text-[#592CE5] dark:text-[#EADFFF]",
    defaultWidth: 270,
    defaultHeight: 175,
  },
  research: {
    role: "research",
    label: "Research & Audience",
    stageColumn: 0,
    accentHex: "#EADFFF",
    badgeBgClass: "bg-[#EADFFF] dark:bg-[#3E346F]/60",
    badgeTextClass: "text-[#24182D] dark:text-[#EADFFF]",
    defaultWidth: 270,
    defaultHeight: 185,
  },
  strategy: {
    role: "strategy",
    label: "Strategy",
    stageColumn: 1,
    accentHex: "#592CE5",
    badgeBgClass: "bg-[#592CE5] text-white",
    badgeTextClass: "text-white",
    defaultWidth: 275,
    defaultHeight: 195,
  },
  idea: {
    role: "idea",
    label: "Creative Concept",
    stageColumn: 1,
    accentHex: "#D5FA73",
    badgeBgClass: "bg-[#D5FA73] dark:bg-[#D5FA73]/25",
    badgeTextClass: "text-[#15121F] dark:text-[#D5FA73]",
    defaultWidth: 270,
    defaultHeight: 190,
  },
  script: {
    role: "script",
    label: "Script",
    stageColumn: 2,
    accentHex: "#24182D",
    badgeBgClass: "bg-[#24182D] text-[#EADFFF] dark:bg-[#EADFFF]/20",
    badgeTextClass: "text-[#EADFFF]",
    defaultWidth: 280,
    defaultHeight: 205,
  },
  storyboard: {
    role: "storyboard",
    label: "Storyboard",
    stageColumn: 2,
    accentHex: "#592CE5",
    badgeBgClass: "bg-[#EADFFF]/85 dark:bg-[#592CE5]/30",
    badgeTextClass: "text-[#3E346F] dark:text-[#EADFFF]",
    defaultWidth: 285,
    defaultHeight: 210,
  },
  voiceover: {
    role: "voiceover",
    label: "Voice-over",
    stageColumn: 2,
    accentHex: "#FF867F",
    badgeBgClass: "bg-[#FF867F]/20 dark:bg-[#FF867F]/25",
    badgeTextClass: "text-[#9A2620] dark:text-[#FF867F]",
    defaultWidth: 265,
    defaultHeight: 175,
  },
  image_prompt: {
    role: "image_prompt",
    label: "Image Prompt",
    stageColumn: 3,
    accentHex: "#D5FA73",
    badgeBgClass: "bg-[#D5FA73]/80 dark:bg-[#D5FA73]/20",
    badgeTextClass: "text-[#15121F] dark:text-[#D5FA73]",
    defaultWidth: 290,
    defaultHeight: 215,
  },
  video_prompt: {
    role: "video_prompt",
    label: "Video Prompt",
    stageColumn: 3,
    accentHex: "#592CE5",
    badgeBgClass: "bg-[#592CE5]/15 dark:bg-[#592CE5]/35",
    badgeTextClass: "text-[#592CE5] dark:text-[#EADFFF]",
    defaultWidth: 290,
    defaultHeight: 220,
  },
  asset: {
    role: "asset",
    label: "Asset",
    stageColumn: 3,
    accentHex: "#EADFFF",
    badgeBgClass: "bg-[#EADFFF]/70 dark:bg-white/15",
    badgeTextClass: "text-[#24182D] dark:text-[#EADFFF]",
    defaultWidth: 255,
    defaultHeight: 170,
  },
  tool_recommendation: {
    role: "tool_recommendation",
    label: "Tool Recommendation",
    stageColumn: 3,
    accentHex: "#24182D",
    badgeBgClass: "bg-[#24182D]/10 dark:bg-white/12",
    badgeTextClass: "text-[#24182D] dark:text-[#EADFFF]",
    defaultWidth: 255,
    defaultHeight: 165,
  },
  task: {
    role: "task",
    label: "Execution Task",
    stageColumn: 4,
    accentHex: "#D5FA73",
    badgeBgClass: "bg-[#D5FA73]/55 dark:bg-[#D5FA73]/20",
    badgeTextClass: "text-[#15121F] dark:text-[#D5FA73]",
    defaultWidth: 255,
    defaultHeight: 170,
  },
  review: {
    role: "review",
    label: "Review Gate",
    stageColumn: 4,
    accentHex: "#FF867F",
    badgeBgClass: "bg-[#FF867F]/20",
    badgeTextClass: "text-[#A12B25] dark:text-[#FF867F]",
    defaultWidth: 255,
    defaultHeight: 165,
  },
  approval: {
    role: "approval",
    label: "Approval Stage",
    stageColumn: 4,
    accentHex: "#D5FA73",
    badgeBgClass: "bg-[#D5FA73] text-[#15121F]",
    badgeTextClass: "text-[#15121F]",
    defaultWidth: 255,
    defaultHeight: 165,
  },
  note: {
    role: "note",
    label: "Studio Note",
    stageColumn: 1,
    accentHex: "#EADFFF",
    badgeBgClass: "bg-[#EADFFF]/70 dark:bg-white/10",
    badgeTextClass: "text-[#24182D] dark:text-[#EADFFF]",
    defaultWidth: 250,
    defaultHeight: 175,
  },
};

function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
  padding = 24
): boolean {
  return !(
    a.x + a.width + padding <= b.x ||
    b.x + b.width + padding <= a.x ||
    a.y + a.height + padding <= b.y ||
    b.y + b.height + padding <= a.y
  );
}

export function placeNonOverlappingNode(
  candidate: CanvasBoardNode,
  existingNodes: CanvasBoardNode[],
  preferredOrigin?: { x: number; y: number }
): { x: number; y: number } {
  const nonFrames = existingNodes.filter((n) => n.kind !== "frame" && n.id !== candidate.id);
  const startX = preferredOrigin?.x ?? candidate.x;
  const startY = preferredOrigin?.y ?? candidate.y;

  const stepX = 320;
  const stepY = 235;

  for (let col = 0; col < 10; col++) {
    for (let row = 0; row < 10; row++) {
      const testBox = {
        x: Math.max(40, startX + col * stepX),
        y: Math.max(50, startY + row * stepY),
        width: candidate.width,
        height: candidate.height,
      };
      if (!nonFrames.some((other) => boxesOverlap(testBox, other, 26))) {
        return { x: testBox.x, y: testBox.y };
      }
    }
  }

  return { x: startX + 80, y: startY + 80 };
}

function resolveStageBucket(
  node: CanvasBoardNode,
  edges: CanvasEdge[],
  nodeDepthMap: Map<string, number>
): number {
  if (node.nodeRole && WORKFLOW_NODE_ROLE_META[node.nodeRole]) {
    const baseCol = WORKFLOW_NODE_ROLE_META[node.nodeRole].stageColumn;
    const edgeDepth = nodeDepthMap.get(node.id) ?? 0;
    // Allow multiple storyboard/concept tiers to flow cleanly without collapsing
    return Math.max(baseCol, Math.min(7, edgeDepth));
  }
  const edgeDepth = nodeDepthMap.get(node.id);
  if (typeof edgeDepth === "number" && edgeDepth > 0) return Math.min(7, edgeDepth);
  if (edges.some((e) => e.source === node.id)) return 1;
  return 2;
}

function layoutClusterNodes(
  clusterNodes: CanvasBoardNode[],
  edges: CanvasEdge[],
  direction: "horizontal" | "vertical",
  originX: number,
  originY: number
): CanvasBoardNode[] {
  if (clusterNodes.length === 0) return [];

  const depthMap = new Map<string, number>();
  const incomingCount = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const n of clusterNodes) {
    depthMap.set(n.id, 0);
    incomingCount.set(n.id, 0);
    outgoing.set(n.id, []);
  }
  for (const e of edges) {
    if (!depthMap.has(e.source) || !depthMap.has(e.target) || e.source === e.target) continue;
    outgoing.get(e.source)!.push(e.target);
    incomingCount.set(e.target, (incomingCount.get(e.target) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const [id, deg] of incomingCount.entries()) {
    if (deg === 0) queue.push(id);
  }
  const visited = new Set<string>();
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visited.has(curr)) continue;
    visited.add(curr);
    const currDepth = depthMap.get(curr) ?? 0;
    for (const next of outgoing.get(curr) ?? []) {
      depthMap.set(next, Math.max(depthMap.get(next) ?? 0, currDepth + 1));
      const rem = (incomingCount.get(next) ?? 1) - 1;
      incomingCount.set(next, rem);
      if (rem <= 0) queue.push(next);
    }
  }

  const lanes = new Map<number, CanvasBoardNode[]>();
  for (const node of clusterNodes) {
    const bucket = resolveStageBucket(node, edges, depthMap);
    const arr = lanes.get(bucket) ?? [];
    arr.push(node);
    lanes.set(bucket, arr);
  }

  const sortedLaneKeys = Array.from(lanes.keys()).sort((a, b) => a - b);
  const gapMain = 56;
  const gapCross = 28;
  const positioned: CanvasBoardNode[] = [];
  let cursorMain = direction === "horizontal" ? originX : originY;

  for (const laneIdx of sortedLaneKeys) {
    const items = lanes.get(laneIdx) ?? [];
    let cursorCross = direction === "horizontal" ? originY : originX;
    let laneBreadth = 0;

    for (const item of items) {
      const nextX = direction === "horizontal" ? cursorMain : cursorCross;
      const nextY = direction === "horizontal" ? cursorCross : cursorMain;
      positioned.push({
        ...item,
        x: Math.round(nextX),
        y: Math.round(nextY),
      });

      if (direction === "horizontal") {
        cursorCross += item.height + gapCross;
        laneBreadth = Math.max(laneBreadth, item.width);
      } else {
        cursorCross += item.width + gapCross;
        laneBreadth = Math.max(laneBreadth, item.height);
      }
    }

    cursorMain += laneBreadth + gapMain;
  }

  return positioned;
}

/**
 * Computes clean collision-free workflow positions (horizontal left-to-right or vertical top-to-bottom),
 * organizing each Prompt Section into clean swimlanes without overlap.
 */
export function autoLayoutWorkflowBoard(
  nodes: CanvasBoardNode[],
  edges: CanvasEdge[],
  direction: "horizontal" | "vertical" = "horizontal",
  onlyIds?: Set<string>
): CanvasBoardNode[] {
  const frames = nodes.filter((n) => n.kind === "frame");
  const contentNodes = nodes.filter((n) => n.kind !== "frame");

  // Incremental layout for a new prompt batch: place cleanly in a dedicated section below existing cards/frames
  if (onlyIds && onlyIds.size > 0) {
    const targetContent = contentNodes.filter((n) => onlyIds.has(n.id));
    const fixedAll = nodes.filter((n) => !onlyIds.has(n.id));
    const originX = 96;
    let originY = 120;
    if (fixedAll.length > 0) {
      const maxFixedBottom = Math.max(...fixedAll.map((n) => n.y + n.height));
      originY = Math.max(120, maxFixedBottom + 112);
    }

    const laidOutBatch = layoutClusterNodes(
      targetContent,
      edges,
      direction,
      originX,
      originY
    );
    const batchMap = new Map(laidOutBatch.map((n) => [n.id, n]));
    return [
      ...frames,
      ...contentNodes.map((n) => batchMap.get(n.id) ?? n),
    ];
  }

  // Full-canvas Organize: keep each Prompt Section / frame clustered cleanly in stacked swimlanes
  const assignedIds = new Set<string>();
  const frameGroups: Array<{ frame: CanvasBoardNode; children: CanvasBoardNode[] }> = [];

  for (const frame of frames) {
    const children = contentNodes.filter((c) => {
      if (assignedIds.has(c.id)) return false;
      const cx = c.x + c.width / 2;
      const cy = c.y + c.height / 2;
      return (
        cx >= frame.x &&
        cx <= frame.x + frame.width &&
        cy >= frame.y &&
        cy <= frame.y + frame.height
      );
    });
    for (const ch of children) assignedIds.add(ch.id);
    frameGroups.push({ frame, children });
  }

  const ungrouped = contentNodes.filter((c) => !assignedIds.has(c.id));
  const positionedMap = new Map<string, CanvasBoardNode>();
  const updatedFrames: CanvasBoardNode[] = [];

  let swimlaneY = 108;
  const originX = 96;

  for (const grp of frameGroups) {
    if (grp.children.length === 0) {
      updatedFrames.push({
        ...grp.frame,
        x: originX - 32,
        y: Math.max(40, swimlaneY - 54),
      });
      swimlaneY = Math.max(swimlaneY + 220, grp.frame.y + grp.frame.height + 84);
      continue;
    }

    const placedChildren = layoutClusterNodes(
      grp.children,
      edges,
      direction,
      originX,
      swimlaneY
    );
    for (const ch of placedChildren) positionedMap.set(ch.id, ch);

    const minX = Math.min(...placedChildren.map((c) => c.x));
    const minY = Math.min(...placedChildren.map((c) => c.y));
    const maxX = Math.max(...placedChildren.map((c) => c.x + c.width));
    const maxY = Math.max(...placedChildren.map((c) => c.y + c.height));

    const framed: CanvasBoardNode = {
      ...grp.frame,
      x: minX - 32,
      y: minY - 54,
      width: Math.max(260, maxX - minX + 64),
      height: Math.max(180, maxY - minY + 86),
    };
    updatedFrames.push(framed);
    swimlaneY = framed.y + framed.height + 96;
  }

  if (ungrouped.length > 0) {
    const placedLoose = layoutClusterNodes(
      ungrouped,
      edges,
      direction,
      originX,
      swimlaneY
    );
    for (const ch of placedLoose) positionedMap.set(ch.id, ch);
  }

  return [...updatedFrames, ...contentNodes.map((n) => positionedMap.get(n.id) ?? n)];
}

export function computeFitViewport(
  nodes: CanvasBoardNode[],
  viewportWidth: number,
  viewportHeight: number
): CanvasViewport {
  if (nodes.length === 0 || viewportWidth <= 0 || viewportHeight <= 0) {
    return { x: 0, y: 0, zoom: 1 };
  }

  const minX = Math.min(...nodes.map((n) => n.x));
  const minY = Math.min(...nodes.map((n) => n.y));
  const maxX = Math.max(...nodes.map((n) => n.x + n.width));
  const maxY = Math.max(...nodes.map((n) => n.y + n.height));

  const contentW = Math.max(240, maxX - minX);
  const contentH = Math.max(180, maxY - minY);
  const pad = 48;

  const scaleX = (viewportWidth - pad * 2) / contentW;
  const scaleY = (viewportHeight - pad * 2) / contentH;
  const zoom = Math.min(1.15, Math.max(0.1, Math.round(Math.min(scaleX, scaleY) * 100) / 100));

  const centerX = minX + contentW / 2;
  const centerY = minY + contentH / 2;

  return {
    x: Math.round(viewportWidth / 2 - centerX * zoom),
    y: Math.round(viewportHeight / 2 - centerY * zoom),
    zoom,
  };
}
