"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  Download,
  Eraser,
  Files,
  FileText,
  Frame,
  GitBranch,
  Hand,
  Highlighter,
  History,
  ImagePlus,
  LayoutGrid,
  Link2,
  Loader2,
  Mail,
  Maximize2,
  Minimize2,
  MousePointer2,
  Pencil,
  PenTool,
  Redo2,
  RotateCcw,
  Save,
  Scan,
  SlidersHorizontal,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  Upload,
  User,
  UserPlus,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useAppContext } from "@/components/providers/AppProviders";
import { broadcastLocalSync, useRealtimeSync } from "@/lib/hooks/useRealtimeSync";
import {
  AgentChatMessage,
  ProductionPromptDraftPayload,
  PromptAgentPanel,
  PromptAttachmentRef,
} from "@/components/ai/PromptAgentPanel";
import {
  CanvasGenerationProgressState,
  CanvasVoiceAssistant,
} from "@/components/ai/CanvasVoiceAssistant";
import {
  LeftCanvasSavedTrigger,
  SavedConceptsDrawer,
} from "@/components/ai/SavedConceptsDrawer";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { applyCanvasPlanToBoard } from "@/lib/ai/canvas-agent";
import {
  autoLayoutWorkflowBoard,
  computeFitViewport,
  WORKFLOW_NODE_ROLE_META,
} from "@/lib/ai/canvas-layout";
import { uploadWorkspaceFile } from "@/lib/upload-client";
import {
  cn,
  copyToClipboard,
  formatRelativeTime,
  generateClientId,
  isImageMediaUrl,
} from "@/lib/utils";
import {
  AiProposedCanvasPlan,
  AssetItem,
  CanvasBoardNode,
  CanvasCollaborator,
  CanvasCollaboratorPermission,
  CanvasEdge,
  CanvasNodeKind,
  CanvasNodeStatus,
  CanvasOperationLog,
  CanvasPoint,
  CanvasStroke,
  CanvasStrokeTool,
  CanvasVersionSnapshot,
  CanvasViewport,
  CanvasWorkflowNodeRole,
  ClientFileRef,
  ProjectCanvasBoard as ProjectCanvasBoardData,
  PromptAgentContextMode,
  SavedConceptItem,
} from "@/types/domain";

type BoardTool =
  | "select"
  | "pan"
  | "pen"
  | "highlighter"
  | "arrow"
  | "rect"
  | "circle"
  | "sticky"
  | "idea"
  | "frame"
  | "text"
  | "eraser";

interface ProjectCanvasBoardProps {
  projectId: string;
  projectTitle: string;
  canEdit: boolean;
  currentUserName: string;
  brandAssets: ClientFileRef[];
  referenceFiles: ClientFileRef[];
  productionAssets: AssetItem[];
  onCountChange?: (count: number) => void;
  onSaveAsProductionPrompt?: (draft: ProductionPromptDraftPayload) => void;
  collaboratorEmailOptions?: Array<{ name: string; email: string }>;
  guestInviteToken?: string;
}

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 3.0;

const INK_SWATCHES = [
  { label: "Electric Violet", value: "#592CE5" },
  { label: "Obsidian", value: "#1F1A30" },
  { label: "Acid Lime", value: "#8EC316" },
  { label: "Hot Guava", value: "#FF6B63" },
  { label: "Azure", value: "#0284C7" },
  { label: "Amber", value: "#D97706" },
];

const CARD_SWATCHES = [
  { label: "Soft Lime", value: "#E7FC9E" },
  { label: "Mist Lilac", value: "#EFE7FF" },
  { label: "Blush Guava", value: "#FFE1DD" },
  { label: "Cream Amber", value: "#FEF3C7" },
  { label: "Cloud Sky", value: "#DFF2FE" },
  { label: "Pearl", value: "#F5F3FA" },
];

const THOUGHT_TAGS = ["Hook", "Concept", "Visual", "Script", "Copy", "Dev", "Marketing", "Todo"];

const TOOL_LABEL_MAP: Record<BoardTool, string> = {
  select: "Select",
  pan: "Pan",
  sticky: "Sticky",
  idea: "Thought",
  frame: "Zone",
  text: "Text",
  pen: "Pen",
  highlighter: "Highlight",
  arrow: "Arrow",
  rect: "Rectangle",
  circle: "Circle",
  eraser: "Eraser",
};

function buildSmoothSvgPath(points: CanvasPoint[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    return `M ${points[0].x} ${points[0].y} L ${points[0].x + 0.5} ${points[0].y + 0.5}`;
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x} ${points[i].y}, ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

function pointNearStroke(pt: CanvasPoint, stroke: CanvasStroke, threshold = 16): boolean {
  if (stroke.points.length === 0) return false;
  if (stroke.tool === "rect" || stroke.tool === "circle") {
    const a = stroke.points[0];
    const b = stroke.points[stroke.points.length - 1];
    const minX = Math.min(a.x, b.x) - threshold;
    const maxX = Math.max(a.x, b.x) + threshold;
    const minY = Math.min(a.y, b.y) - threshold;
    const maxY = Math.max(a.y, b.y) + threshold;
    if (pt.x < minX || pt.x > maxX || pt.y < minY || pt.y > maxY) return false;
    const nearLeft = Math.abs(pt.x - Math.min(a.x, b.x)) <= threshold;
    const nearRight = Math.abs(pt.x - Math.max(a.x, b.x)) <= threshold;
    const nearTop = Math.abs(pt.y - Math.min(a.y, b.y)) <= threshold;
    const nearBottom = Math.abs(pt.y - Math.max(a.y, b.y)) <= threshold;
    return nearLeft || nearRight || nearTop || nearBottom;
  }
  for (const p of stroke.points) {
    if (Math.hypot(p.x - pt.x, p.y - pt.y) <= threshold) return true;
  }
  if (stroke.tool === "arrow" && stroke.points.length >= 2) {
    const a = stroke.points[0];
    const b = stroke.points[stroke.points.length - 1];
    const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    if (l2 === 0) return false;
    const t = Math.max(
      0,
      Math.min(1, ((pt.x - a.x) * (b.x - a.x) + (pt.y - a.y) * (b.y - a.y)) / l2)
    );
    const projX = a.x + t * (b.x - a.x);
    const projY = a.y + t * (b.y - a.y);
    return Math.hypot(pt.x - projX, pt.y - projY) <= threshold;
  }
  return false;
}

const NODE_STATUS_LABELS: Record<CanvasNodeStatus, string> = {
  draft: "Draft",
  ready: "Ready",
  in_progress: "In Progress",
  approved: "Approved",
  done: "Done",
};

const NODE_STATUS_CYCLE: CanvasNodeStatus[] = [
  "draft",
  "ready",
  "in_progress",
  "approved",
  "done",
];

function computeEdgeBezier(
  source: CanvasBoardNode,
  target: CanvasBoardNode
): { path: string; midX: number; midY: number } {
  const sx = source.x + source.width;
  const sy = source.y + source.height / 2;
  const tx = target.x;
  const ty = target.y + target.height / 2;

  // Use vertical ports when nodes are stacked vertically
  const horizontalGap = Math.abs(target.x - source.x);
  const verticalGap = Math.abs(target.y - source.y);
  if (verticalGap > horizontalGap * 1.15 && target.y > source.y) {
    const vsx = source.x + source.width / 2;
    const vsy = source.y + source.height;
    const vtx = target.x + target.width / 2;
    const vty = target.y;
    const dy = Math.max(48, Math.abs(vty - vsy) * 0.45);
    return {
      path: `M ${vsx} ${vsy} C ${vsx} ${vsy + dy}, ${vtx} ${vty - dy}, ${vtx} ${vty}`,
      midX: (vsx + vtx) / 2,
      midY: (vsy + vty) / 2,
    };
  }

  const dx = Math.max(54, Math.abs(tx - sx) * 0.45);
  return {
    path: `M ${sx} ${sy} C ${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}`,
    midX: (sx + tx) / 2,
    midY: (sy + ty) / 2,
  };
}

export function ProjectCanvasBoard({
  projectId,
  projectTitle,
  canEdit,
  currentUserName,
  brandAssets,
  referenceFiles,
  productionAssets,
  onCountChange,
  onSaveAsProductionPrompt,
  collaboratorEmailOptions = [],
  guestInviteToken,
}: ProjectCanvasBoardProps) {
  const { toast } = useAppContext();

  const [loading, setLoading] = useState(true);
  const [nodes, setNodes] = useState<CanvasBoardNode[]>([]);
  const [edges, setEdges] = useState<CanvasEdge[]>([]);
  const [strokes, setStrokes] = useState<CanvasStroke[]>([]);
  const [versions, setVersions] = useState<CanvasVersionSnapshot[]>([]);
  const [savedConcepts, setSavedConcepts] = useState<SavedConceptItem[]>([]);
  const [collaborators, setCollaborators] = useState<CanvasCollaborator[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [invitePermission, setInvitePermission] =
    useState<CanvasCollaboratorPermission>("editor");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [savedDrawerOpen, setSavedDrawerOpen] = useState(false);
  const [operationLogs, setOperationLogs] = useState<CanvasOperationLog[]>([]);
  const [activeVersionLabel, setActiveVersionLabel] = useState("v1");
  const [layoutDirection, setLayoutDirection] = useState<"horizontal" | "vertical">("horizontal");
  const [connectingFromId, setConnectingFromId] = useState<string | null>(null);
  const [detailNodeId, setDetailNodeId] = useState<string | null>(null);
  const [nodeAiBusyId, setNodeAiBusyId] = useState<string | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [viewport, setViewport] = useState<CanvasViewport>({ x: -40, y: -30, zoom: 1 });
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [lastUpdatedByName, setLastUpdatedByName] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  const [tool, setTool] = useState<BoardTool>(canEdit ? "select" : "pan");
  const [inkColor, setInkColor] = useState<string>("#592CE5");
  const [strokeWidth, setStrokeWidth] = useState<number>(3);
  const [cardColor, setCardColor] = useState<string>("#E7FC9E");
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const selectedNodeId = selectedNodeIds[selectedNodeIds.length - 1] ?? null;
  const setSelectedNodeId = useCallback((id: string | null) => {
    setSelectedNodeIds(id ? [id] : []);
  }, []);

  const [controlsOpen, setControlsOpen] = useState(false);
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);

  // Prompt Agent drawer state (collapsed by default, state preserved across toggle & minimize)
  const [agentOpen, setAgentOpen] = useState(false);
  const [agentMinimized, setAgentMinimized] = useState(false);
  const [agentHovered, setAgentHovered] = useState(false);
  const [agentAnchor, setAgentAnchor] = useState<{ top: number; left: number } | null>(null);
  const agentBtnRef = useRef<HTMLButtonElement | null>(null);
  const [agentMessages, setAgentMessages] = useState<AgentChatMessage[]>([]);
  const [agentContextMode, setAgentContextMode] =
    useState<PromptAgentContextMode>("entire_canvas");
  const [agentTargetTool, setAgentTargetTool] = useState<string>("Gemini");

  // Voice / AI Auto-Generation Live Animation State
  const [aiWorkState, setAiWorkState] = useState<CanvasGenerationProgressState | null>(null);
  const [newlyGeneratedIds, setNewlyGeneratedIds] = useState<Set<string>>(() => new Set());
  const freshClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hover-only attribution states
  const [hoveredHeader, setHoveredHeader] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredStrokeMeta, setHoveredStrokeMeta] = useState<{
    name: string;
    at?: string;
    x: number;
    y: number;
  } | null>(null);

  const [draftStroke, setDraftStroke] = useState<CanvasStroke | null>(null);
  const historyRef = useRef<
    Array<{ nodes: CanvasBoardNode[]; edges: CanvasEdge[]; strokes: CanvasStroke[] }>
  >([]);
  const historyIdxRef = useRef<number>(-1);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });

  const boardRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const fullscreenPinRef = useRef<HTMLDivElement>(null);
  const cursorInsideBoardRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingInFlightRef = useRef(false);
  const initializedRef = useRef(false);
  const lastSavedAtRef = useRef<string | null>(null);

  useEffect(() => {
    lastSavedAtRef.current = lastSavedAt;
  }, [lastSavedAt]);

  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const strokesRef = useRef(strokes);
  const versionsRef = useRef(versions);
  const savedConceptsRef = useRef(savedConcepts);
  const operationLogsRef = useRef(operationLogs);
  const activeVersionRef = useRef(activeVersionLabel);
  const agentMessagesRef = useRef<AgentChatMessage[]>(agentMessages);
  const viewportRef = useRef(viewport);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  useEffect(() => {
    versionsRef.current = versions;
  }, [versions]);

  useEffect(() => {
    savedConceptsRef.current = savedConcepts;
  }, [savedConcepts]);

  useEffect(() => {
    operationLogsRef.current = operationLogs;
  }, [operationLogs]);

  useEffect(() => {
    activeVersionRef.current = activeVersionLabel;
  }, [activeVersionLabel]);

  useEffect(() => {
    agentMessagesRef.current = agentMessages;
  }, [agentMessages]);

  useEffect(() => {
    viewportRef.current = viewport;
  }, [viewport]);

  const interactionRef = useRef<
    | { type: "none" }
    | { type: "pan"; startClientX: number; startClientY: number; startVx: number; startVy: number }
    | { type: "draw"; stroke: CanvasStroke }
    | { type: "erase" }
    | { type: "dragNode"; id: string; startClientX: number; startClientY: number; origX: number; origY: number }
    | { type: "resizeNode"; id: string; startClientX: number; startClientY: number; origW: number; origH: number }
  >({ type: "none" });

  useEffect(() => {
    onCountChange?.(nodes.length + strokes.length);
  }, [nodes.length, strokes.length, onCountChange]);

  // Close open popovers on outside click
  useEffect(() => {
    if (!controlsOpen && !(fullscreen && imagePickerOpen)) return;
    function onDocPointerDown(e: PointerEvent) {
      if (controlsOpen && controlsRef.current && !controlsRef.current.contains(e.target as Node)) {
        setControlsOpen(false);
        setImagePickerOpen(false);
      }
      if (
        fullscreen &&
        imagePickerOpen &&
        fullscreenPinRef.current &&
        !fullscreenPinRef.current.contains(e.target as Node)
      ) {
        setImagePickerOpen(false);
      }
    }
    document.addEventListener("pointerdown", onDocPointerDown);
    return () => document.removeEventListener("pointerdown", onDocPointerDown);
  }, [controlsOpen, fullscreen, imagePickerOpen]);

  // Lock page body scroll when canvas is in Fullscreen
  useEffect(() => {
    if (!fullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [fullscreen]);

  const syncHistoryFlags = useCallback(() => {
    setHistoryMeta({
      canUndo: historyIdxRef.current > 0,
      canRedo: historyIdxRef.current >= 0 && historyIdxRef.current < historyRef.current.length - 1,
    });
  }, []);

  const pushHistory = useCallback(
    (
      nextNodes: CanvasBoardNode[],
      nextStrokes: CanvasStroke[],
      nextEdges: CanvasEdge[] = edgesRef.current
    ) => {
      const snap = {
        nodes: structuredClone(nextNodes),
        edges: structuredClone(nextEdges),
        strokes: structuredClone(nextStrokes),
      };
      const trimmed = historyRef.current.slice(0, historyIdxRef.current + 1);
      trimmed.push(snap);
      if (trimmed.length > 40) trimmed.shift();
      historyRef.current = trimmed;
      historyIdxRef.current = trimmed.length - 1;
      syncHistoryFlags();
    },
    [syncHistoryFlags]
  );

  // Load saved board on mount
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const endpoint = guestInviteToken
          ? `/api/canvas-invite/${encodeURIComponent(guestInviteToken)}`
          : `/api/projects/${projectId}/canvas`;
        const res = await fetch(endpoint, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { board?: ProjectCanvasBoardData };
        if (cancelled || !data.board) return;
        const loadedNodes = data.board.nodes ?? [];
        const loadedEdges = data.board.edges ?? [];
        const loadedStrokes = data.board.strokes ?? [];
        const loadedVersions = data.board.versions ?? [];
        const loadedSaved = data.board.savedConcepts ?? [];
        const loadedCollaborators = data.board.collaborators ?? [];
        const loadedLogs = data.board.operationLogs ?? [];
        const loadedConv = (data.board.aiConversation ?? []) as AgentChatMessage[];
        nodesRef.current = loadedNodes;
        edgesRef.current = loadedEdges;
        strokesRef.current = loadedStrokes;
        versionsRef.current = loadedVersions;
        savedConceptsRef.current = loadedSaved;
        operationLogsRef.current = loadedLogs;
        activeVersionRef.current = data.board.activeVersionLabel ?? "v1";
        setNodes(loadedNodes);
        setEdges(loadedEdges);
        setStrokes(loadedStrokes);
        setVersions(loadedVersions);
        setSavedConcepts(loadedSaved);
        setCollaborators(loadedCollaborators);
        setOperationLogs(loadedLogs);
        setActiveVersionLabel(data.board.activeVersionLabel ?? "v1");
        if (loadedConv.length > 0) {
          agentMessagesRef.current = loadedConv;
          setAgentMessages(loadedConv);
        }
        if (data.board.viewport) {
          viewportRef.current = data.board.viewport;
          setViewport(data.board.viewport);
        }
        setLastSavedAt(data.board.updatedAt ?? null);
        setLastUpdatedByName(data.board.updatedByName ?? null);
        historyRef.current = [
          {
            nodes: structuredClone(loadedNodes),
            edges: structuredClone(loadedEdges),
            strokes: structuredClone(loadedStrokes),
          },
        ];
        historyIdxRef.current = 0;
        syncHistoryFlags();
      } finally {
        if (!cancelled) {
          setLoading(false);
          initializedRef.current = true;
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [guestInviteToken, projectId, syncHistoryFlags]);

  const syncRemoteBoard = useCallback(async () => {
    if (!initializedRef.current) return;
    if (saveTimerRef.current || savingInFlightRef.current) return;
    if (interactionRef.current.type !== "none") return;
    if (
      typeof document !== "undefined" &&
      document.activeElement &&
      (document.activeElement.tagName === "TEXTAREA" || document.activeElement.tagName === "INPUT") &&
      boardRef.current?.contains(document.activeElement)
    ) {
      return;
    }
    try {
      const endpoint = guestInviteToken
        ? `/api/canvas-invite/${encodeURIComponent(guestInviteToken)}?_=${Date.now()}`
        : `/api/projects/${projectId}/canvas?_=${Date.now()}`;
      const res = await fetch(endpoint, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { board?: ProjectCanvasBoardData };
      if (!data.board) return;
      if (data.board.updatedAt && data.board.updatedAt === lastSavedAtRef.current) {
        return;
      }
      if (saveTimerRef.current || savingInFlightRef.current || interactionRef.current.type !== "none") return;
      const nextNodes = data.board.nodes ?? [];
      const nextEdges = data.board.edges ?? [];
      const nextStrokes = data.board.strokes ?? [];
      nodesRef.current = nextNodes;
      edgesRef.current = nextEdges;
      strokesRef.current = nextStrokes;
      setNodes(nextNodes);
      setEdges(nextEdges);
      setStrokes(nextStrokes);
      if (data.board.versions) {
        versionsRef.current = data.board.versions;
        setVersions(data.board.versions);
      }
      if (data.board.savedConcepts) {
        savedConceptsRef.current = data.board.savedConcepts;
        setSavedConcepts(data.board.savedConcepts);
      }
      if (data.board.collaborators) {
        setCollaborators(data.board.collaborators);
      }
      if (data.board.operationLogs) {
        operationLogsRef.current = data.board.operationLogs;
        setOperationLogs(data.board.operationLogs);
      }
      if (data.board.activeVersionLabel) {
        activeVersionRef.current = data.board.activeVersionLabel;
        setActiveVersionLabel(data.board.activeVersionLabel);
      }
      setLastSavedAt(data.board.updatedAt ?? null);
      setLastUpdatedByName(data.board.updatedByName ?? null);
    } catch {
      // Ignore transient canvas sync error
    }
  }, [guestInviteToken, projectId]);

  useRealtimeSync("supabase", syncRemoteBoard, {
    projectId,
    includeCanvas: true,
    pollIntervalMs: 4000,
  });

  const persistBoardNow = useCallback(
    async (
      nextNodes = nodesRef.current,
      nextStrokes = strokesRef.current,
      nextViewport = viewportRef.current,
      nextEdges = edgesRef.current,
      nextVersions = versionsRef.current,
      nextLogs = operationLogsRef.current,
      nextConv = agentMessagesRef.current,
      nextVersionLabel = activeVersionRef.current,
      nextSavedConcepts = savedConceptsRef.current
    ) => {
      if (!canEdit) return;
      savingInFlightRef.current = true;
      setSaveState("saving");
      try {
        const endpoint = guestInviteToken
          ? `/api/canvas-invite/${encodeURIComponent(guestInviteToken)}`
          : `/api/projects/${projectId}/canvas`;
        const res = await fetch(endpoint, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nodes: nextNodes,
            edges: nextEdges,
            strokes: nextStrokes,
            viewport: nextViewport,
            versions: nextVersions,
            operationLogs: nextLogs,
            aiConversation: nextConv.filter((m) => !m.isStreaming),
            savedConcepts: nextSavedConcepts,
            activeVersionLabel: nextVersionLabel,
          }),
        });
        const data = (await res.json()) as { board?: ProjectCanvasBoardData; error?: string };
        if (!res.ok) {
          throw new Error(data.error || "Save failed");
        }
        setLastSavedAt(data.board?.updatedAt ?? new Date().toISOString());
        setLastUpdatedByName(data.board?.updatedByName ?? currentUserName);
        setSaveState("saved");
        broadcastLocalSync("canvas_updated", projectId);
      } catch (err) {
        setSaveState("error");
        toast({
          title: "Canvas save error",
          description: err instanceof Error ? err.message : "Could not save board",
          variant: "warning",
        });
      } finally {
        savingInFlightRef.current = false;
      }
    },
    [canEdit, currentUserName, guestInviteToken, projectId, toast]
  );

  const scheduleAutoSave = useCallback(() => {
    if (!canEdit || !initializedRef.current) return;
    setSaveState("saving");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void persistBoardNow();
    }, 900);
  }, [canEdit, persistBoardNow]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const applyUpdate = useCallback(
    (
      nextNodes: CanvasBoardNode[],
      nextStrokes: CanvasStroke[],
      recordHistory = true,
      nextEdges: CanvasEdge[] = edgesRef.current
    ) => {
      nodesRef.current = nextNodes;
      edgesRef.current = nextEdges;
      strokesRef.current = nextStrokes;
      setNodes(nextNodes);
      setEdges(nextEdges);
      setStrokes(nextStrokes);
      if (recordHistory) pushHistory(nextNodes, nextStrokes, nextEdges);
      scheduleAutoSave();
    },
    [pushHistory, scheduleAutoSave]
  );

  const handleUndo = useCallback(() => {
    if (!canEdit || historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    const snap = historyRef.current[historyIdxRef.current];
    if (!snap) return;
    const nextNodes = structuredClone(snap.nodes);
    const nextEdges = structuredClone(snap.edges ?? []);
    const nextStrokes = structuredClone(snap.strokes);
    nodesRef.current = nextNodes;
    edgesRef.current = nextEdges;
    strokesRef.current = nextStrokes;
    setNodes(nextNodes);
    setEdges(nextEdges);
    setStrokes(nextStrokes);
    syncHistoryFlags();
    scheduleAutoSave();
  }, [canEdit, scheduleAutoSave, syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    if (!canEdit || historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    const snap = historyRef.current[historyIdxRef.current];
    if (!snap) return;
    const nextNodes = structuredClone(snap.nodes);
    const nextEdges = structuredClone(snap.edges ?? []);
    const nextStrokes = structuredClone(snap.strokes);
    nodesRef.current = nextNodes;
    edgesRef.current = nextEdges;
    strokesRef.current = nextStrokes;
    setNodes(nextNodes);
    setEdges(nextEdges);
    setStrokes(nextStrokes);
    syncHistoryFlags();
    scheduleAutoSave();
  }, [canEdit, scheduleAutoSave, syncHistoryFlags]);

  const deleteSelectedNode = useCallback(() => {
    if (!canEdit || selectedNodeIds.length === 0) return;
    const toDelete = new Set(selectedNodeIds);
    const nextNodes = nodesRef.current.filter((n) => !toDelete.has(n.id));
    const nextEdges = edgesRef.current.filter(
      (e) => !toDelete.has(e.source) && !toDelete.has(e.target)
    );
    setSelectedNodeIds([]);
    applyUpdate(nextNodes, strokesRef.current, true, nextEdges);
  }, [applyUpdate, canEdit, selectedNodeIds]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.code === "Space" && !isEditableTarget(e.target)) {
        if (cursorInsideBoardRef.current || fullscreen) {
          e.preventDefault();
        }
        setSpacePressed(true);
      }
      if (isEditableTarget(e.target)) {
        if (e.key === "Escape") {
          (e.target as HTMLElement).blur();
          setSelectedNodeId(null);
        }
        return;
      }
      if (e.key === "Escape") {
        setSelectedNodeId(null);
        setControlsOpen(false);
        setImagePickerOpen(false);
        if (fullscreen) setFullscreen(false);
        return;
      }
      if (!canEdit) return;

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((mod && e.key.toLowerCase() === "y") || (mod && e.shiftKey && e.key.toLowerCase() === "z")) {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedNodeId) {
        e.preventDefault();
        deleteSelectedNode();
      } else if (!mod && e.key.toLowerCase() === "v") setTool("select");
      else if (!mod && e.key.toLowerCase() === "h") setTool("pan");
      else if (!mod && e.key.toLowerCase() === "p") setTool("pen");
      else if (!mod && e.key.toLowerCase() === "n") setTool("sticky");
    }

    function onKeyUp(e: KeyboardEvent) {
      if (e.code === "Space") setSpacePressed(false);
    }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [canEdit, deleteSelectedNode, fullscreen, handleRedo, handleUndo, selectedNodeId, setSelectedNodeId]);

  function clientToBoard(clientX: number, clientY: number): CanvasPoint {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return { x: 200, y: 200 };
    const x = (clientX - rect.left - viewportRef.current.x) / viewportRef.current.zoom;
    const y = (clientY - rect.top - viewportRef.current.y) / viewportRef.current.zoom;
    return {
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
    };
  }

  function addNodeAt(
    kind: CanvasNodeKind,
    x: number,
    y: number,
    extra?: Partial<CanvasBoardNode>
  ) {
    if (!canEdit) return;
    const defaults: Record<
      CanvasNodeKind,
      { w: number; h: number; title?: string; text: string; color: string; tag?: string }
    > = {
      sticky: { w: 220, h: 170, text: "", color: cardColor },
      idea: {
        w: 280,
        h: 210,
        title: "Idea / Direction",
        text: "",
        color: "#FFFFFF",
        tag: "Concept",
      },
      frame: { w: 460, h: 300, title: "Concept Zone", text: "", color: "#592CE5" },
      text: { w: 240, h: 72, text: "Type a thought...", color: "#15121F" },
      image: { w: 260, h: 220, title: "Reference", text: "", color: "#FFFFFF" },
    };
    const cfg = defaults[kind];
    const id = generateClientId();
    const node: CanvasBoardNode = {
      id,
      kind,
      x: Math.round(x - cfg.w / 2),
      y: Math.round(y - cfg.h / 2),
      width: cfg.w,
      height: cfg.h,
      title: extra?.title ?? cfg.title,
      text: extra?.text ?? cfg.text,
      color: extra?.color ?? cfg.color,
      tag: extra?.tag ?? cfg.tag,
      imageUrl: extra?.imageUrl,
      createdByName: currentUserName,
      updatedAt: new Date().toISOString(),
    };
    const nextNodes = [...nodesRef.current, node];
    setSelectedNodeId(id);
    setTool("select");
    applyUpdate(nextNodes, strokesRef.current, true);
  }

  function addPresetCenter(kind: CanvasNodeKind) {
    setCollapsed(false);
    const rect = boardRef.current?.getBoundingClientRect();
    const cx = rect ? (rect.width / 2 - viewportRef.current.x) / viewportRef.current.zoom : 420;
    const cy = rect ? (rect.height / 2 - viewportRef.current.y) / viewportRef.current.zoom : 230;
    const jitter = (nodesRef.current.length % 5) * 18;
    addNodeAt(kind, cx + jitter, cy + jitter);
    setControlsOpen(false);
  }

  function updateNodeField(id: string, patch: Partial<CanvasBoardNode>, commitHistory = false) {
    if (!canEdit) return;
    const next = nodesRef.current.map((n) =>
      n.id === id
        ? { ...n, ...patch, createdByName: currentUserName, updatedAt: new Date().toISOString() }
        : n
    );
    nodesRef.current = next;
    setNodes(next);
    if (commitHistory) pushHistory(next, strokesRef.current);
    scheduleAutoSave();
  }

  function handleBoardPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("[data-canvas-node]")) return;
    if ((e.target as HTMLElement).closest("[data-canvas-chrome]")) return;
    if ((e.target as HTMLElement).closest("[data-agent-panel]")) return;
    setHoveredStrokeMeta(null);

    if (e.button === 1 || spacePressed || tool === "pan" || !canEdit) {
      if (e.button === 1) e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = {
        type: "pan",
        startClientX: e.clientX,
        startClientY: e.clientY,
        startVx: viewportRef.current.x,
        startVy: viewportRef.current.y,
      };
      return;
    }

    const pt = clientToBoard(e.clientX, e.clientY);

    if (tool === "select") {
      setSelectedNodeId(null);
      return;
    }

    if (tool === "sticky" || tool === "idea" || tool === "frame" || tool === "text") {
      addNodeAt(tool, pt.x, pt.y);
      return;
    }

    if (tool === "eraser") {
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = { type: "erase" };
      const remaining = strokesRef.current.filter((s) => !pointNearStroke(pt, s));
      if (remaining.length !== strokesRef.current.length) {
        applyUpdate(nodesRef.current, remaining, true);
      }
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    const stroke: CanvasStroke = {
      id: generateClientId(),
      tool: tool as CanvasStrokeTool,
      points: [pt],
      color: inkColor,
      width: tool === "highlighter" ? Math.max(14, strokeWidth * 4) : strokeWidth,
      createdByName: currentUserName,
      createdAt: new Date().toISOString(),
    };
    interactionRef.current = { type: "draw", stroke };
    setDraftStroke(stroke);
  }

  function handleBoardPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const active = interactionRef.current;

    if (active.type === "none") {
      if ((e.target as HTMLElement).closest("[data-canvas-node]")) {
        if (hoveredStrokeMeta) setHoveredStrokeMeta(null);
        return;
      }
      const rect = boardRef.current?.getBoundingClientRect();
      if (!rect) return;
      const pt = clientToBoard(e.clientX, e.clientY);
      const hit = [...strokesRef.current].reverse().find((s) => pointNearStroke(pt, s, 14));
      if (hit && hit.createdByName) {
        setHoveredStrokeMeta({
          name: hit.createdByName,
          at: hit.createdAt,
          x: Math.min(rect.width - 170, Math.max(12, e.clientX - rect.left + 12)),
          y: Math.max(12, e.clientY - rect.top - 34),
        });
      } else if (hoveredStrokeMeta) {
        setHoveredStrokeMeta(null);
      }
      return;
    }

    setHoveredStrokeMeta(null);

    if (active.type === "pan") {
      const dx = e.clientX - active.startClientX;
      const dy = e.clientY - active.startClientY;
      const vp = viewportRef.current;
      const nextVp = {
        ...vp,
        x: active.startVx + dx,
        y: active.startVy + dy,
      };
      viewportRef.current = nextVp;
      setViewport(nextVp);
      return;
    }

    if (active.type === "dragNode") {
      const dx = (e.clientX - active.startClientX) / viewportRef.current.zoom;
      const dy = (e.clientY - active.startClientY) / viewportRef.current.zoom;
      const next = nodesRef.current.map((n) =>
        n.id === active.id
          ? {
              ...n,
              x: Math.round(active.origX + dx),
              y: Math.round(active.origY + dy),
            }
          : n
      );
      nodesRef.current = next;
      setNodes(next);
      return;
    }

    if (active.type === "resizeNode") {
      const dx = (e.clientX - active.startClientX) / viewportRef.current.zoom;
      const dy = (e.clientY - active.startClientY) / viewportRef.current.zoom;
      const next = nodesRef.current.map((n) =>
        n.id === active.id
          ? {
              ...n,
              width: Math.max(140, Math.round(active.origW + dx)),
              height: Math.max(64, Math.round(active.origH + dy)),
            }
          : n
      );
      nodesRef.current = next;
      setNodes(next);
      return;
    }

    const pt = clientToBoard(e.clientX, e.clientY);

    if (active.type === "erase") {
      const remaining = strokesRef.current.filter((s) => !pointNearStroke(pt, s));
      if (remaining.length !== strokesRef.current.length) {
        strokesRef.current = remaining;
        setStrokes(remaining);
        scheduleAutoSave();
      }
      return;
    }

    if (active.type === "draw") {
      const s = active.stroke;
      const isShape = s.tool === "arrow" || s.tool === "rect" || s.tool === "circle";
      const updated: CanvasStroke = isShape
        ? { ...s, points: [s.points[0], pt] }
        : { ...s, points: [...s.points, pt] };
      active.stroke = updated;
      setDraftStroke(updated);
    }
  }

  function handleBoardPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const active = interactionRef.current;
    interactionRef.current = { type: "none" };
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (active.type === "draw") {
      const finished = active.stroke;
      setDraftStroke(null);
      if (finished.points.length >= 2) {
        applyUpdate(nodesRef.current, [...strokesRef.current, finished], true);
      }
    } else if (active.type === "dragNode" || active.type === "resizeNode") {
      pushHistory(nodesRef.current, strokesRef.current);
      scheduleAutoSave();
    } else if (active.type === "erase") {
      pushHistory(nodesRef.current, strokesRef.current);
      scheduleAutoSave();
    } else if (active.type === "pan" && canEdit) {
      scheduleAutoSave();
    }
  }

  const adjustZoom = useCallback(
    (delta: number, focalClientX?: number, focalClientY?: number) => {
      const rect = boardRef.current?.getBoundingClientRect();
      const vp = viewportRef.current;
      const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((vp.zoom + delta) * 100) / 100));
      let nextVp: CanvasViewport;
      if (!rect || focalClientX === undefined || focalClientY === undefined) {
        if (rect) {
          const cx = rect.width / 2;
          const cy = rect.height / 2;
          const scale = nextZoom / vp.zoom;
          nextVp = {
            zoom: nextZoom,
            x: cx - (cx - vp.x) * scale,
            y: cy - (cy - vp.y) * scale,
          };
        } else {
          nextVp = { ...vp, zoom: nextZoom };
        }
      } else {
        const rx = focalClientX - rect.left;
        const ry = focalClientY - rect.top;
        const scale = nextZoom / vp.zoom;
        nextVp = {
          zoom: nextZoom,
          x: rx - (rx - vp.x) * scale,
          y: ry - (ry - vp.y) * scale,
        };
      }
      viewportRef.current = nextVp;
      setViewport(nextVp);
    },
    []
  );

  // Non-passive wheel & touchmove lock inside canvas so only the canvas pans/zooms infinitely (never outer page)
  useEffect(() => {
    const el = boardRef.current;
    if (!el || collapsed) return;

    function onNativeWheel(e: WheelEvent) {
      if ((e.target as HTMLElement | null)?.closest("[data-agent-panel]")) return;
      e.preventDefault();
      e.stopPropagation();
      const vp = viewportRef.current;
      if (e.ctrlKey || e.metaKey) {
        const step = Math.max(0.03, Math.round(vp.zoom * 0.14 * 100) / 100);
        const delta = e.deltaY < 0 ? step : -step;
        adjustZoom(delta, e.clientX, e.clientY);
        return;
      }
      const nextVp: CanvasViewport = {
        ...vp,
        x: vp.x - e.deltaX,
        y: vp.y - e.deltaY,
      };
      viewportRef.current = nextVp;
      setViewport(nextVp);
    }

    function onNativeTouchMove(e: TouchEvent) {
      if ((e.target as HTMLElement | null)?.closest("[data-agent-panel]")) return;
      if (!isEditableTarget(e.target)) {
        e.preventDefault();
      }
    }

    el.addEventListener("wheel", onNativeWheel, { passive: false });
    el.addEventListener("touchmove", onNativeTouchMove, { passive: false });
    return () => {
      el.removeEventListener("wheel", onNativeWheel);
      el.removeEventListener("touchmove", onNativeTouchMove);
    };
  }, [adjustZoom, collapsed, fullscreen]);

  async function handlePinUploadedImage(files: FileList | null) {
    const file = files?.[0];
    if (!file || !canEdit) return;
    setUploadingImage(true);
    try {
      const up = await uploadWorkspaceFile(file, "project-assets");
      setCollapsed(false);
      const rect = boardRef.current?.getBoundingClientRect();
      const cx = rect ? (rect.width / 2 - viewportRef.current.x) / viewportRef.current.zoom : 420;
      const cy = rect ? (rect.height / 2 - viewportRef.current.y) / viewportRef.current.zoom : 230;
      addNodeAt("image", cx, cy, {
        title: file.name,
        imageUrl: up.url,
        text: "",
      });
      setImagePickerOpen(false);
      setControlsOpen(false);
    } catch (err) {
      toast({
        title: "Image upload failed",
        description: err instanceof Error ? err.message : "Could not upload image",
        variant: "error",
      });
    } finally {
      setUploadingImage(false);
    }
  }

  function exportPng() {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 1000;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#FBF9FE";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = "#DDD6FE";
    for (let gx = 24; gx < canvas.width; gx += 32) {
      for (let gy = 24; gy < canvas.height; gy += 32) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const s of strokesRef.current) {
      if (s.points.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (s.tool === "highlighter") ctx.globalAlpha = 0.35;
      ctx.beginPath();
      if (s.tool === "rect") {
        const [a, b] = [s.points[0], s.points[s.points.length - 1]];
        ctx.strokeRect(
          Math.min(a.x, b.x),
          Math.min(a.y, b.y),
          Math.abs(b.x - a.x),
          Math.abs(b.y - a.y)
        );
      } else if (s.tool === "circle") {
        const [a, b] = [s.points[0], s.points[s.points.length - 1]];
        const cx = (a.x + b.x) / 2;
        const cy = (a.y + b.y) / 2;
        ctx.ellipse(
          cx,
          cy,
          Math.max(4, Math.abs(b.x - a.x) / 2),
          Math.max(4, Math.abs(b.y - a.y) / 2),
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      } else {
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const n of nodesRef.current) {
      ctx.save();
      ctx.fillStyle =
        n.kind === "frame"
          ? "rgba(89,44,229,0.06)"
          : n.kind === "text"
          ? "transparent"
          : n.color;
      ctx.strokeStyle = n.kind === "frame" ? "#592CE5" : "rgba(21,18,31,0.16)";
      ctx.lineWidth = n.kind === "frame" ? 2 : 1;
      if (n.kind !== "text") {
        ctx.beginPath();
        ctx.roundRect(n.x, n.y, n.width, n.height, 14);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = "#15121F";
      if (n.title) {
        ctx.font = "bold 14px Inter, sans-serif";
        ctx.fillText(n.title, n.x + 14, n.y + 24, n.width - 28);
      }
      if (n.text) {
        ctx.font = "13px Inter, sans-serif";
        const lines = n.text.split("\n").slice(0, 8);
        lines.forEach((line, idx) => {
          ctx.fillText(line, n.x + 14, n.y + (n.title ? 48 : 26) + idx * 18, n.width - 28);
        });
      }
      ctx.restore();
    }

    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `${projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-canvas.png`;
    a.click();
  }

  const projectImageCandidates = useMemo(() => {
    const items: Array<{ id: string; name: string; url: string }> = [];
    for (const f of [...brandAssets, ...referenceFiles]) {
      if (isImageMediaUrl(f.url, f.type)) items.push({ id: f.id, name: f.name, url: f.url });
    }
    for (const a of productionAssets) {
      const url = a.fileUrl || a.externalUrl;
      if (url && isImageMediaUrl(url, a.mimeType)) {
        items.push({ id: a.id, name: a.title, url });
      }
    }
    return items;
  }, [brandAssets, productionAssets, referenceFiles]);

  const imageAttachmentCount = useMemo(() => {
    const urls = new Set<string>();
    for (const n of nodes) {
      if (n.kind === "image" && n.imageUrl) urls.add(n.imageUrl);
    }
    for (const item of projectImageCandidates) {
      if (item.url) urls.add(item.url);
    }
    return urls.size;
  }, [nodes, projectImageCandidates]);

  const measureAgentAnchor = useCallback(() => {
    if (typeof window === "undefined") return;
    const rect = agentBtnRef.current?.getBoundingClientRect();
    if (!rect) return;
    setAgentAnchor({
      left: Math.max(16, Math.min(window.innerWidth - 380, Math.round(rect.left))),
      top: Math.max(16, Math.min(window.innerHeight - 430, Math.round(rect.bottom + 8))),
    });
  }, []);

  useEffect(() => {
    if (!agentOpen || agentMinimized) return;
    measureAgentAnchor();
    window.addEventListener("resize", measureAgentAnchor);
    window.addEventListener("scroll", measureAgentAnchor, true);
    return () => {
      window.removeEventListener("resize", measureAgentAnchor);
      window.removeEventListener("scroll", measureAgentAnchor, true);
    };
  }, [agentMinimized, agentOpen, fullscreen, measureAgentAnchor]);

  const handlePromptAgentClick = useCallback(() => {
    setAgentHovered(false);
    setControlsOpen(false);
    measureAgentAnchor();
    if (!agentOpen) {
      window.dispatchEvent(new CustomEvent("datastudio:agent-opened"));
      setSavedDrawerOpen(false);
      setAgentOpen(true);
      setAgentMinimized(false);
    } else if (agentMinimized) {
      window.dispatchEvent(new CustomEvent("datastudio:agent-opened"));
      setSavedDrawerOpen(false);
      setAgentMinimized(false);
    } else {
      setAgentOpen(false);
    }
  }, [agentMinimized, agentOpen, measureAgentAnchor]);

  const handleAgentAddToCanvas = useCallback(
    (payload: { title: string; text: string; referencedNodeIds?: string[] }) => {
      if (!canEdit) {
        toast({
          title: "View-only access",
          description: "Claim or publish access is needed to add AI cards to this canvas.",
          variant: "warning",
        });
        return;
      }
      setCollapsed(false);

      const w = 290;
      const h = 230;
      const gap = 24;
      const existing = nodesRef.current;

      const overlaps = (x: number, y: number) =>
        existing.some(
          (n) =>
            x < n.x + n.width + gap &&
            x + w + gap > n.x &&
            y < n.y + n.height + gap &&
            y + h + gap > n.y
        );

      const rect = boardRef.current?.getBoundingClientRect();
      const viewCx = rect
        ? (-viewportRef.current.x + rect.width * 0.22) / viewportRef.current.zoom
        : 120;
      const viewCy = rect
        ? (-viewportRef.current.y + rect.height * 0.18) / viewportRef.current.zoom
        : 100;

      let targetX = Math.round(viewCx);
      let targetY = Math.round(viewCy);

      if (overlaps(targetX, targetY)) {
        let found = false;
        const startX = Math.round(viewCx);
        const startY = Math.round(viewCy);
        for (let row = 0; row < 24 && !found; row += 1) {
          const gy = startY + row * (h + gap);
          for (let col = 0; col < 12 && !found; col += 1) {
            const gx = startX + col * (w + gap);
            if (!overlaps(gx, gy)) {
              targetX = gx;
              targetY = gy;
              found = true;
            }
          }
        }
        if (!found) {
          const maxBottom =
            existing.length > 0 ? Math.max(...existing.map((n) => n.y + n.height)) : startY;
          targetX = startX;
          targetY = maxBottom + gap;
        }
      }

      const newId = generateClientId();
      const nowIso = new Date().toISOString();
      const validSourceIds = (payload.referencedNodeIds ?? []).filter((sid) =>
        existing.some((n) => n.id === sid)
      );

      const aiNode: CanvasBoardNode = {
        id: newId,
        kind: "idea",
        x: targetX,
        y: targetY,
        width: w,
        height: h,
        title: payload.title.slice(0, 100) || "AI Concept",
        text: payload.text,
        color: "#FFFFFF",
        tag: "AI Concept",
        isAiGenerated: true,
        sourceNodeIds: validSourceIds.length > 0 ? validSourceIds : undefined,
        createdByName: currentUserName,
        updatedAt: nowIso,
      };

      const newStrokes: CanvasStroke[] = [];
      for (const sid of validSourceIds.slice(0, 2)) {
        const src = existing.find((n) => n.id === sid);
        if (!src) continue;
        newStrokes.push({
          id: generateClientId(),
          tool: "arrow",
          points: [
            { x: Math.round(src.x + src.width / 2), y: Math.round(src.y + src.height / 2) },
            { x: Math.round(aiNode.x + 12), y: Math.round(aiNode.y + aiNode.height / 2) },
          ],
          color: "#592CE5",
          width: 2,
          createdByName: currentUserName,
          createdAt: nowIso,
        });
      }

      const nextNodes = [...existing, aiNode];
      const nextStrokes =
        newStrokes.length > 0 ? [...strokesRef.current, ...newStrokes] : strokesRef.current;
      setSelectedNodeIds([newId]);
      setTool("select");
      applyUpdate(nextNodes, nextStrokes, true);
      toast({
        title: "Added to Canvas",
        description: "AI concept card added without overwriting existing notes.",
        variant: "success",
      });
    },
    [applyUpdate, canEdit, currentUserName, toast]
  );

  const availablePromptAttachments = useMemo<PromptAttachmentRef[]>(() => {
    const list: PromptAttachmentRef[] = [];
    for (const f of [...brandAssets, ...referenceFiles]) {
      list.push({ id: f.id, name: f.name, url: f.url });
    }
    for (const a of productionAssets) {
      const url = a.fileUrl || a.externalUrl || undefined;
      list.push({ id: a.id, name: a.title, url, excerpt: a.toolName ? `Tool: ${a.toolName}` : undefined });
    }
    return list;
  }, [brandAssets, productionAssets, referenceFiles]);

  const fitToView = useCallback(
    (targetNodes: CanvasBoardNode[] = nodesRef.current) => {
      const rect = boardRef.current?.getBoundingClientRect();
      if (!rect || targetNodes.length === 0) return;
      const nextVp = computeFitViewport(targetNodes, rect.width, rect.height);
      viewportRef.current = nextVp;
      setViewport(nextVp);
    },
    []
  );

  const handleAutoLayout = useCallback(
    (direction: "horizontal" | "vertical") => {
      if (!canEdit || nodesRef.current.length === 0) return;
      setLayoutDirection(direction);
      const laidOut = autoLayoutWorkflowBoard(
        nodesRef.current,
        edgesRef.current,
        direction
      );
      applyUpdate(laidOut, strokesRef.current, true, edgesRef.current);
      requestAnimationFrame(() => fitToView(laidOut));
      toast({
        title: `Auto-arranged (${direction})`,
        description: "Organized nodes cleanly by workflow dependencies.",
        variant: "success",
      });
    },
    [applyUpdate, canEdit, fitToView, toast]
  );

  const handleSaveVersion = useCallback(
    (customLabel?: string) => {
      if (!canEdit) return;
      const ts = new Date().toISOString();
      const label = customLabel?.trim() || activeVersionRef.current || `v${versionsRef.current.length + 1}`;
      const snap: CanvasVersionSnapshot = {
        id: generateClientId(),
        label,
        createdAt: ts,
        createdByName: currentUserName,
        summary: `${nodesRef.current.length} nodes · ${edgesRef.current.length} links`,
        nodes: structuredClone(nodesRef.current),
        edges: structuredClone(edgesRef.current),
        strokes: structuredClone(strokesRef.current),
      };
      const nextVersions = [...versionsRef.current, snap].slice(-20);
      const nextNumMatch = label.match(/(\d+)/);
      const nextLabel = nextNumMatch ? `v${Number(nextNumMatch[1]) + 1}` : `v${nextVersions.length + 1}`;
      versionsRef.current = nextVersions;
      activeVersionRef.current = nextLabel;
      setVersions(nextVersions);
      setActiveVersionLabel(nextLabel);
      void persistBoardNow(
        nodesRef.current,
        strokesRef.current,
        viewportRef.current,
        edgesRef.current,
        nextVersions,
        operationLogsRef.current,
        agentMessagesRef.current,
        nextLabel
      );
      toast({ title: `Saved ${label}`, variant: "success" });
    },
    [canEdit, currentUserName, persistBoardNow, toast]
  );

  const handleRestoreVersion = useCallback(
    (ver: CanvasVersionSnapshot) => {
      if (!canEdit) return;
      const restoredNodes = structuredClone(ver.nodes);
      const restoredEdges = structuredClone(ver.edges ?? []);
      const restoredStrokes = structuredClone(ver.strokes ?? []);
      applyUpdate(restoredNodes, restoredStrokes, true, restoredEdges);
      setVersionsOpen(false);
      requestAnimationFrame(() => fitToView(restoredNodes));
      toast({
        title: `Restored ${ver.label}`,
        description: "Previous snapshot restored cleanly (Undo available).",
        variant: "success",
      });
    },
    [applyUpdate, canEdit, fitToView, toast]
  );

  const handleDuplicateNode = useCallback(
    (nodeId: string) => {
      if (!canEdit) return;
      const src = nodesRef.current.find((n) => n.id === nodeId);
      if (!src) return;
      const ts = new Date().toISOString();
      const copy: CanvasBoardNode = {
        ...structuredClone(src),
        id: generateClientId(),
        x: src.x + 36,
        y: src.y + 36,
        title: src.title ? `${src.title} (Copy)` : undefined,
        createdByName: currentUserName,
        createdAt: ts,
        updatedAt: ts,
        history: [{ at: ts, by: currentUserName, summary: "Duplicated card" }],
      };
      const nextNodes = [...nodesRef.current, copy];
      setSelectedNodeIds([copy.id]);
      applyUpdate(nextNodes, strokesRef.current, true, edgesRef.current);
    },
    [applyUpdate, canEdit, currentUserName]
  );

  const handleConnectPair = useCallback(
    (sourceId: string, targetId: string) => {
      if (!canEdit || sourceId === targetId) return;
      const exists = edgesRef.current.some(
        (e) => e.source === sourceId && e.target === targetId
      );
      if (exists) return;
      const newEdge: CanvasEdge = {
        id: generateClientId(),
        source: sourceId,
        target: targetId,
        animated: true,
      };
      const nextEdges = [...edgesRef.current, newEdge];
      applyUpdate(nodesRef.current, strokesRef.current, true, nextEdges);
      toast({ title: "Nodes connected", variant: "success" });
    },
    [applyUpdate, canEdit, toast]
  );

  const handleNodeAiAction = useCallback(
    async (nodeId: string, mode: "expand" | "regenerate") => {
      if (!canEdit || nodeAiBusyId) return;
      setNodeAiBusyId(nodeId);
      try {
        const res = await fetch(`/api/projects/${projectId}/canvas/node-ai`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nodeId,
            mode,
            canvasSnapshot: {
              nodes: nodesRef.current,
              edges: edgesRef.current,
            },
          }),
        });
        const data = (await res.json()) as {
          title?: string;
          text?: string;
          error?: string;
        };
        if (!res.ok) {
          toast({
            title: "AI update failed",
            description: data.error || "Unable to update node",
            variant: "error",
          });
          return;
        }
        const ts = new Date().toISOString();
        const nextNodes = nodesRef.current.map((n) => {
          if (n.id !== nodeId) return n;
          return {
            ...n,
            title: data.title || n.title,
            text: data.text || n.text,
            isAiGenerated: true,
            updatedAt: ts,
            history: [
              ...(n.history ?? []).slice(-12),
              {
                at: ts,
                by: `AI Agent (${currentUserName})`,
                summary: mode === "expand" ? "Expanded with AI" : "Regenerated with AI",
              },
            ],
          };
        });
        applyUpdate(nextNodes, strokesRef.current, true, edgesRef.current);
        toast({
          title: mode === "expand" ? "Node expanded with AI" : "Node regenerated with AI",
          variant: "success",
        });
      } finally {
        setNodeAiBusyId(null);
      }
    },
    [applyUpdate, canEdit, currentUserName, nodeAiBusyId, projectId, toast]
  );

  const handlePersistMessages = useCallback(
    (nextConv: AgentChatMessage[]) => {
      agentMessagesRef.current = nextConv;
      if (canEdit && initializedRef.current) {
        scheduleAutoSave();
      }
    },
    [canEdit, scheduleAutoSave]
  );

  const handleApplyCanvasPlan = useCallback(
    (messageId: string, plan: AiProposedCanvasPlan, allowDestructive: boolean) => {
      if (!canEdit) return;
      setCollapsed(false);
      const applied = applyCanvasPlanToBoard({
        plan,
        currentNodes: nodesRef.current,
        currentEdges: edgesRef.current,
        currentStrokes: strokesRef.current,
        currentVersions: versionsRef.current,
        currentLogs: operationLogsRef.current,
        activeVersionLabel: activeVersionRef.current,
        actorName: currentUserName,
        allowDestructive,
      });

      const appliedAt = new Date().toISOString();
      const nextMsgs = agentMessagesRef.current.map((m) =>
        m.id === messageId && m.proposedPlan
          ? { ...m, proposedPlan: { ...m.proposedPlan, appliedAt } }
          : m
      );

      nodesRef.current = applied.nodes;
      edgesRef.current = applied.edges;
      strokesRef.current = applied.strokes;
      versionsRef.current = applied.versions;
      operationLogsRef.current = applied.operationLogs;
      activeVersionRef.current = applied.activeVersionLabel;
      agentMessagesRef.current = nextMsgs;

      setNodes(applied.nodes);
      setEdges(applied.edges);
      setStrokes(applied.strokes);
      setVersions(applied.versions);
      setOperationLogs(applied.operationLogs);
      setActiveVersionLabel(applied.activeVersionLabel);
      setAgentMessages(nextMsgs);

      if (applied.createdNodeIds.length > 0) {
        setSelectedNodeIds(applied.createdNodeIds);
        if (freshClearTimerRef.current) {
          clearTimeout(freshClearTimerRef.current);
        }
        setNewlyGeneratedIds(new Set(applied.createdNodeIds));
        freshClearTimerRef.current = setTimeout(() => {
          setNewlyGeneratedIds(new Set());
        }, 2800);
      }

      pushHistory(applied.nodes, applied.strokes, applied.edges);
      void persistBoardNow(
        applied.nodes,
        applied.strokes,
        viewportRef.current,
        applied.edges,
        applied.versions,
        applied.operationLogs,
        nextMsgs,
        applied.activeVersionLabel
      );

      const focusNodes = applied.nodes.filter(
        (n) => applied.createdNodeIds.includes(n.id) || applied.updatedNodeIds.includes(n.id)
      );
      requestAnimationFrame(() =>
        fitToView(focusNodes.length > 0 ? focusNodes : applied.nodes)
      );
      toast({
        title: "Workflow Applied to Canvas",
        description: `Added ${applied.createdNodeIds.length} nodes & updated ${applied.updatedNodeIds.length}.`,
        variant: "success",
      });
    },
    [canEdit, currentUserName, fitToView, persistBoardNow, pushHistory, toast]
  );

  const handleApplyVoicePlan = useCallback(
    (
      plan: AiProposedCanvasPlan,
      meta: { transcript: string; summaryText: string; allowDestructive: boolean }
    ) => {
      if (!canEdit) return { createdCount: 0, updatedCount: 0, createdIds: [] };
      setCollapsed(false);
      const applied = applyCanvasPlanToBoard({
        plan,
        currentNodes: nodesRef.current,
        currentEdges: edgesRef.current,
        currentStrokes: strokesRef.current,
        currentVersions: versionsRef.current,
        currentLogs: operationLogsRef.current,
        activeVersionLabel: activeVersionRef.current,
        actorName: currentUserName,
        allowDestructive: meta.allowDestructive,
      });

      const appliedAt = new Date().toISOString();
      const userEntry: AgentChatMessage = {
        id: generateClientId(),
        role: "user",
        text: meta.transcript,
        action: "plan_workflow",
        targetTool: agentTargetTool,
        createdAt: appliedAt,
      };
      const assistantEntry: AgentChatMessage = {
        id: generateClientId(),
        role: "model",
        text: meta.summaryText || plan.summary,
        action: "plan_workflow",
        targetTool: agentTargetTool,
        proposedPlan: { ...plan, appliedAt },
        createdAt: appliedAt,
      };
      const nextMsgs = [...agentMessagesRef.current, userEntry, assistantEntry].slice(-40);

      nodesRef.current = applied.nodes;
      edgesRef.current = applied.edges;
      strokesRef.current = applied.strokes;
      versionsRef.current = applied.versions;
      operationLogsRef.current = applied.operationLogs;
      activeVersionRef.current = applied.activeVersionLabel;
      agentMessagesRef.current = nextMsgs;

      setNodes(applied.nodes);
      setEdges(applied.edges);
      setStrokes(applied.strokes);
      setVersions(applied.versions);
      setOperationLogs(applied.operationLogs);
      setActiveVersionLabel(applied.activeVersionLabel);
      setAgentMessages(nextMsgs);

      if (applied.createdNodeIds.length > 0) {
        setSelectedNodeIds(applied.createdNodeIds);
        if (freshClearTimerRef.current) {
          clearTimeout(freshClearTimerRef.current);
        }
        setNewlyGeneratedIds(new Set(applied.createdNodeIds));
        freshClearTimerRef.current = setTimeout(() => {
          setNewlyGeneratedIds(new Set());
        }, 2800);
      }

      pushHistory(applied.nodes, applied.strokes, applied.edges);
      void persistBoardNow(
        applied.nodes,
        applied.strokes,
        viewportRef.current,
        applied.edges,
        applied.versions,
        applied.operationLogs,
        nextMsgs,
        applied.activeVersionLabel
      );

      const voiceFocusNodes = applied.nodes.filter(
        (n) => applied.createdNodeIds.includes(n.id) || applied.updatedNodeIds.includes(n.id)
      );
      requestAnimationFrame(() =>
        fitToView(voiceFocusNodes.length > 0 ? voiceFocusNodes : applied.nodes)
      );
      toast({
        title: "Voice Workflow Auto-Generated",
        description: `Created ${applied.createdNodeIds.length} nodes & updated ${applied.updatedNodeIds.length}.`,
        variant: "success",
      });

      return {
        createdCount: applied.createdNodeIds.length,
        updatedCount: applied.updatedNodeIds.length,
        createdIds: applied.createdNodeIds,
      };
    },
    [agentTargetTool, canEdit, currentUserName, fitToView, persistBoardNow, pushHistory, toast]
  );

  const handleRejectCanvasPlan = useCallback(
    (messageId: string) => {
      const rejectedAt = new Date().toISOString();
      const nextMsgs = agentMessagesRef.current.map((m) =>
        m.id === messageId && m.proposedPlan
          ? { ...m, proposedPlan: { ...m.proposedPlan, rejectedAt } }
          : m
      );
      agentMessagesRef.current = nextMsgs;
      setAgentMessages(nextMsgs);
      scheduleAutoSave();
      toast({ title: "Draft plan discarded", variant: "default" });
    },
    [scheduleAutoSave, toast]
  );

  const upsertSavedConcept = useCallback(
    (item: SavedConceptItem) => {
      if (!canEdit) return;
      const existingIdx = savedConceptsRef.current.findIndex(
        (c) =>
          c.id === item.id ||
          (Boolean(item.sourceNodeId) && c.sourceNodeId === item.sourceNodeId)
      );
      const nextSaved =
        existingIdx >= 0
          ? savedConceptsRef.current.map((c, idx) => (idx === existingIdx ? item : c))
          : [...savedConceptsRef.current, item];
      savedConceptsRef.current = nextSaved;
      setSavedConcepts(nextSaved);
      void persistBoardNow(
        nodesRef.current,
        strokesRef.current,
        viewportRef.current,
        edgesRef.current,
        versionsRef.current,
        operationLogsRef.current,
        agentMessagesRef.current,
        activeVersionRef.current,
        nextSaved
      );
      toast({
        title: "Concept Saved",
        description: `"${item.title}" is now bookmarked in Saved Concepts on the left.`,
        variant: "success",
      });
    },
    [canEdit, persistBoardNow, toast]
  );

  const handleSaveNodeOrFrameConcept = useCallback(
    (nodeId: string) => {
      const target = nodesRef.current.find((n) => n.id === nodeId);
      if (!target) return;
      const ts = new Date().toISOString();

      if (target.kind === "frame") {
        const children = nodesRef.current.filter((c) => {
          if (c.kind === "frame" || c.id === target.id) return false;
          const cx = c.x + c.width / 2;
          const cy = c.y + c.height / 2;
          return (
            cx >= target.x &&
            cx <= target.x + target.width &&
            cy >= target.y &&
            cy <= target.y + target.height
          );
        });
        const capturedNodes = [target, ...children].map((n) => structuredClone(n));
        const childIdSet = new Set(capturedNodes.map((n) => n.id));
        const capturedEdges = edgesRef.current
          .filter((e) => childIdSet.has(e.source) && childIdSet.has(e.target))
          .map((e) => structuredClone(e));

        upsertSavedConcept({
          id: generateClientId(),
          title: (target.title || "Workflow Section").slice(0, 140),
          summary:
            children
              .slice(0, 3)
              .map((c) => c.title || c.text.slice(0, 48))
              .filter(Boolean)
              .join(" · ") || `${children.length} concept cards`,
          category: "Workflow Section",
          sourceNodeId: target.id,
          nodes: capturedNodes,
          edges: capturedEdges,
          savedAt: ts,
          savedByName: currentUserName,
        });
        return;
      }

      const roleLabel = target.nodeRole
        ? WORKFLOW_NODE_ROLE_META[target.nodeRole].label
        : target.tag || "Concept";
      const connectedEdges = edgesRef.current
        .filter((e) => e.source === target.id || e.target === target.id)
        .map((e) => structuredClone(e));

      upsertSavedConcept({
        id: generateClientId(),
        title: (target.title || roleLabel).slice(0, 140),
        summary: target.text.slice(0, 260) || roleLabel,
        category: roleLabel,
        sourceNodeId: target.id,
        nodes: [structuredClone(target)],
        edges: connectedEdges,
        savedAt: ts,
        savedByName: currentUserName,
      });
    },
    [currentUserName, upsertSavedConcept]
  );

  const handleSaveVoiceConcept = useCallback(
    (payload: { summary: string; transcript: string; nodeIds: string[] }) => {
      const ts = new Date().toISOString();
      const idSet = new Set(payload.nodeIds);
      const matched = nodesRef.current.filter((n) => idSet.has(n.id));
      const frame = matched.find((n) => n.kind === "frame");
      const content = matched.filter((n) => n.kind !== "frame");
      const capturedEdges = edgesRef.current
        .filter((e) => idSet.has(e.source) && idSet.has(e.target))
        .map((e) => structuredClone(e));

      upsertSavedConcept({
        id: generateClientId(),
        title: (frame?.title || payload.transcript || payload.summary || "Voice Concept").slice(
          0,
          140
        ),
        summary: payload.summary || payload.transcript,
        category: "Voice Concept",
        sourceNodeId: frame?.id || content[0]?.id,
        nodes: matched.map((n) => structuredClone(n)),
        edges: capturedEdges,
        savedAt: ts,
        savedByName: currentUserName,
      });
    },
    [currentUserName, upsertSavedConcept]
  );

  const handleDeleteSavedConcept = useCallback(
    (conceptId: string) => {
      if (!canEdit) return;
      const nextSaved = savedConceptsRef.current.filter((c) => c.id !== conceptId);
      savedConceptsRef.current = nextSaved;
      setSavedConcepts(nextSaved);
      void persistBoardNow(
        nodesRef.current,
        strokesRef.current,
        viewportRef.current,
        edgesRef.current,
        versionsRef.current,
        operationLogsRef.current,
        agentMessagesRef.current,
        activeVersionRef.current,
        nextSaved
      );
    },
    [canEdit, persistBoardNow]
  );

  const handleFocusOrPlaceConcept = useCallback(
    (concept: SavedConceptItem) => {
      setCollapsed(false);
      // 1. Check if concept nodes/section still live on board -> focus & select them
      const existingMatches = nodesRef.current.filter(
        (n) =>
          (concept.sourceNodeId && n.id === concept.sourceNodeId) ||
          concept.nodes.some((cn) => cn.id === n.id)
      );
      if (existingMatches.length > 0) {
        const selectIds = existingMatches
          .filter((n) => n.kind !== "frame")
          .map((n) => n.id);
        setSelectedNodeIds(selectIds.length > 0 ? selectIds : [existingMatches[0].id]);
        requestAnimationFrame(() => fitToView(existingMatches));
        return;
      }

      if (!canEdit) return;

      // 2. Re-place cleanly below existing canvas nodes inside its own organized batch
      const ts = new Date().toISOString();
      const idRemap = new Map<string, string>();
      const sourceNodes =
        concept.nodes.length > 0
          ? concept.nodes
          : [
              {
                id: generateClientId(),
                kind: "idea" as const,
                nodeRole: "idea" as const,
                x: 96,
                y: 120,
                width: 280,
                height: 200,
                title: concept.title,
                text: concept.summary,
                color: "#592CE5",
                isAiGenerated: true,
              },
            ];

      const clonedContent: CanvasBoardNode[] = [];
      for (const src of sourceNodes) {
        if (src.kind === "frame") continue;
        const freshId = generateClientId();
        idRemap.set(src.id, freshId);
        clonedContent.push({
          ...structuredClone(src),
          id: freshId,
          createdByName: currentUserName,
          updatedAt: ts,
        });
      }

      if (clonedContent.length === 0) return;

      const clonedEdges: CanvasEdge[] = [];
      for (const ed of concept.edges) {
        const s = idRemap.get(ed.source);
        const t = idRemap.get(ed.target);
        if (s && t && s !== t) {
          clonedEdges.push({
            ...structuredClone(ed),
            id: generateClientId(),
            source: s,
            target: t,
          });
        }
      }

      const mergedEdges = [...edgesRef.current, ...clonedEdges];
      const combined = [...nodesRef.current, ...clonedContent];
      const placedIds = new Set(clonedContent.map((c) => c.id));
      let laidOut = autoLayoutWorkflowBoard(
        combined,
        mergedEdges,
        layoutDirection,
        placedIds
      );

      if (clonedContent.length >= 2) {
        const placedChildren = laidOut.filter((n) => placedIds.has(n.id));
        const minX = Math.min(...placedChildren.map((c) => c.x));
        const minY = Math.min(...placedChildren.map((c) => c.y));
        const maxX = Math.max(...placedChildren.map((c) => c.x + c.width));
        const maxY = Math.max(...placedChildren.map((c) => c.y + c.height));
        const secFrame: CanvasBoardNode = {
          id: generateClientId(),
          kind: "frame",
          x: Math.max(28, minX - 32),
          y: Math.max(32, minY - 54),
          width: Math.min(4200, maxX - minX + 64),
          height: Math.min(3200, maxY - minY + 86),
          title: concept.title,
          text: "",
          color: "#592CE5",
          isAiGenerated: true,
          createdByName: currentUserName,
          createdAt: ts,
          updatedAt: ts,
        };
        laidOut = [secFrame, ...laidOut];
      }

      setSelectedNodeIds(Array.from(placedIds));
      applyUpdate(laidOut, strokesRef.current, true, mergedEdges);
      const focusTargets = laidOut.filter((n) => placedIds.has(n.id));
      requestAnimationFrame(() => fitToView(focusTargets));
      toast({
        title: "Concept Placed on Canvas",
        description: `Added "${concept.title}" to the board.`,
        variant: "success",
      });
    },
    [applyUpdate, canEdit, currentUserName, fitToView, layoutDirection, toast]
  );

  const handleInviteCollaborator = useCallback(
    async (emailRaw: string, permission: CanvasCollaboratorPermission) => {
      const normalized = emailRaw.trim().toLowerCase();
      if (!normalized || inviteBusy) return;
      setInviteBusy(true);
      try {
        const res = await fetch(`/api/projects/${projectId}/canvas/invites`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: normalized, permission }),
        });
        const data = (await res.json()) as {
          collaborator?: CanvasCollaborator;
          collaborators?: CanvasCollaborator[];
          invitePath?: string;
          error?: string;
        };
        if (!res.ok || !data.collaborators) {
          toast({
            title: "Invite failed",
            description: data.error || "Please enter a valid email address.",
            variant: "warning",
          });
          return;
        }
        setCollaborators(data.collaborators);
        setInviteEmail("");
        if (data.invitePath && typeof window !== "undefined") {
          const fullUrl = `${window.location.origin}${data.invitePath}`;
          void copyToClipboard(fullUrl);
        }
        toast({
          title: "Collaborator Invited",
          description: `${normalized} invited (${permission === "editor" ? "Can View & Edit" : "View Only"}). Invite link copied!`,
          variant: "success",
        });
      } finally {
        setInviteBusy(false);
      }
    },
    [inviteBusy, projectId, toast]
  );

  const handleUpdateCollaboratorPermission = useCallback(
    async (email: string, permission: CanvasCollaboratorPermission) => {
      const res = await fetch(`/api/projects/${projectId}/canvas/invites`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, permission }),
      });
      const data = (await res.json()) as { collaborators?: CanvasCollaborator[] };
      if (res.ok && data.collaborators) {
        setCollaborators(data.collaborators);
      }
    },
    [projectId]
  );

  const handleRemoveCollaborator = useCallback(
    async (collaboratorId: string) => {
      const res = await fetch(`/api/projects/${projectId}/canvas/invites`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collaboratorId }),
      });
      const data = (await res.json()) as { collaborators?: CanvasCollaborator[] };
      if (res.ok && data.collaborators) {
        setCollaborators(data.collaborators);
        toast({ title: "Collaborator removed", variant: "default" });
      }
    },
    [projectId, toast]
  );

  const allStrokes = draftStroke ? [...strokes, draftStroke] : strokes;

  const toolButtons: Array<{ id: BoardTool; label: string; icon: React.ReactNode }> = [
    { id: "select", label: "Select", icon: <MousePointer2 className="h-3.5 w-3.5" /> },
    { id: "pan", label: "Pan", icon: <Hand className="h-3.5 w-3.5" /> },
    { id: "sticky", label: "Sticky", icon: <StickyNote className="h-3.5 w-3.5" /> },
    { id: "idea", label: "Thought", icon: <FileText className="h-3.5 w-3.5" /> },
    { id: "frame", label: "Zone", icon: <Frame className="h-3.5 w-3.5" /> },
    { id: "text", label: "Text", icon: <Type className="h-3.5 w-3.5" /> },
    { id: "pen", label: "Pen", icon: <Pencil className="h-3.5 w-3.5" /> },
    { id: "highlighter", label: "Highlight", icon: <Highlighter className="h-3.5 w-3.5" /> },
    { id: "arrow", label: "Arrow", icon: <ArrowUpRight className="h-3.5 w-3.5" /> },
    { id: "rect", label: "Rect", icon: <Square className="h-3.5 w-3.5" /> },
    { id: "circle", label: "Circle", icon: <Circle className="h-3.5 w-3.5" /> },
    { id: "eraser", label: "Eraser", icon: <Eraser className="h-3.5 w-3.5" /> },
  ];

  const isInkTool =
    tool === "pen" ||
    tool === "highlighter" ||
    tool === "arrow" ||
    tool === "rect" ||
    tool === "circle";

  const boardShell = (
    <>
      <motion.section
        data-canvas-surface="true"
        initial={fullscreen ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          "relative border border-[#592CE5]/20 bg-surface/94 shadow-[0_20px_54px_-18px_rgba(62,52,111,0.18)] ring-1 ring-inset ring-white/70 backdrop-blur-2xl transition-all dark:border-[#EADFFF]/15 dark:bg-[#151122]/96 dark:ring-white/10 dark:shadow-black/65",
          fullscreen ? "fixed inset-0 z-[100] flex flex-col rounded-none p-3 sm:p-4" : "z-20 mb-5 rounded-[24px]"
        )}
      >
      {/* Top Studio Specular Hairline */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-10 top-0 z-20 h-px bg-gradient-to-r from-transparent via-[#592CE5]/45 to-transparent dark:via-[#EADFFF]/35"
      />

      {/* Circular Prompt Agent Button Anchored at Top-Left Side of Canvas (Embedded Mode) */}
      {!fullscreen && !guestInviteToken && (
        <div
          className="absolute -left-3.5 -top-3.5 z-40 sm:-left-4 sm:-top-4"
          onMouseEnter={() => setAgentHovered(true)}
          onMouseLeave={() => setAgentHovered(false)}
        >
          <motion.button
            ref={agentBtnRef}
            type="button"
            whileHover={{ scale: 1.08, y: -1 }}
            whileTap={{ scale: 0.94 }}
            onClick={handlePromptAgentClick}
            aria-expanded={agentOpen && !agentMinimized}
            aria-label={agentOpen && !agentMinimized ? "Close Prompt Agent" : "Open Prompt Agent"}
            className={cn(
              "group relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-white/70 bg-gradient-to-br from-[#7247FA] via-[#592CE5] to-[#3B1DA3] text-white shadow-[0_12px_28px_-6px_rgba(89,44,229,0.58)] ring-2 ring-[#592CE5]/20 transition-all hover:shadow-[0_16px_36px_-6px_rgba(89,44,229,0.75)] dark:border-white/25 dark:ring-white/10",
              agentOpen && !agentMinimized && "ring-[#D5FA73]/70"
            )}
          >
            {agentOpen && !agentMinimized ? (
              <X className="h-4.5 w-4.5 text-[#EADFFF]" />
            ) : (
              <Sparkles className="h-4.5 w-4.5 text-[#D5FA73] transition-transform duration-200 group-hover:rotate-12" />
            )}
            {!(agentOpen && !agentMinimized) && agentMessages.length > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full border-2 border-white bg-[#D5FA73] px-1 text-[9px] font-extrabold tabular-nums text-[#15121F] shadow-xs dark:border-[#151122]">
                {agentMessages.length}
              </span>
            )}
          </motion.button>

          <AnimatePresence>
            {agentHovered && !(agentOpen && !agentMinimized) && (
              <motion.div
                initial={{ opacity: 0, x: -6, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -6, scale: 0.96 }}
                transition={{ duration: 0.14 }}
                className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 w-52 -translate-y-1/2 rounded-2xl border border-border/90 bg-white/98 px-3 py-2 text-[11px] text-muted-foreground shadow-xl backdrop-blur-xl dark:border-[#EADFFF]/18 dark:bg-[#171324]/98"
              >
                <p className="font-heading font-bold text-foreground">Prompt Agent</p>
                <p className="mt-0.5 leading-snug">
                  {agentMinimized && agentMessages.length > 0
                    ? `Resume conversation (${agentMessages.length} msgs)`
                    : "Generate creative ideas & prompts from canvas."}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Minimal Header Bar (Single Button in Embedded Mode; Full Studio Toolbar Visible in Fullscreen) */}
      <div
        className={cn(
          "relative z-30 flex flex-wrap items-center justify-between gap-2.5 border-b border-border/70 bg-gradient-to-r from-surface/95 via-surface/85 to-[#EADFFF]/20 px-4 py-2.5 sm:px-5 dark:from-[#151122] dark:via-[#19142B] dark:to-[#24182D]/60",
          fullscreen ? "rounded-2xl border" : "rounded-t-[24px] pl-9 sm:pl-10"
        )}
      >
        {/* Title Area — Hover-only live summary & last editor */}
        <div
          className="relative flex cursor-default items-center gap-2.5"
          onMouseEnter={() => setHoveredHeader(true)}
          onMouseLeave={() => setHoveredHeader(false)}
        >
          {fullscreen && !guestInviteToken && (
            <button
              ref={agentBtnRef}
              type="button"
              onClick={handlePromptAgentClick}
              title={agentOpen && !agentMinimized ? "Close Prompt Agent" : "Open Prompt Agent"}
              aria-label="Prompt Agent"
              className="relative mr-1 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/50 bg-gradient-to-br from-[#7247FA] via-[#592CE5] to-[#3B1DA3] text-white shadow-sm hover:brightness-110"
            >
              {agentOpen && !agentMinimized ? (
                <X className="h-4 w-4 text-[#EADFFF]" />
              ) : (
                <Sparkles className="h-4 w-4 text-[#D5FA73]" />
              )}
            </button>
          )}
          <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#592CE5]/25 bg-gradient-to-br from-[#592CE5]/15 to-[#3E346F]/10 text-[#592CE5] shadow-2xs dark:border-[#EADFFF]/20 dark:text-[#EADFFF]">
            <PenTool className="h-3.5 w-3.5" />
          </div>
          <div className="flex items-center gap-2">
            <h2 className="font-heading text-sm font-bold tracking-tight text-foreground sm:text-base">
              Studio Canvas Board
            </h2>
            {saveState === "saving" && (
              <Loader2 className="h-3 w-3 animate-spin text-[#592CE5]" />
            )}
          </div>

          <AnimatePresence>
            {hoveredHeader && (
              <motion.div
                initial={{ opacity: 0, y: 4, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.96 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-none absolute left-0 top-full z-50 mt-2 w-64 rounded-2xl border border-border/90 bg-surface/98 p-3 text-[11px] shadow-[0_18px_40px_-12px_rgba(21,18,31,0.28)] ring-1 ring-inset ring-white/60 backdrop-blur-2xl dark:border-[#EADFFF]/18 dark:bg-[#171324]/98 dark:ring-white/10"
              >
                <div className="flex items-center justify-between border-b border-border/60 pb-1.5">
                  <span className="font-heading font-bold text-foreground">
                    Board Details
                  </span>
                  <span className="rounded-full bg-[#592CE5]/12 px-2 py-0.5 text-[10px] font-semibold text-[#3E346F] dark:bg-[#D5FA73]/15 dark:text-[#D5FA73]">
                    {TOOL_LABEL_MAP[tool]}
                  </span>
                </div>
                <div className="mt-2 space-y-1 text-muted-foreground">
                  <p className="flex justify-between gap-2">
                    <span>Items</span>
                    <strong className="font-medium text-foreground">
                      {nodes.length} cards · {strokes.length} sketches
                    </strong>
                  </p>
                  <p className="flex justify-between gap-2">
                    <span>Access</span>
                    <strong className="font-medium text-foreground">
                      {canEdit ? "Team & AD Collaborative" : "View Only"}
                    </strong>
                  </p>
                  {lastUpdatedByName && (
                    <p className="flex justify-between gap-2">
                      <span>Last Edited By</span>
                      <strong className="font-medium text-foreground">
                        {lastUpdatedByName}
                      </strong>
                    </p>
                  )}
                  {lastSavedAt && (
                    <p className="flex justify-between gap-2">
                      <span>Synced</span>
                      <span className="text-foreground">{formatRelativeTime(lastSavedAt)}</span>
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* FULLSCREEN MODE: ALL TOOLS SHOWN DIRECTLY */}
        {fullscreen ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {toolButtons.map((t) => {
              const disabled = !canEdit && t.id !== "pan";
              const active = tool === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={disabled}
                  title={t.label}
                  onClick={() => setTool(t.id)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1 rounded-xl border px-2 text-[11px] font-medium transition-all",
                    active
                      ? "border-[#592CE5] bg-[#592CE5] text-white shadow-sm shadow-[#592CE5]/30"
                      : "border-border/70 bg-surface/80 text-foreground hover:border-[#592CE5]/45 hover:bg-[#592CE5]/8 dark:bg-[#1C162F]/80",
                    disabled && "cursor-not-allowed opacity-35"
                  )}
                >
                  {t.icon}
                  <span className="hidden xl:inline">{t.label}</span>
                </button>
              );
            })}

            {canEdit && (
              <>
                <div className="mx-0.5 h-5 w-px bg-border/80" />
                <button
                  type="button"
                  onClick={() => addPresetCenter("sticky")}
                  className="inline-flex h-8 items-center gap-1 rounded-xl bg-[#D5FA73]/75 px-2.5 text-[11px] font-semibold text-[#15121F] hover:bg-[#D5FA73]"
                >
                  <StickyNote className="h-3 w-3" />
                  + Sticky
                </button>
                <button
                  type="button"
                  onClick={() => addPresetCenter("idea")}
                  className="inline-flex h-8 items-center gap-1 rounded-xl bg-[#592CE5]/15 px-2.5 text-[11px] font-semibold text-[#3E346F] hover:bg-[#592CE5]/25 dark:bg-[#592CE5]/35 dark:text-[#EADFFF]"
                >
                  <Sparkles className="h-3 w-3" />
                  + Thought
                </button>
                <button
                  type="button"
                  onClick={() => addPresetCenter("frame")}
                  className="inline-flex h-8 items-center gap-1 rounded-xl border border-border/70 bg-surface/80 px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted dark:bg-[#1C162F]/80"
                >
                  <Frame className="h-3 w-3" />
                  + Zone
                </button>

                <div ref={fullscreenPinRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setImagePickerOpen((v) => !v)}
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold transition-all",
                      imagePickerOpen
                        ? "border-[#592CE5] bg-[#592CE5] text-white"
                        : "border-border/70 bg-surface/80 text-foreground hover:bg-muted dark:bg-[#1C162F]/80"
                    )}
                  >
                    <ImagePlus className="h-3 w-3" />
                    Pin Image
                  </button>

                  <AnimatePresence>
                    {imagePickerOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.96 }}
                        className="absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl border border-border bg-surface/98 p-3 shadow-2xl backdrop-blur-2xl dark:bg-[#171324]/98"
                      >
                        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#592CE5]/45 bg-[#592CE5]/8 px-3 py-2 text-[11px] font-semibold text-[#3E346F] hover:bg-[#592CE5]/14 dark:text-[#EADFFF]">
                          {uploadingImage ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          <span>{uploadingImage ? "Uploading..." : "Upload Image from Device"}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={uploadingImage}
                            onChange={(e) => {
                              void handlePinUploadedImage(e.target.files);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        {projectImageCandidates.length > 0 && (
                          <div className="mt-2 grid max-h-32 grid-cols-4 gap-1.5 overflow-y-auto">
                            {projectImageCandidates.map((img) => (
                              <button
                                key={img.id}
                                type="button"
                                onClick={() => {
                                  addNodeAt("image", 420, 260, {
                                    title: img.name,
                                    imageUrl: img.url,
                                    text: "",
                                  });
                                  setImagePickerOpen(false);
                                }}
                                className="aspect-square overflow-hidden rounded-xl border border-border hover:border-[#592CE5]"
                                title={img.name}
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={img.url}
                                  alt={img.name}
                                  className="h-full w-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className="mx-0.5 h-5 w-px bg-border/80" />
                <div className="flex items-center gap-1">
                  {(isInkTool ? INK_SWATCHES : CARD_SWATCHES).map((sw) => {
                    const selected = isInkTool ? inkColor === sw.value : cardColor === sw.value;
                    return (
                      <button
                        key={sw.value}
                        type="button"
                        title={sw.label}
                        onClick={() => {
                          if (isInkTool) {
                            setInkColor(sw.value);
                          } else {
                            setCardColor(sw.value);
                            if (selectedNodeId) {
                              updateNodeField(selectedNodeId, { color: sw.value }, true);
                            }
                          }
                        }}
                        className={cn(
                          "h-4 w-4 rounded-full border transition-transform",
                          selected
                            ? "scale-125 border-foreground ring-2 ring-[#592CE5]/40"
                            : "border-border hover:scale-110"
                        )}
                        style={{ backgroundColor: sw.value }}
                      />
                    );
                  })}
                  {isInkTool &&
                    [2, 4, 8].map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setStrokeWidth(w)}
                        className={cn(
                          "flex h-6 w-6 items-center justify-center rounded-lg border",
                          strokeWidth === w
                            ? "border-[#592CE5] bg-[#592CE5]/15 text-[#592CE5]"
                            : "border-border/70 text-muted-foreground hover:bg-muted"
                        )}
                        title={`Stroke ${w}px`}
                      >
                        <span
                          className="rounded-full bg-current"
                          style={{ width: w + 3, height: w + 3 }}
                        />
                      </button>
                    ))}
                </div>

                <div className="mx-0.5 h-5 w-px bg-border/80" />
                <button
                  type="button"
                  disabled={!historyMeta.canUndo}
                  onClick={handleUndo}
                  title="Undo (Ctrl+Z)"
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-35"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!historyMeta.canRedo}
                  onClick={handleRedo}
                  title="Redo (Ctrl+Y)"
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-35"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
                {(nodes.length > 0 || strokes.length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm("Clear everything on this project's Canvas Board?")) {
                        setSelectedNodeId(null);
                        applyUpdate([], [], true);
                      }
                    }}
                    title="Clear Board"
                    className="flex h-8 items-center gap-1 rounded-xl border border-border/70 px-2 text-[11px] font-medium text-rose-500 hover:bg-rose-500/10"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span className="hidden xl:inline">Clear</span>
                  </button>
                )}
              </>
            )}

            <div className="mx-0.5 h-5 w-px bg-border/80" />
            <button
              type="button"
              onClick={() => adjustZoom(-0.12)}
              title="Zoom Out"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => fitToView()}
              title="Fit Workflow to View"
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-border/70 px-2 font-mono text-[10.5px] font-semibold text-foreground hover:bg-muted"
            >
              <Scan className="h-3 w-3" />
              {Math.round(viewport.zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(0.12)}
              title="Zoom In"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            {canEdit && nodes.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  handleAutoLayout(layoutDirection === "horizontal" ? "vertical" : "horizontal")
                }
                title={`Auto Layout (${layoutDirection})`}
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-border/80 bg-muted/50 px-2.5 text-[11px] font-semibold text-foreground hover:border-[#592CE5]/50"
              >
                <LayoutGrid className="h-3 w-3" />
                Layout
              </button>
            )}
            <button
              type="button"
              onClick={() => setVersionsOpen(true)}
              title="Canvas Version History"
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-border/80 bg-muted/50 px-2.5 text-[11px] font-semibold text-foreground hover:border-[#592CE5]/50"
            >
              <History className="h-3 w-3" />
              {activeVersionLabel}
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => void persistBoardNow()}
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-border/80 bg-muted/50 px-2.5 text-[11px] font-semibold text-foreground hover:border-[#592CE5]/50"
              >
                <Save className="h-3 w-3" />
                Save
              </button>
            )}
            {!guestInviteToken && canEdit && (
              <button
                type="button"
                onClick={() => setInviteOpen(true)}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-[#592CE5]/35 bg-[#EADFFF]/50 px-2.5 text-[11px] font-semibold text-[#3E346F] hover:bg-[#592CE5] hover:text-white dark:bg-[#592CE5]/30 dark:text-[#EADFFF]"
              >
                <UserPlus className="h-3 w-3" />
                <span>Invite</span>
                {collaborators.length > 0 && (
                  <span className="rounded-full bg-[#D5FA73] px-1.5 text-[9.5px] font-extrabold text-[#15121F]">
                    {collaborators.length}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={exportPng}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-border/80 bg-muted/50 px-2.5 text-[11px] font-semibold text-foreground hover:border-[#592CE5]/50"
            >
              <Download className="h-3 w-3" />
              Export
            </button>
            <button
              type="button"
              onClick={() => {
                setImagePickerOpen(false);
                setFullscreen(false);
              }}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-[#592CE5] px-3 text-[11px] font-semibold text-white shadow-sm hover:bg-[#4921C4]"
            >
              <Minimize2 className="h-3 w-3" />
              Exit Fullscreen
            </button>
          </div>
        ) : (
          /* EMBEDDED MODE: INVITE & TOOLS & DETAILS */
          <div className="flex items-center gap-2">
          {!guestInviteToken && canEdit && (
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              title="Invite collaborators by email to look and edit canvas"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#592CE5]/30 bg-surface/90 px-3 py-1.5 text-xs font-semibold text-foreground shadow-2xs transition-all hover:border-[#592CE5]/60 hover:bg-[#EADFFF]/55 dark:border-[#EADFFF]/20 dark:bg-[#1C162F]/90"
            >
              <UserPlus className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
              <span>Invite</span>
              {collaborators.length > 0 && (
                <span className="rounded-full bg-[#592CE5] px-1.5 py-0.2 text-[10px] font-bold text-white dark:bg-[#D5FA73] dark:text-[#15121F]">
                  {collaborators.length}
                </span>
              )}
            </button>
          )}
          <div ref={controlsRef} className="relative">
          <button
            type="button"
            onClick={() => setControlsOpen((v) => !v)}
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-2xs transition-all cursor-pointer",
              controlsOpen
                ? "border-[#592CE5] bg-[#592CE5] text-white shadow-md shadow-[#592CE5]/30"
                : "border-[#592CE5]/30 bg-surface/90 text-foreground hover:border-[#592CE5]/60 hover:bg-[#592CE5]/8 dark:border-[#EADFFF]/20 dark:bg-[#1C162F]/90"
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Tools &amp; Details</span>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.2 text-[10px] font-medium",
                controlsOpen
                  ? "bg-white/20 text-white"
                  : "bg-[#592CE5]/12 text-[#3E346F] dark:bg-[#592CE5]/35 dark:text-[#EADFFF]"
              )}
            >
              {TOOL_LABEL_MAP[tool]}
            </span>
          </button>

          {/* Organized Studio Control Panel */}
          <AnimatePresence>
            {controlsOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="absolute right-0 top-full z-50 mt-2.5 w-[330px] sm:w-[390px] rounded-3xl border border-border/90 bg-surface/98 p-4 text-xs shadow-[0_24px_60px_-14px_rgba(21,18,31,0.34)] ring-1 ring-inset ring-white/60 backdrop-blur-2xl dark:border-[#EADFFF]/18 dark:bg-[#171324]/98 dark:ring-white/10"
              >
                {/* Section 1: Tools */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Studio Tools
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {nodes.length} cards · {strokes.length} sketches
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {toolButtons.map((t) => {
                      const disabled = !canEdit && t.id !== "pan";
                      const active = tool === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            setTool(t.id);
                            setCollapsed(false);
                            if (t.id !== "select" && t.id !== "pan") {
                              setControlsOpen(false);
                            }
                          }}
                          className={cn(
                            "flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[10.5px] font-medium transition-all",
                            active
                              ? "border-[#592CE5] bg-[#592CE5] text-white shadow-sm shadow-[#592CE5]/30"
                              : "border-border/70 bg-muted/30 text-foreground hover:border-[#592CE5]/45 hover:bg-[#592CE5]/8",
                            disabled && "cursor-not-allowed opacity-35"
                          )}
                        >
                          {t.icon}
                          <span>{t.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Section 2: Quick Add & Pin Image */}
                {canEdit && (
                  <div className="mt-3.5 space-y-2 border-t border-border/60 pt-3">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Quick Add &amp; Assets
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => addPresetCenter("sticky")}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#D5FA73]/60 px-2.5 py-1.5 text-[11px] font-semibold text-[#15121F] hover:bg-[#D5FA73]"
                      >
                        <StickyNote className="h-3 w-3" />
                        + Sticky
                      </button>
                      <button
                        type="button"
                        onClick={() => addPresetCenter("idea")}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#592CE5]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[#3E346F] hover:bg-[#592CE5]/22 dark:bg-[#592CE5]/30 dark:text-[#EADFFF]"
                      >
                        <Sparkles className="h-3 w-3" />
                        + Thought
                      </button>
                      <button
                        type="button"
                        onClick={() => addPresetCenter("frame")}
                        className="inline-flex items-center gap-1 rounded-xl bg-muted px-2.5 py-1.5 text-[11px] font-semibold text-foreground hover:bg-muted/80"
                      >
                        <Frame className="h-3 w-3" />
                        + Zone
                      </button>
                      <button
                        type="button"
                        onClick={() => setImagePickerOpen((v) => !v)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-all",
                          imagePickerOpen
                            ? "bg-[#592CE5] text-white"
                            : "bg-muted text-foreground hover:bg-muted/80"
                        )}
                      >
                        <ImagePlus className="h-3 w-3" />
                        Pin Image
                      </button>
                    </div>

                    {imagePickerOpen && (
                      <div className="mt-2 rounded-2xl border border-border bg-muted/25 p-2.5">
                        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#592CE5]/45 bg-surface px-3 py-2 text-[11px] font-semibold text-[#3E346F] hover:bg-[#592CE5]/10 dark:bg-[#15121F] dark:text-[#EADFFF]">
                          {uploadingImage ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          <span>{uploadingImage ? "Uploading..." : "Upload Image from Device"}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={uploadingImage}
                            onChange={(e) => {
                              void handlePinUploadedImage(e.target.files);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        {projectImageCandidates.length > 0 && (
                          <div className="mt-2 grid max-h-28 grid-cols-4 gap-1.5 overflow-y-auto">
                            {projectImageCandidates.map((img) => (
                              <button
                                key={img.id}
                                type="button"
                                onClick={() => {
                                  setCollapsed(false);
                                  addNodeAt("image", 360, 230, {
                                    title: img.name,
                                    imageUrl: img.url,
                                    text: "",
                                  });
                                  setImagePickerOpen(false);
                                  setControlsOpen(false);
                                }}
                                className="aspect-square overflow-hidden rounded-xl border border-border hover:border-[#592CE5]"
                                title={img.name}
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={img.url}
                                  alt={img.name}
                                  className="h-full w-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Section 3: Style & Color */}
                {canEdit && (
                  <div className="mt-3.5 space-y-2 border-t border-border/60 pt-3">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {isInkTool ? "Ink Color & Thickness" : "Sticky / Card Color"}
                    </span>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {(isInkTool ? INK_SWATCHES : CARD_SWATCHES).map((sw) => {
                          const selected = isInkTool ? inkColor === sw.value : cardColor === sw.value;
                          return (
                            <button
                              key={sw.value}
                              type="button"
                              title={sw.label}
                              onClick={() => {
                                if (isInkTool) {
                                  setInkColor(sw.value);
                                } else {
                                  setCardColor(sw.value);
                                  if (selectedNodeId) {
                                    updateNodeField(selectedNodeId, { color: sw.value }, true);
                                  }
                                }
                              }}
                              className={cn(
                                "h-5 w-5 rounded-full border transition-transform",
                                selected
                                  ? "scale-115 border-foreground ring-2 ring-[#592CE5]/40"
                                  : "border-border hover:scale-110"
                              )}
                              style={{ backgroundColor: sw.value }}
                            />
                          );
                        })}
                      </div>

                      {isInkTool && (
                        <div className="flex items-center gap-1">
                          {[2, 4, 8].map((w) => (
                            <button
                              key={w}
                              type="button"
                              onClick={() => setStrokeWidth(w)}
                              className={cn(
                                "flex h-6 w-6 items-center justify-center rounded-lg border",
                                strokeWidth === w
                                  ? "border-[#592CE5] bg-[#592CE5]/15 text-[#592CE5]"
                                  : "border-border/70 text-muted-foreground hover:bg-muted"
                              )}
                              title={`${w}px`}
                            >
                              <span
                                className="rounded-full bg-current"
                                style={{ width: w + 3, height: w + 3 }}
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Section 4: History, View & Board Actions */}
                <div className="mt-3.5 space-y-2.5 border-t border-border/60 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            disabled={!historyMeta.canUndo}
                            onClick={handleUndo}
                            title="Undo (Ctrl+Z)"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-35"
                          >
                            <Undo2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={!historyMeta.canRedo}
                            onClick={handleRedo}
                            title="Redo (Ctrl+Y)"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-35"
                          >
                            <Redo2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => adjustZoom(-0.12)}
                        title="Zoom Out"
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <ZoomOut className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewport({ x: -40, y: -30, zoom: 1 })}
                        title="Reset View"
                        className="h-7 rounded-lg border border-border/70 px-2 font-mono text-[10.5px] font-semibold text-foreground hover:bg-muted"
                      >
                        {Math.round(viewport.zoom * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustZoom(0.12)}
                        title="Zoom In"
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {canEdit && (nodes.length > 0 || strokes.length > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm("Clear everything on this project's Canvas Board?")) {
                            setSelectedNodeId(null);
                            applyUpdate([], [], true, []);
                          }
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/70 px-2 text-[10.5px] font-medium text-rose-500 hover:bg-rose-500/10"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Clear
                      </button>
                    )}
                  </div>

                  {/* Workflow Fit, Auto-Layout & Version Snapshots */}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        fitToView();
                        setControlsOpen(false);
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-xl border border-border/80 bg-muted/40 px-2.5 text-[10.5px] font-semibold text-foreground hover:border-[#592CE5]/50 hover:bg-[#592CE5]/10"
                    >
                      <Scan className="h-3 w-3" />
                      Fit View
                    </button>
                    {canEdit && nodes.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            handleAutoLayout("horizontal");
                            setControlsOpen(false);
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-xl border border-border/80 bg-muted/40 px-2.5 text-[10.5px] font-semibold text-foreground hover:border-[#592CE5]/50 hover:bg-[#592CE5]/10"
                        >
                          <LayoutGrid className="h-3 w-3" />
                          Layout H
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleAutoLayout("vertical");
                            setControlsOpen(false);
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-xl border border-border/80 bg-muted/40 px-2.5 text-[10.5px] font-semibold text-foreground hover:border-[#592CE5]/50 hover:bg-[#592CE5]/10"
                        >
                          <GitBranch className="h-3 w-3" />
                          Layout V
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setVersionsOpen(true);
                        setControlsOpen(false);
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-xl border border-border/80 bg-muted/40 px-2.5 text-[10.5px] font-semibold text-foreground hover:border-[#592CE5]/50 hover:bg-[#592CE5]/10"
                    >
                      <History className="h-3 w-3" />
                      Versions ({versions.length})
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => void persistBoardNow()}
                        className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-border/80 bg-muted/40 px-2 text-[11px] font-semibold text-foreground hover:border-[#592CE5]/50 hover:bg-[#592CE5]/10"
                      >
                        <Save className="h-3 w-3" />
                        Save
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={exportPng}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-border/80 bg-muted/40 px-2 text-[11px] font-semibold text-foreground hover:border-[#592CE5]/50 hover:bg-[#592CE5]/10"
                    >
                      <Download className="h-3 w-3" />
                      Export
                    </button>
                    {!fullscreen && (
                      <button
                        type="button"
                        onClick={() => {
                          setCollapsed((v) => !v);
                          setControlsOpen(false);
                        }}
                        className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-border/80 bg-muted/40 px-2 text-[11px] font-semibold text-foreground hover:border-[#592CE5]/50 hover:bg-[#592CE5]/10"
                      >
                        {collapsed ? (
                          <>
                            <ChevronDown className="h-3 w-3" />
                            Expand
                          </>
                        ) : (
                          <>
                            <ChevronUp className="h-3 w-3" />
                            Minimize
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCollapsed(false);
                        setFullscreen((v) => !v);
                        setControlsOpen(false);
                      }}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-border/80 bg-muted/40 px-2 text-[11px] font-semibold text-foreground hover:border-[#592CE5]/50 hover:bg-[#592CE5]/10"
                    >
                      {fullscreen ? (
                        <>
                          <Minimize2 className="h-3 w-3" />
                          Exit Full
                        </>
                      ) : (
                        <>
                          <Maximize2 className="h-3 w-3" />
                          Fullscreen
                        </>
                      )}
                    </button>
                  </div>

                  {lastSavedAt && (
                    <div className="flex items-center justify-between text-[10.5px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Check className="h-3 w-3 text-[#8EC316]" />
                        Synced {formatRelativeTime(lastSavedAt)}
                      </span>
                      {lastUpdatedByName && <span>By {lastUpdatedByName}</span>}
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        </div>
        )}
      </div>

      {/* Pure Uncluttered Dot-Grid Canvas Surface */}
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            className={cn(fullscreen ? "mt-2 flex min-h-0 flex-1 flex-col" : "overflow-hidden rounded-b-[24px]")}
          >
            <div
              ref={boardRef}
              onMouseEnter={() => {
                cursorInsideBoardRef.current = true;
              }}
              onMouseLeave={() => {
                cursorInsideBoardRef.current = false;
                setHoveredStrokeMeta(null);
              }}
              onPointerDown={handleBoardPointerDown}
              onPointerMove={handleBoardPointerMove}
              onPointerUp={handleBoardPointerUp}
              onPointerLeave={() => setHoveredStrokeMeta(null)}
              style={{
                touchAction: "none",
                overscrollBehavior: "contain",
                backgroundImage: `radial-gradient(circle, rgba(89, 44, 229, 0.17) ${Math.max(
                  0.65,
                  1.2 * Math.min(1.4, Math.max(0.45, viewport.zoom))
                )}px, transparent ${Math.max(
                  0.65,
                  1.2 * Math.min(1.4, Math.max(0.45, viewport.zoom))
                )}px)`,
                backgroundSize: `${Math.max(8, 24 * viewport.zoom)}px ${Math.max(
                  8,
                  24 * viewport.zoom
                )}px`,
                backgroundPosition: `${viewport.x}px ${viewport.y}px`,
              }}
              className={cn(
                "relative w-full overflow-hidden bg-[#FBF9FE] select-none dark:bg-[#0E0B16]",
                fullscreen
                  ? "flex-1 rounded-2xl border border-border/80 min-h-[420px]"
                  : "h-[400px] sm:h-[440px]",
                spacePressed || tool === "pan"
                  ? "cursor-grab active:cursor-grabbing"
                  : tool === "eraser"
                  ? "cursor-cell"
                  : tool === "select"
                  ? "cursor-default"
                  : "cursor-crosshair"
              )}
            >
              {/* Soft Ambient Atelier Radial Lighting */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_12%_18%,rgba(89,44,229,0.06),transparent_42%),radial-gradient(circle_at_88%_82%,rgba(213,250,115,0.07),transparent_38%)] dark:bg-[radial-gradient(circle_at_12%_18%,rgba(89,44,229,0.16),transparent_45%),radial-gradient(circle_at_88%_82%,rgba(213,250,115,0.05),transparent_40%)]"
              />

              {/* Hover-Only Attribution Pill for Drawn Strokes/Shapes */}
              <AnimatePresence>
                {hoveredStrokeMeta && (
                  <motion.div
                    initial={{ opacity: 0, y: 3, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 3, scale: 0.96 }}
                    transition={{ duration: 0.14 }}
                    style={{ left: hoveredStrokeMeta.x, top: hoveredStrokeMeta.y }}
                    className="pointer-events-none absolute z-40 inline-flex items-center gap-1.5 rounded-full border border-border/90 bg-surface/96 px-2.5 py-1 text-[10.5px] font-medium text-foreground shadow-md backdrop-blur-xl dark:border-[#EADFFF]/20 dark:bg-[#171324]/96"
                  >
                    <User className="h-3 w-3 text-[#592CE5] dark:text-[#D5FA73]" />
                    <span>By {hoveredStrokeMeta.name}</span>
                    {hoveredStrokeMeta.at && (
                      <span className="text-muted-foreground">
                        · {formatRelativeTime(hoveredStrokeMeta.at)}
                      </span>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {loading && (
                <div className="absolute inset-0 z-40 flex items-center justify-center bg-surface/65 backdrop-blur-xs dark:bg-[#0E0B16]/75">
                  <div className="flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-xs font-medium shadow-sm dark:bg-[#171324]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#592CE5]" />
                    Loading creative canvas...
                  </div>
                </div>
              )}

              {!loading && nodes.length === 0 && strokes.length === 0 && (
                <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center">
                  <div
                    data-canvas-chrome="true"
                    className="pointer-events-auto max-w-md rounded-3xl border border-[#592CE5]/20 bg-surface/90 px-6 py-5 shadow-[0_18px_44px_-16px_rgba(62,52,111,0.18)] backdrop-blur-xl dark:border-white/12 dark:bg-[#171324]/90"
                  >
                    <p className="font-heading text-sm font-bold tracking-tight text-foreground">
                      Your Creative Studio Board
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Use <strong>Tools &amp; Details</strong> above or start right away to sketch,
                      map concepts, and share ideas for{" "}
                      <strong className="font-semibold text-foreground">{projectTitle}</strong>.
                    </p>
                    {canEdit && (
                      <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => addPresetCenter("sticky")}
                          className="rounded-full bg-[#D5FA73] px-3 py-1.5 text-[11px] font-semibold text-[#15121F] shadow-xs transition-transform hover:scale-105"
                        >
                          + Sticky Note
                        </button>
                        <button
                          type="button"
                          onClick={() => addPresetCenter("idea")}
                          className="rounded-full bg-[#592CE5] px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs transition-transform hover:scale-105"
                        >
                          + Thought Card
                        </button>
                        <button
                          type="button"
                          onClick={() => setTool("pen")}
                          className="rounded-full border border-border bg-surface px-3 py-1.5 text-[11px] font-semibold text-foreground transition-transform hover:scale-105 dark:bg-[#1E1930]"
                        >
                          Sketch Freehand
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Live Auto-Generation Working Animation Overlay */}
              <AnimatePresence>
                {aiWorkState?.active && (
                  <motion.div
                    key="canvas-ai-working-overlay"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-between overflow-hidden p-4"
                  >
                    {/* Animated Perimeter Aura */}
                    <motion.div
                      aria-hidden
                      animate={{ opacity: [0.45, 0.95, 0.45] }}
                      transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                      className="pointer-events-none absolute inset-0 rounded-[inherit] ring-2 ring-inset ring-[#592CE5]/50 shadow-[inset_0_0_48px_rgba(89,44,229,0.18)]"
                    />

                    {/* Sweeping Studio Blueprint Beam */}
                    <motion.div
                      aria-hidden
                      animate={{ x: ["-40%", "140%"] }}
                      transition={{ duration: 2.6, repeat: Infinity, ease: "linear" }}
                      className="pointer-events-none absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-[#592CE5]/8 to-transparent dark:via-[#D5FA73]/8"
                    />

                    {/* Floating Live Working HUD */}
                    <motion.div
                      data-canvas-chrome="true"
                      initial={{ opacity: 0, y: -10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -10, scale: 0.96 }}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="pointer-events-auto relative mt-1 flex flex-wrap items-center gap-3 rounded-full border border-[#592CE5]/35 bg-surface/95 px-4 py-2 shadow-xl shadow-[#592CE5]/15 backdrop-blur-2xl dark:border-[#EADFFF]/25 dark:bg-[#171324]/95"
                    >
                      <div className="relative flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-[#592CE5] to-[#3E346F]">
                        <Sparkles className="h-3.5 w-3.5 animate-pulse text-[#D5FA73]" />
                        <span className="absolute -inset-0.5 animate-spin rounded-full border-2 border-transparent border-t-[#D5FA73]" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-foreground">
                          {aiWorkState.source === "voice"
                            ? "Voice Studio Generating Workflow"
                            : "Auto-Building Creative Canvas"}
                        </p>
                        <p className="flex items-center gap-1.5 text-[10px] font-medium text-[#592CE5] dark:text-[#D5FA73]">
                          <span>{aiWorkState.stage}</span>
                          {aiWorkState.charsReceived ? (
                            <span className="text-muted-foreground">
                              · {aiWorkState.charsReceived} chars
                            </span>
                          ) : null}
                        </p>
                      </div>
                      <div className="flex h-4 items-center gap-0.5 px-1">
                        {[0, 1, 2, 3].map((bar) => (
                          <motion.span
                            key={bar}
                            animate={{ height: ["5px", "14px", "6px"] }}
                            transition={{
                              duration: 0.75,
                              repeat: Infinity,
                              delay: bar * 0.14,
                              ease: "easeInOut",
                            }}
                            className="w-1 rounded-full bg-gradient-to-t from-[#592CE5] to-[#D5FA73]"
                          />
                        ))}
                      </div>
                      {aiWorkState.onStop && (
                        <button
                          type="button"
                          onClick={aiWorkState.onStop}
                          className="cursor-pointer rounded-full border border-[#FF867F]/45 bg-[#FF867F]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#B42318] hover:bg-[#FF867F]/25 dark:text-[#FF867F]"
                        >
                          Cancel
                        </button>
                      )}
                    </motion.div>

                    {/* Blueprint Workflow Cards & Animated Connector Preview */}
                    <div className="pointer-events-none relative mb-8 flex items-center justify-center gap-3 opacity-85 sm:gap-5">
                      {[
                        { label: "Objective", color: "#592CE5", delay: 0 },
                        { label: "Strategy", color: "#FF867F", delay: 0.2 },
                        { label: "Storyboard", color: "#D5FA73", delay: 0.4 },
                        { label: "Prompts", color: "#592CE5", delay: 0.6 },
                      ].map((ghost, gIdx) => (
                        <React.Fragment key={ghost.label}>
                          <motion.div
                            animate={{
                              y: [0, -4, 0],
                              opacity: [0.55, 0.95, 0.55],
                              scale: [0.97, 1.02, 0.97],
                            }}
                            transition={{
                              duration: 1.9,
                              repeat: Infinity,
                              delay: ghost.delay,
                              ease: "easeInOut",
                            }}
                            className="flex h-16 w-24 flex-col justify-between rounded-2xl border border-[#592CE5]/35 bg-surface/85 p-2 shadow-lg backdrop-blur-xl sm:h-20 sm:w-28 dark:border-[#EADFFF]/20 dark:bg-[#171324]/85"
                          >
                            <div className="flex items-center justify-between">
                              <span
                                style={{ backgroundColor: ghost.color }}
                                className="h-2 w-8 rounded-full"
                              />
                              <Sparkles className="h-2.5 w-2.5 text-[#592CE5] dark:text-[#D5FA73]" />
                            </div>
                            <div className="space-y-1">
                              <p className="text-[9.5px] font-bold text-foreground">
                                {ghost.label}
                              </p>
                              <div className="h-1.5 w-4/5 rounded-full bg-muted" />
                            </div>
                          </motion.div>
                          {gIdx < 3 && (
                            <motion.div
                              aria-hidden
                              animate={{ opacity: [0.3, 1, 0.3], scaleX: [0.85, 1.08, 0.85] }}
                              transition={{
                                duration: 1.4,
                                repeat: Infinity,
                                delay: ghost.delay + 0.1,
                              }}
                              className="hidden h-0.5 w-6 rounded-full bg-gradient-to-r from-[#592CE5] to-[#D5FA73] sm:block"
                            />
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Unlimited Unclipped Transformed Artboard */}
              <div
                style={{
                  transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
                  transformOrigin: "0 0",
                }}
                className="relative h-0 w-0 overflow-visible"
              >
                <svg
                  width={1}
                  height={1}
                  className="pointer-events-none absolute left-0 top-0 z-10 overflow-visible"
                >
                  <defs>
                    <marker
                      id="edge-arrow-violet"
                      markerWidth="10"
                      markerHeight="8"
                      refX="8"
                      refY="4"
                      orient="auto"
                    >
                      <polygon points="0 0, 10 4, 0 8" fill="#592CE5" />
                    </marker>
                    {INK_SWATCHES.map((sw) => (
                      <marker
                        key={sw.value}
                        id={`arrow-${sw.value.replace("#", "")}`}
                        markerWidth="10"
                        markerHeight="8"
                        refX="8"
                        refY="4"
                        orient="auto"
                      >
                        <polygon points="0 0, 10 4, 0 8" fill={sw.value} />
                      </marker>
                    ))}
                  </defs>

                  {/* Workflow Graph Edges Connecting Dependent Nodes */}
                  {edges.map((edge) => {
                    const src = nodes.find((n) => n.id === edge.source);
                    const tgt = nodes.find((n) => n.id === edge.target);
                    if (!src || !tgt) return null;
                    const { path } = computeEdgeBezier(src, tgt);
                    return (
                      <g key={edge.id}>
                        <path
                          d={path}
                          fill="none"
                          stroke="#592CE5"
                          strokeOpacity={edge.isAiGenerated ? 0.55 : 0.7}
                          strokeWidth={2.2}
                          strokeDasharray={edge.animated || edge.isAiGenerated ? "6 4" : undefined}
                          markerEnd="url(#edge-arrow-violet)"
                        />
                      </g>
                    );
                  })}

                  {allStrokes.map((s) => {
                    if (s.points.length < 2) return null;
                    const start = s.points[0];
                    const end = s.points[s.points.length - 1];

                    if (s.tool === "arrow") {
                      const markerId = `url(#arrow-${s.color.replace("#", "")})`;
                      return (
                        <line
                          key={s.id}
                          x1={start.x}
                          y1={start.y}
                          x2={end.x}
                          y2={end.y}
                          stroke={s.color}
                          strokeWidth={s.width}
                          strokeLinecap="round"
                          markerEnd={
                            INK_SWATCHES.some((w) => w.value === s.color) ? markerId : undefined
                          }
                        />
                      );
                    }
                    if (s.tool === "rect") {
                      return (
                        <rect
                          key={s.id}
                          x={Math.min(start.x, end.x)}
                          y={Math.min(start.y, end.y)}
                          width={Math.max(4, Math.abs(end.x - start.x))}
                          height={Math.max(4, Math.abs(end.y - start.y))}
                          rx={14}
                          fill="transparent"
                          stroke={s.color}
                          strokeWidth={s.width}
                        />
                      );
                    }
                    if (s.tool === "circle") {
                      return (
                        <ellipse
                          key={s.id}
                          cx={(start.x + end.x) / 2}
                          cy={(start.y + end.y) / 2}
                          rx={Math.max(4, Math.abs(end.x - start.x) / 2)}
                          ry={Math.max(4, Math.abs(end.y - start.y) / 2)}
                          fill="transparent"
                          stroke={s.color}
                          strokeWidth={s.width}
                        />
                      );
                    }

                    return (
                      <path
                        key={s.id}
                        d={buildSmoothSvgPath(s.points)}
                        fill="none"
                        stroke={s.color}
                        strokeWidth={s.width}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeOpacity={s.tool === "highlighter" ? 0.35 : 1}
                      />
                    );
                  })}
                </svg>

                {/* Edge Label Pills & Quick Disconnect */}
                {edges.map((edge) => {
                  const src = nodes.find((n) => n.id === edge.source);
                  const tgt = nodes.find((n) => n.id === edge.target);
                  if (!src || !tgt) return null;
                  const { midX, midY } = computeEdgeBezier(src, tgt);
                  if (!edge.label && !canEdit) return null;
                  return (
                    <div
                      key={`lbl-${edge.id}`}
                      data-canvas-chrome="true"
                      style={{ left: midX, top: midY }}
                      className="group/edge absolute z-15 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full border border-[#592CE5]/25 bg-white/90 px-2 py-0.5 text-[9.5px] font-semibold text-[#3E346F] shadow-2xs backdrop-blur-sm dark:border-[#EADFFF]/20 dark:bg-[#171324]/92 dark:text-[#EADFFF]"
                    >
                      {edge.label && <span>{edge.label}</span>}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const nextEdges = edgesRef.current.filter((x) => x.id !== edge.id);
                            applyUpdate(nodesRef.current, strokesRef.current, true, nextEdges);
                          }}
                          title="Disconnect edge"
                          className="hidden cursor-pointer text-rose-500 hover:text-rose-600 group-hover/edge:inline-flex"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </div>
                  );
                })}

                {nodes.map((node, nodeIdx) => {
                  const selected = selectedNodeIds.includes(node.id);
                  const isHovered = hoveredNodeId === node.id;
                  const isFrame = node.kind === "frame";
                  const isText = node.kind === "text";
                  const isImage = node.kind === "image";
                  const isIdea = node.kind === "idea";
                  const roleStyle = node.nodeRole
                    ? WORKFLOW_NODE_ROLE_META[node.nodeRole]
                    : null;
                  const nodeStatus = node.status ?? "draft";
                  const isConnectingSource = connectingFromId === node.id;
                  const isAiBusy = nodeAiBusyId === node.id;
                  const isFresh = newlyGeneratedIds.has(node.id);

                  return (
                    <motion.div
                      key={node.id}
                      initial={isFresh ? { opacity: 0, scale: 0.84, y: 18 } : false}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      transition={
                        isFresh
                          ? {
                              type: "spring",
                              stiffness: 290,
                              damping: 22,
                              delay: Math.min(nodeIdx * 0.085, 0.72),
                            }
                          : { duration: 0.12 }
                      }
                      data-canvas-node="true"
                      onMouseEnter={() => setHoveredNodeId(node.id)}
                      onMouseLeave={() =>
                        setHoveredNodeId((prev) => (prev === node.id ? null : prev))
                      }
                      onPointerDown={(e) => {
                        if (connectingFromId && canEdit) {
                          e.stopPropagation();
                          if (connectingFromId !== node.id) {
                            handleConnectPair(connectingFromId, node.id);
                          }
                          setConnectingFromId(null);
                          return;
                        }
                        if (tool === "eraser" && canEdit) {
                          e.stopPropagation();
                          const nextEdges = edgesRef.current.filter(
                            (ed) => ed.source !== node.id && ed.target !== node.id
                          );
                          applyUpdate(
                            nodesRef.current.filter((n) => n.id !== node.id),
                            strokesRef.current,
                            true,
                            nextEdges
                          );
                          return;
                        }
                        if (e.shiftKey) {
                          e.stopPropagation();
                          setSelectedNodeIds((prev) =>
                            prev.includes(node.id)
                              ? prev.filter((id) => id !== node.id)
                              : [...prev, node.id]
                          );
                          return;
                        }
                        if (tool !== "select" && tool !== "pan") return;
                        if (tool === "pan" || !canEdit) {
                          if (tool === "select") {
                            e.stopPropagation();
                            setSelectedNodeIds([node.id]);
                          }
                          return;
                        }
                        e.stopPropagation();
                        setSelectedNodeIds([node.id]);
                        if ((e.target as HTMLElement).closest("input, textarea, select, button")) {
                          return;
                        }
                        e.currentTarget.setPointerCapture(e.pointerId);
                        interactionRef.current = {
                          type: "dragNode",
                          id: node.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origX: node.x,
                          origY: node.y,
                        };
                      }}
                      onPointerMove={handleBoardPointerMove}
                      onPointerUp={handleBoardPointerUp}
                      style={{
                        left: node.x,
                        top: node.y,
                        width: node.width,
                        height: node.height,
                        zIndex: isFrame ? 5 : selected ? 25 : 15,
                        backgroundColor: isFrame
                          ? "rgba(89, 44, 229, 0.035)"
                          : isText
                          ? "transparent"
                          : isIdea || isImage
                          ? undefined
                          : node.color,
                      }}
                      className={cn(
                        "absolute flex flex-col rounded-2xl transition-shadow",
                        isFrame && "border-2 border-dashed border-[#592CE5]/40 p-3.5",
                        isText && "p-2",
                        node.kind === "sticky" &&
                          "border border-black/10 p-3.5 shadow-[0_16px_32px_-14px_rgba(21,18,31,0.28)]",
                        (isIdea || isImage) &&
                          "border border-border/90 bg-surface/96 p-3.5 shadow-[0_16px_36px_-14px_rgba(21,18,31,0.22)] ring-1 ring-inset ring-white/60 backdrop-blur-xl dark:bg-[#171324]/96 dark:ring-white/10",
                        selected && "ring-2 ring-[#592CE5] ring-offset-2 ring-offset-transparent",
                        isFresh &&
                          "ring-2 ring-[#D5FA73] shadow-[0_0_32px_-4px_rgba(89,44,229,0.48)]",
                        isConnectingSource && "ring-2 ring-[#D5FA73] ring-offset-2",
                        connectingFromId &&
                          !isConnectingSource &&
                          !isFrame &&
                          "cursor-crosshair hover:ring-2 hover:ring-[#592CE5]/70",
                        canEdit && tool === "select" && !connectingFromId
                          ? "cursor-grab active:cursor-grabbing"
                          : ""
                      )}
                    >
                      {/* Top Accent Stripe for Structured Workflow Roles */}
                      {roleStyle && isIdea && (
                        <div
                          aria-hidden
                          style={{ backgroundColor: roleStyle.accentHex }}
                          className="absolute inset-x-4 top-0 h-[3px] rounded-b-full"
                        />
                      )}

                      {/* Hover-Only Attribution Pill (Who Created / Edited This Card) */}
                      <AnimatePresence>
                        {isHovered && node.createdByName && !selected && (
                          <motion.div
                            initial={{ opacity: 0, y: 3, scale: 0.96 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 3, scale: 0.96 }}
                            transition={{ duration: 0.14 }}
                            className="pointer-events-none absolute -top-8 left-0 z-30 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border/90 bg-surface/96 px-2.5 py-1 text-[10px] font-medium text-foreground shadow-md backdrop-blur-xl dark:border-[#EADFFF]/20 dark:bg-[#171324]/96"
                          >
                            <User className="h-3 w-3 text-[#592CE5] dark:text-[#D5FA73]" />
                            <span>By {node.createdByName}</span>
                            {node.updatedAt && (
                              <span className="text-muted-foreground">
                                · {formatRelativeTime(node.updatedAt)}
                              </span>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* Floating Node Action Toolbar */}
                      {(selected || isHovered) && (
                        <div
                          data-canvas-chrome="true"
                          className="absolute -top-9 right-0 z-30 flex items-center gap-1 rounded-full border border-border bg-surface/98 px-2 py-1 shadow-lg backdrop-blur-xl dark:bg-[#171324]/98"
                        >
                          {node.kind === "sticky" &&
                            canEdit &&
                            CARD_SWATCHES.slice(0, 4).map((sw) => (
                              <button
                                key={sw.value}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateNodeField(node.id, { color: sw.value }, true);
                                }}
                                className="h-3 w-3 cursor-pointer rounded-full border border-black/15"
                                style={{ backgroundColor: sw.value }}
                              />
                            ))}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDetailNodeId(node.id);
                            }}
                            title="Expand Detailed View"
                            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            <Maximize2 className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void copyToClipboard(
                                `${node.title ? `${node.title}\n` : ""}${node.text}`
                              ).then((ok) =>
                                toast({
                                  title: ok ? "Copied node content" : "Copy failed",
                                  variant: ok ? "success" : "warning",
                                })
                              );
                            }}
                            title="Copy Content"
                            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          {canEdit && !isFrame && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDuplicateNode(node.id);
                                }}
                                title="Duplicate Node"
                                className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                              >
                                <Files className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConnectingFromId((prev) =>
                                    prev === node.id ? null : node.id
                                  );
                                }}
                                title="Connect to Another Node"
                                className={cn(
                                  "flex h-5 w-5 cursor-pointer items-center justify-center rounded-full",
                                  isConnectingSource
                                    ? "bg-[#592CE5] text-white"
                                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                                )}
                              >
                                <Link2 className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={isAiBusy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleNodeAiAction(node.id, "expand");
                                }}
                                title="Expand with AI"
                                className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-[#592CE5] hover:bg-[#592CE5]/12 disabled:opacity-45 dark:text-[#D5FA73]"
                              >
                                {isAiBusy ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Wand2 className="h-3 w-3" />
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={isAiBusy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleNodeAiAction(node.id, "regenerate");
                                }}
                                title="Regenerate with AI"
                                className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-[#592CE5] hover:bg-[#592CE5]/12 disabled:opacity-45 dark:text-[#D5FA73]"
                              >
                                <Sparkles className="h-3 w-3" />
                              </button>
                            </>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const nextEdges = edgesRef.current.filter(
                                  (ed) => ed.source !== node.id && ed.target !== node.id
                                );
                                setSelectedNodeIds((prev) => prev.filter((x) => x !== node.id));
                                applyUpdate(
                                  nodesRef.current.filter((n) => n.id !== node.id),
                                  strokesRef.current,
                                  true,
                                  nextEdges
                                );
                              }}
                              className="ml-0.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-rose-500 hover:bg-rose-500/12 hover:text-rose-600"
                              title="Delete Node"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      )}

                      {isFrame && (
                        <div className="flex items-center justify-between gap-2">
                          <input
                            value={node.title ?? ""}
                            readOnly={!canEdit}
                            placeholder="Zone title..."
                            onChange={(e) => updateNodeField(node.id, { title: e.target.value })}
                            onBlur={() => pushHistory(nodesRef.current, strokesRef.current, edgesRef.current)}
                            className="min-w-0 flex-1 bg-transparent font-heading text-xs font-bold uppercase tracking-wider text-[#3E346F] outline-none dark:text-[#EADFFF]"
                          />
                          {canEdit && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSaveNodeOrFrameConcept(node.id);
                              }}
                              title="Save this concept section separately"
                              className={cn(
                                "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition-all",
                                savedConcepts.some((c) => c.sourceNodeId === node.id)
                                  ? "border-[#8EC316]/60 bg-[#D5FA73] text-[#15121F]"
                                  : "border-[#592CE5]/35 bg-white/90 text-[#592CE5] hover:bg-[#592CE5] hover:text-white dark:bg-[#171324] dark:text-[#EADFFF]"
                              )}
                            >
                              {savedConcepts.some((c) => c.sourceNodeId === node.id) ? (
                                <BookmarkCheck className="h-3 w-3" />
                              ) : (
                                <Bookmark className="h-3 w-3" />
                              )}
                              <span>
                                {savedConcepts.some((c) => c.sourceNodeId === node.id)
                                  ? "Saved"
                                  : "Save Concept"}
                              </span>
                            </button>
                          )}
                        </div>
                      )}

                      {isIdea && (
                        <div className="mb-1.5 space-y-1 border-b border-border/60 pb-1.5">
                          <div className="flex items-center justify-between gap-1.5">
                            {node.isAiGenerated && (
                              <span
                                title="Generated by Creative Planning Agent"
                                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#592CE5]/12 text-[#592CE5] dark:bg-[#592CE5]/30 dark:text-[#D5FA73]"
                              >
                                <Sparkles className="h-3 w-3" />
                              </span>
                            )}
                            <input
                              value={node.title ?? ""}
                              readOnly={!canEdit}
                              placeholder="Thought title..."
                              onChange={(e) => updateNodeField(node.id, { title: e.target.value })}
                              onBlur={() =>
                                pushHistory(nodesRef.current, strokesRef.current, edgesRef.current)
                              }
                              className="min-w-0 flex-1 bg-transparent font-heading text-xs font-bold text-foreground outline-none"
                            />
                            {canEdit && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSaveNodeOrFrameConcept(node.id);
                                }}
                                title="Save concept separately"
                                className={cn(
                                  "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold transition-all",
                                  savedConcepts.some((c) => c.sourceNodeId === node.id)
                                    ? "border-[#8EC316]/60 bg-[#D5FA73] text-[#15121F]"
                                    : "border-[#592CE5]/30 bg-[#EADFFF]/45 text-[#3E346F] hover:bg-[#592CE5] hover:text-white dark:bg-[#3E346F]/60 dark:text-[#EADFFF]"
                                )}
                              >
                                {savedConcepts.some((c) => c.sourceNodeId === node.id) ? (
                                  <BookmarkCheck className="h-2.5 w-2.5" />
                                ) : (
                                  <Bookmark className="h-2.5 w-2.5" />
                                )}
                                <span>
                                  {savedConcepts.some((c) => c.sourceNodeId === node.id)
                                    ? "Saved"
                                    : "Save"}
                                </span>
                              </button>
                            )}
                            {roleStyle ? (
                              <span
                                className={cn(
                                  "shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-bold",
                                  roleStyle.badgeBgClass,
                                  roleStyle.badgeTextClass
                                )}
                              >
                                {roleStyle.label}
                              </span>
                            ) : (
                              <select
                                disabled={!canEdit}
                                value={node.tag ?? "Concept"}
                                onChange={(e) =>
                                  updateNodeField(node.id, { tag: e.target.value }, true)
                                }
                                className="rounded-full bg-[#592CE5]/12 px-2 py-0.5 text-[10px] font-semibold text-[#3E346F] outline-none dark:bg-[#592CE5]/30 dark:text-[#EADFFF]"
                              >
                                {THOUGHT_TAGS.map((tg) => (
                                  <option key={tg} value={tg}>
                                    {tg}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>

                          {/* Status, Tool & Scene Metadata Chips */}
                          {(node.status || node.toolName || node.sceneMeta?.duration || node.sceneMeta?.aspectRatio || node.recommendedRole) && (
                            <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                              {node.status && (
                                <button
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const nextIdx =
                                      (NODE_STATUS_CYCLE.indexOf(nodeStatus) + 1) %
                                      NODE_STATUS_CYCLE.length;
                                    updateNodeField(
                                      node.id,
                                      { status: NODE_STATUS_CYCLE[nextIdx] },
                                      true
                                    );
                                  }}
                                  title="Click to cycle status"
                                  className={cn(
                                    "cursor-pointer rounded-full px-1.5 py-0.5 font-semibold",
                                    nodeStatus === "approved" || nodeStatus === "done"
                                      ? "bg-[#D5FA73] text-[#15121F]"
                                      : nodeStatus === "in_progress"
                                        ? "bg-[#592CE5]/15 text-[#592CE5] dark:text-[#EADFFF]"
                                        : "bg-muted text-muted-foreground"
                                  )}
                                >
                                  {NODE_STATUS_LABELS[nodeStatus]}
                                </button>
                              )}
                              {node.toolName && (
                                <span className="rounded-full bg-[#24182D]/8 px-1.5 py-0.5 font-medium text-foreground dark:bg-white/10">
                                  {node.toolName}
                                </span>
                              )}
                              {node.sceneMeta?.duration && (
                                <span className="rounded-full bg-[#FF867F]/18 px-1.5 py-0.5 font-semibold text-[#9A2620] dark:text-[#FF867F]">
                                  {node.sceneMeta.duration}
                                </span>
                              )}
                              {node.sceneMeta?.aspectRatio && (
                                <span className="rounded-full bg-muted px-1.5 py-0.5 font-mono text-muted-foreground">
                                  {node.sceneMeta.aspectRatio}
                                </span>
                              )}
                              {node.recommendedRole && (
                                <span className="rounded-full bg-[#EADFFF]/80 px-1.5 py-0.5 font-medium text-[#24182D] dark:bg-[#3E346F] dark:text-[#EADFFF]">
                                  {node.recommendedRole}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {isImage && node.imageUrl && (
                        <div className="flex min-h-0 flex-1 flex-col gap-1.5">
                          <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-border/60 bg-muted/30">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={node.imageUrl}
                              alt={node.title || "Canvas image"}
                              className="pointer-events-none h-full w-full object-contain"
                            />
                          </div>
                          <input
                            value={node.title ?? ""}
                            readOnly={!canEdit}
                            placeholder="Caption..."
                            onChange={(e) => updateNodeField(node.id, { title: e.target.value })}
                            onBlur={() => pushHistory(nodesRef.current, strokesRef.current)}
                            className="bg-transparent text-[11px] font-medium text-foreground outline-none"
                          />
                        </div>
                      )}

                      {!isFrame && !isImage && (
                        <textarea
                          value={node.text}
                          readOnly={!canEdit}
                          placeholder={
                            node.kind === "sticky"
                              ? "Write quick ideas, hooks, notes..."
                              : isText
                              ? "Type text..."
                              : "Flesh out details, scripts, links, checklists..."
                          }
                          onChange={(e) => updateNodeField(node.id, { text: e.target.value })}
                          onBlur={() => pushHistory(nodesRef.current, strokesRef.current)}
                          className={cn(
                            "min-h-0 flex-1 resize-none bg-transparent outline-none",
                            node.kind === "sticky"
                              ? "text-xs font-medium leading-relaxed text-[#15121F] placeholder:text-[#15121F]/45"
                              : isText
                              ? "font-heading text-base font-bold text-foreground placeholder:text-muted-foreground"
                              : "text-xs leading-relaxed text-foreground placeholder:text-muted-foreground"
                          )}
                        />
                      )}

                      {selected && canEdit && (
                        <div
                          data-canvas-node="true"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            interactionRef.current = {
                              type: "resizeNode",
                              id: node.id,
                              startClientX: e.clientX,
                              startClientY: e.clientY,
                              origW: node.width,
                              origH: node.height,
                            };
                          }}
                          onPointerMove={handleBoardPointerMove}
                          onPointerUp={handleBoardPointerUp}
                          title="Drag to resize"
                          className="absolute bottom-1.5 right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border-b-2 border-r-2 border-[#592CE5]"
                        />
                      )}
                    </motion.div>
                  );
                })}
              </div>

              {/* Left-Side Button Opening Saved Concepts Drawer */}
              {!loading && (
                <LeftCanvasSavedTrigger
                  open={savedDrawerOpen}
                  count={savedConcepts.length}
                  onClick={() => {
                    setSavedDrawerOpen((prev) => {
                      const next = !prev;
                      if (next && agentOpen && !agentMinimized) {
                        setAgentMinimized(true);
                      }
                      return next;
                    });
                  }}
                />
              )}

              {/* Compact Bottom-Left Floating Canvas Toolbar (Fit, Auto Layout, Versions, Connect Indicator) */}
              {!loading && (nodes.length > 0 || versions.length > 0 || connectingFromId) && (
                <div
                  data-canvas-chrome="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute bottom-3 left-3 z-30 flex flex-wrap items-center gap-1.5 rounded-full border border-border/80 bg-surface/92 px-2.5 py-1.5 text-[11px] shadow-lg backdrop-blur-xl dark:border-[#EADFFF]/15 dark:bg-[#171324]/92"
                >
                  {connectingFromId ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 px-1.5 font-semibold text-[#592CE5] dark:text-[#D5FA73]">
                        <Link2 className="h-3.5 w-3.5 animate-pulse" />
                        Click destination node to connect
                      </span>
                      <button
                        type="button"
                        onClick={() => setConnectingFromId(null)}
                        className="cursor-pointer rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold hover:bg-muted/80"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      {nodes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => fitToView()}
                          title="Fit workflow to view"
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-foreground hover:bg-muted"
                        >
                          <Scan className="h-3 w-3 text-[#592CE5] dark:text-[#D5FA73]" />
                          <span>Fit</span>
                        </button>
                      )}
                      {canEdit && nodes.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            handleAutoLayout(
                              layoutDirection === "horizontal" ? "vertical" : "horizontal"
                            )
                          }
                          title={`Organize nodes (${layoutDirection})`}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-foreground hover:bg-muted"
                        >
                          <LayoutGrid className="h-3 w-3 text-[#592CE5] dark:text-[#D5FA73]" />
                          <span>Organize</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setVersionsOpen(true)}
                        title="Canvas Version History"
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-foreground hover:bg-muted"
                      >
                        <History className="h-3 w-3 text-[#592CE5] dark:text-[#D5FA73]" />
                        <span>{activeVersionLabel}</span>
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Separate Voice Assistant Attached to Canvas Bottom-Right */}
              {!guestInviteToken && (
                <CanvasVoiceAssistant
                  projectId={projectId}
                  canEdit={canEdit}
                  fullscreen={fullscreen}
                  nodes={nodes}
                  edges={edges}
                  strokes={strokes}
                  selectedNodeIds={selectedNodeIds}
                  targetTool={agentTargetTool}
                  setTargetTool={setAgentTargetTool}
                  canUndo={historyMeta.canUndo}
                  onUndo={handleUndo}
                  onGenerationStateChange={setAiWorkState}
                  onApplyVoicePlan={handleApplyVoicePlan}
                  onSaveVoiceConcept={handleSaveVoiceConcept}
                />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </motion.section>

      {/* Expandable Detailed Node Modal */}
      {(() => {
        const detailNode = detailNodeId
          ? nodes.find((n) => n.id === detailNodeId) ?? null
          : null;
        return (
          <Dialog
            open={Boolean(detailNode)}
            onOpenChange={(v) => {
              if (!v) setDetailNodeId(null);
            }}
          >
            <DialogContent overlayClassName="z-[130]" className="z-[130] max-w-2xl rounded-3xl p-6 text-xs">
              {detailNode && (
                <div className="space-y-4">
                  <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 font-heading text-base font-bold">
                      {detailNode.isAiGenerated && (
                        <Sparkles className="h-4 w-4 text-[#592CE5] dark:text-[#D5FA73]" />
                      )}
                      <span>{detailNode.title || "Canvas Node Details"}</span>
                    </DialogTitle>
                    <DialogDescription>
                      Inspect, edit, copy, regenerate, or view modification history for this node.
                    </DialogDescription>
                  </DialogHeader>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[10.5px] font-semibold text-muted-foreground">
                        Title
                      </label>
                      <input
                        value={detailNode.title ?? ""}
                        readOnly={!canEdit}
                        onChange={(e) =>
                          updateNodeField(detailNode.id, { title: e.target.value })
                        }
                        onBlur={() =>
                          pushHistory(nodesRef.current, strokesRef.current, edgesRef.current)
                        }
                        className="w-full rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold outline-none focus:border-[#592CE5]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-semibold text-muted-foreground">
                        Workflow Node Type
                      </label>
                      <select
                        disabled={!canEdit}
                        value={detailNode.nodeRole ?? "idea"}
                        onChange={(e) =>
                          updateNodeField(
                            detailNode.id,
                            { nodeRole: e.target.value as CanvasWorkflowNodeRole },
                            true
                          )
                        }
                        className="w-full rounded-xl border border-border bg-background px-2.5 py-1.5 text-xs font-medium outline-none focus:border-[#592CE5]"
                      >
                        {(Object.keys(WORKFLOW_NODE_ROLE_META) as CanvasWorkflowNodeRole[]).map(
                          (rk) => (
                            <option key={rk} value={rk}>
                              {WORKFLOW_NODE_ROLE_META[rk].label}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-semibold text-muted-foreground">
                        Status
                      </label>
                      <select
                        disabled={!canEdit}
                        value={detailNode.status ?? "draft"}
                        onChange={(e) =>
                          updateNodeField(
                            detailNode.id,
                            { status: e.target.value as CanvasNodeStatus },
                            true
                          )
                        }
                        className="w-full rounded-xl border border-border bg-background px-2.5 py-1.5 text-xs font-medium outline-none focus:border-[#592CE5]"
                      >
                        {NODE_STATUS_CYCLE.map((st) => (
                          <option key={st} value={st}>
                            {NODE_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[10.5px] font-semibold text-muted-foreground">
                      Content / Prompt Specification
                    </label>
                    <textarea
                      rows={8}
                      readOnly={!canEdit}
                      value={detailNode.text}
                      onChange={(e) => updateNodeField(detailNode.id, { text: e.target.value })}
                      onBlur={() =>
                        pushHistory(nodesRef.current, strokesRef.current, edgesRef.current)
                      }
                      className="w-full rounded-2xl border border-border bg-background p-3 text-xs leading-relaxed outline-none focus:border-[#592CE5]"
                    />
                  </div>

                  {detailNode.history && detailNode.history.length > 0 && (
                    <div className="space-y-1.5 rounded-2xl border border-border/75 bg-muted/25 p-3">
                      <p className="flex items-center gap-1.5 text-[10.5px] font-bold text-foreground">
                        <History className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
                        Creation &amp; Modification History
                      </p>
                      <ul className="max-h-28 space-y-1 overflow-y-auto text-[10.5px] text-muted-foreground">
                        {detailNode.history
                          .slice()
                          .reverse()
                          .map((h, i) => (
                            <li key={i} className="flex items-center justify-between gap-2">
                              <span>
                                <strong className="text-foreground">{h.by}</strong> · {h.summary}
                              </span>
                              <span>{h.at ? formatRelativeTime(h.at) : ""}</span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void copyToClipboard(
                            `${detailNode.title ? `${detailNode.title}\n` : ""}${detailNode.text}`
                          ).then((ok) =>
                            toast({
                              title: ok ? "Copied node content" : "Copy failed",
                              variant: ok ? "success" : "warning",
                            })
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-surface px-3 py-1.5 font-semibold hover:bg-muted"
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSaveNodeOrFrameConcept(detailNode.id)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#8EC316]/60 bg-[#D5FA73]/55 px-3 py-1.5 font-semibold text-[#15121F] hover:bg-[#D5FA73]"
                          >
                            <Bookmark className="h-3 w-3" />
                            <span>
                              {savedConcepts.some((c) => c.sourceNodeId === detailNode.id)
                                ? "Update Saved"
                                : "Save Concept"}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={nodeAiBusyId === detailNode.id}
                            onClick={() => void handleNodeAiAction(detailNode.id, "expand")}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#592CE5]/35 bg-[#EADFFF]/45 px-3 py-1.5 font-semibold text-[#3E346F] hover:bg-[#592CE5] hover:text-white disabled:opacity-45 dark:bg-[#3E346F]/60 dark:text-[#EADFFF]"
                          >
                            <Wand2 className="h-3 w-3" />
                            {nodeAiBusyId === detailNode.id ? "Working..." : "Expand with AI"}
                          </button>
                          <button
                            type="button"
                            disabled={nodeAiBusyId === detailNode.id}
                            onClick={() => void handleNodeAiAction(detailNode.id, "regenerate")}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#592CE5] px-3 py-1.5 font-semibold text-white hover:brightness-110 disabled:opacity-45"
                          >
                            <Sparkles className="h-3 w-3 text-[#D5FA73]" />
                            Regenerate with AI
                          </button>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailNodeId(null)}
                      className="cursor-pointer rounded-full border border-border px-4 py-1.5 font-semibold hover:bg-muted"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </DialogContent>
          </Dialog>
        );
      })()}

      {/* Canvas Version Snapshots & Operation History Dialog */}
      <Dialog open={versionsOpen} onOpenChange={setVersionsOpen}>
        <DialogContent overlayClassName="z-[130]" className="z-[130] max-w-lg rounded-3xl p-6 text-xs">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-heading text-base font-bold">
              <History className="h-4 w-4 text-[#592CE5] dark:text-[#D5FA73]" />
              Canvas Versions &amp; Operation History
            </DialogTitle>
            <DialogDescription>
              Active branch: <strong>{activeVersionLabel}</strong>. Save checkpoints or restore prior versions without losing Undo history.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {canEdit && (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#592CE5]/25 bg-[#EADFFF]/25 p-3 dark:bg-[#24182D]/60">
                <div>
                  <p className="font-semibold text-foreground">Create Version Checkpoint</p>
                  <p className="text-[11px] text-muted-foreground">
                    Save current {nodes.length} nodes &amp; {edges.length} links as {activeVersionLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSaveVersion()}
                  className="cursor-pointer rounded-full bg-[#592CE5] px-3.5 py-1.5 font-semibold text-white hover:brightness-110"
                >
                  Save {activeVersionLabel}
                </button>
              </div>
            )}

            <div className="space-y-2">
              <p className="font-semibold text-foreground">Saved Versions ({versions.length})</p>
              {versions.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-3 text-center text-muted-foreground">
                  No saved snapshots yet. Click Save above or ask the AI to create Version 2.
                </p>
              ) : (
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {versions
                    .slice()
                    .reverse()
                    .map((v) => (
                      <div
                        key={v.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-surface p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-foreground">
                            {v.label} ·{" "}
                            <span className="font-normal text-muted-foreground">{v.summary}</span>
                          </p>
                          <p className="text-[10.5px] text-muted-foreground">
                            By {v.createdByName} · {formatRelativeTime(v.createdAt)}
                          </p>
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleRestoreVersion(v)}
                            className="shrink-0 cursor-pointer rounded-full border border-[#592CE5]/40 px-3 py-1 font-semibold text-[#592CE5] hover:bg-[#592CE5] hover:text-white dark:text-[#EADFFF]"
                          >
                            Restore
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>

            {operationLogs.length > 0 && (
              <div className="space-y-1.5 border-t border-border/60 pt-3">
                <p className="font-semibold text-foreground">Recent AI &amp; Canvas Operations</p>
                <div className="max-h-32 space-y-1 overflow-y-auto text-[10.5px] text-muted-foreground">
                  {operationLogs
                    .slice()
                    .reverse()
                    .slice(0, 10)
                    .map((l) => (
                      <p key={l.id} className="truncate">
                        <strong className="text-foreground">[{l.source.toUpperCase()}]</strong>{" "}
                        {l.summary} · {l.at ? formatRelativeTime(l.at) : ""}
                      </p>
                    ))}
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Invite Collaborators by Email Dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent overlayClassName="z-[135]" className="z-[135] max-w-lg rounded-3xl p-6 text-xs">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-heading text-base font-bold">
              <UserPlus className="h-4 w-4 text-[#592CE5] dark:text-[#D5FA73]" />
              Invite Others to Canvas by Email
            </DialogTitle>
            <DialogDescription>
              Invited collaborators verify using their email address only to view and make changes on{" "}
              <strong>{projectTitle}</strong> canvas in real time.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleInviteCollaborator(inviteEmail, invitePermission);
              }}
              className="space-y-2.5 rounded-2xl border border-[#592CE5]/25 bg-[#EADFFF]/20 p-3.5 dark:bg-[#24182D]/60"
            >
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Enter collaborator email (e.g. name@gmail.com)"
                  className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-[#592CE5]"
                />
                <select
                  aria-label="Canvas access level"
                  value={invitePermission}
                  onChange={(e) =>
                    setInvitePermission(e.target.value as CanvasCollaboratorPermission)
                  }
                  className="rounded-xl border border-border bg-background px-2.5 py-2 text-xs font-semibold outline-none focus:border-[#592CE5]"
                >
                  <option value="editor">Can View &amp; Edit</option>
                  <option value="viewer">View Only</option>
                </select>
                <button
                  type="submit"
                  disabled={inviteBusy || !inviteEmail.trim()}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#592CE5] px-4 py-2 font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-45"
                >
                  <UserPlus className="h-3.5 w-3.5 text-[#D5FA73]" />
                  <span>{inviteBusy ? "Inviting..." : "Invite"}</span>
                </button>
              </div>

              {/* Quick Team Email Suggestions */}
              {collaboratorEmailOptions.length > 0 && (
                <div className="space-y-1 pt-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Quick Pick Team Emails
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {collaboratorEmailOptions
                      .filter(
                        (m) =>
                          !collaborators.some(
                            (c) => c.email.toLowerCase() === m.email.toLowerCase()
                          )
                      )
                      .slice(0, 8)
                      .map((m) => (
                        <button
                          key={m.email}
                          type="button"
                          onClick={() => setInviteEmail(m.email)}
                          className="cursor-pointer rounded-full border border-border/80 bg-surface px-2.5 py-0.5 text-[10px] font-medium text-foreground hover:border-[#592CE5] hover:bg-[#EADFFF]/50"
                        >
                          {m.email}
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </form>

            {/* Invited Emails List */}
            <div className="space-y-2">
              <p className="font-semibold text-foreground">
                Invited Collaborators ({collaborators.length})
              </p>
              {collaborators.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-4 text-center text-muted-foreground">
                  No email collaborators invited yet. Enter an email above to generate an email-locked invite link.
                </p>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto">
                  {collaborators.map((col) => {
                    const inviteUrl =
                      typeof window !== "undefined"
                        ? `${window.location.origin}/canvas-invite/${col.token}`
                        : `/canvas-invite/${col.token}`;
                    const mailSubject = encodeURIComponent(
                      `Canvas Collaboration Invite — ${projectTitle}`
                    );
                    const mailBody = encodeURIComponent(
                      `Hi,\n\nYou have been invited to ${
                        col.permission === "editor" ? "view and edit" : "view"
                      } the Studio Canvas for "${projectTitle}".\n\nOpen link: ${inviteUrl}\n(Sign in / verify with your invited email: ${col.email})`
                    );

                    return (
                      <div
                        key={col.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/80 bg-surface p-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-foreground">{col.email}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {col.name ? `${col.name} · ` : ""}Invited by {col.invitedByName}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Permission for ${col.email}`}
                            value={col.permission}
                            onChange={(e) =>
                              void handleUpdateCollaboratorPermission(
                                col.email,
                                e.target.value as CanvasCollaboratorPermission
                              )
                            }
                            className="rounded-full border border-border bg-background px-2 py-1 text-[10px] font-semibold outline-none focus:border-[#592CE5]"
                          >
                            <option value="editor">Can Edit</option>
                            <option value="viewer">View Only</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              void copyToClipboard(inviteUrl).then((ok) => {
                                if (ok) {
                                  setCopiedInviteId(col.id);
                                  setTimeout(() => setCopiedInviteId(null), 1500);
                                  toast({ title: "Invite link copied", variant: "success" });
                                }
                              });
                            }}
                            title="Copy invite link"
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#592CE5]/35 bg-[#EADFFF]/40 px-2.5 py-1 text-[10px] font-semibold text-[#3E346F] hover:bg-[#592CE5] hover:text-white dark:bg-[#3E346F]/60 dark:text-[#EADFFF]"
                          >
                            {copiedInviteId === col.id ? (
                              <Check className="h-3 w-3 text-[#8EC316]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>{copiedInviteId === col.id ? "Copied" : "Copy Link"}</span>
                          </button>
                          <a
                            href={`mailto:${col.email}?subject=${mailSubject}&body=${mailBody}`}
                            title={`Send invite to ${col.email}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            <Mail className="h-3 w-3" />
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleRemoveCollaborator(col.id)}
                            title="Revoke access"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-rose-500 hover:bg-rose-500/12"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Portaled Chatbot-Style Floating Planner Drawer (Zero disturbance to canvas or page sections) */}
      {!guestInviteToken && (
        <PromptAgentPanel
        projectId={projectId}
        open={agentOpen}
        minimized={agentMinimized}
        anchorPosition={agentAnchor}
        canEdit={canEdit}
        onMinimize={() => setAgentMinimized(true)}
        onClose={() => {
          setAgentOpen(false);
          setAgentMinimized(false);
        }}
        nodes={nodes}
        edges={edges}
        strokes={strokes}
        selectedNodeIds={selectedNodeIds}
        availableAttachments={availablePromptAttachments}
        imageAttachmentCount={imageAttachmentCount}
        messages={agentMessages}
        setMessages={setAgentMessages}
        onPersistMessages={handlePersistMessages}
        contextMode={agentContextMode}
        setContextMode={setAgentContextMode}
        targetTool={agentTargetTool}
        setTargetTool={setAgentTargetTool}
        onAddToCanvas={handleAgentAddToCanvas}
        onApplyCanvasPlan={handleApplyCanvasPlan}
        onRejectCanvasPlan={handleRejectCanvasPlan}
        onSaveAsProductionPrompt={onSaveAsProductionPrompt}
        onGenerationStateChange={setAiWorkState}
        savedSourceIds={savedConcepts
          .map((c) => c.sourceNodeId)
          .filter((id): id is string => Boolean(id))}
        onSaveConcept={(payload) =>
          upsertSavedConcept({
            id: generateClientId(),
            title: payload.title,
            summary: payload.summary,
            category: payload.category,
            sourceNodeId: payload.sourceNodeId,
            nodes: payload.nodes,
            edges: payload.edges,
            savedAt: new Date().toISOString(),
            savedByName: currentUserName,
          })
        }
      />
      )}

      {/* Left-Side Saved Concepts Drawer */}
      <SavedConceptsDrawer
        open={savedDrawerOpen}
        onOpenChange={setSavedDrawerOpen}
        savedConcepts={savedConcepts}
        canEdit={canEdit}
        onFocusOrPlaceConcept={handleFocusOrPlaceConcept}
        onDeleteConcept={handleDeleteSavedConcept}
        onSaveAsProductionPrompt={onSaveAsProductionPrompt}
      />
    </>
  );

  if (fullscreen && typeof document !== "undefined") {
    return createPortal(boardShell, document.body);
  }
  return boardShell;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
}
