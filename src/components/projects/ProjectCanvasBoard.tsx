"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Download,
  Eraser,
  FileText,
  Frame,
  Hand,
  Highlighter,
  ImagePlus,
  Loader2,
  Maximize2,
  Minimize2,
  MousePointer2,
  Pencil,
  PenTool,
  Redo2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  Upload,
  User,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useAppContext } from "@/components/providers/AppProviders";
import {
  AgentChatMessage,
  ProductionPromptDraftPayload,
  PromptAgentPanel,
} from "@/components/ai/PromptAgentPanel";
import { uploadWorkspaceFile } from "@/lib/upload-client";
import { cn, formatRelativeTime, generateClientId, isImageMediaUrl } from "@/lib/utils";
import {
  AssetItem,
  CanvasBoardNode,
  CanvasNodeKind,
  CanvasPoint,
  CanvasStroke,
  CanvasStrokeTool,
  CanvasViewport,
  ClientFileRef,
  ProjectCanvasBoard as ProjectCanvasBoardData,
  PromptAgentContextMode,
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
}

const BOARD_WIDTH = 2400;
const BOARD_HEIGHT = 1400;

function clampViewportX(x: number, zoom: number, viewWidth: number): number {
  const minX = Math.min(0, viewWidth - BOARD_WIDTH * zoom - 120);
  const maxX = Math.max(120, viewWidth - 160);
  return Math.max(minX, Math.min(maxX, x));
}

function clampViewportY(y: number, zoom: number, viewHeight: number): number {
  const minY = Math.min(0, viewHeight - BOARD_HEIGHT * zoom - 120);
  const maxY = Math.max(120, viewHeight - 160);
  return Math.max(minY, Math.min(maxY, y));
}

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
}: ProjectCanvasBoardProps) {
  const { toast } = useAppContext();

  const [loading, setLoading] = useState(true);
  const [nodes, setNodes] = useState<CanvasBoardNode[]>([]);
  const [strokes, setStrokes] = useState<CanvasStroke[]>([]);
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
  const [agentMessages, setAgentMessages] = useState<AgentChatMessage[]>([]);
  const [agentContextMode, setAgentContextMode] =
    useState<PromptAgentContextMode>("entire_canvas");
  const [agentTargetTool, setAgentTargetTool] = useState<string>("Gemini");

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
  const historyRef = useRef<Array<{ nodes: CanvasBoardNode[]; strokes: CanvasStroke[] }>>([]);
  const historyIdxRef = useRef<number>(-1);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });

  const boardRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const fullscreenPinRef = useRef<HTMLDivElement>(null);
  const cursorInsideBoardRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initializedRef = useRef(false);

  const nodesRef = useRef(nodes);
  const strokesRef = useRef(strokes);
  const viewportRef = useRef(viewport);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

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
    (nextNodes: CanvasBoardNode[], nextStrokes: CanvasStroke[]) => {
      const snap = {
        nodes: structuredClone(nextNodes),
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
        const res = await fetch(`/api/projects/${projectId}/canvas`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { board?: ProjectCanvasBoardData };
        if (cancelled || !data.board) return;
        const loadedNodes = data.board.nodes ?? [];
        const loadedStrokes = data.board.strokes ?? [];
        nodesRef.current = loadedNodes;
        strokesRef.current = loadedStrokes;
        setNodes(loadedNodes);
        setStrokes(loadedStrokes);
        if (data.board.viewport) {
          viewportRef.current = data.board.viewport;
          setViewport(data.board.viewport);
        }
        setLastSavedAt(data.board.updatedAt ?? null);
        setLastUpdatedByName(data.board.updatedByName ?? null);
        historyRef.current = [
          { nodes: structuredClone(loadedNodes), strokes: structuredClone(loadedStrokes) },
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
  }, [projectId, syncHistoryFlags]);

  const persistBoardNow = useCallback(
    async (
      nextNodes = nodesRef.current,
      nextStrokes = strokesRef.current,
      nextViewport = viewportRef.current
    ) => {
      if (!canEdit) return;
      setSaveState("saving");
      try {
        const res = await fetch(`/api/projects/${projectId}/canvas`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nodes: nextNodes,
            strokes: nextStrokes,
            viewport: nextViewport,
          }),
        });
        const data = (await res.json()) as { board?: ProjectCanvasBoardData; error?: string };
        if (!res.ok) {
          throw new Error(data.error || "Save failed");
        }
        setLastSavedAt(data.board?.updatedAt ?? new Date().toISOString());
        setLastUpdatedByName(data.board?.updatedByName ?? currentUserName);
        setSaveState("saved");
      } catch (err) {
        setSaveState("error");
        toast({
          title: "Canvas save error",
          description: err instanceof Error ? err.message : "Could not save board",
          variant: "warning",
        });
      }
    },
    [canEdit, currentUserName, projectId, toast]
  );

  const scheduleAutoSave = useCallback(() => {
    if (!canEdit || !initializedRef.current) return;
    setSaveState("saving");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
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
      recordHistory = true
    ) => {
      nodesRef.current = nextNodes;
      strokesRef.current = nextStrokes;
      setNodes(nextNodes);
      setStrokes(nextStrokes);
      if (recordHistory) pushHistory(nextNodes, nextStrokes);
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
    const nextStrokes = structuredClone(snap.strokes);
    nodesRef.current = nextNodes;
    strokesRef.current = nextStrokes;
    setNodes(nextNodes);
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
    const nextStrokes = structuredClone(snap.strokes);
    nodesRef.current = nextNodes;
    strokesRef.current = nextStrokes;
    setNodes(nextNodes);
    setStrokes(nextStrokes);
    syncHistoryFlags();
    scheduleAutoSave();
  }, [canEdit, scheduleAutoSave, syncHistoryFlags]);

  const deleteSelectedNode = useCallback(() => {
    if (!canEdit || selectedNodeIds.length === 0) return;
    const toDelete = new Set(selectedNodeIds);
    const next = nodesRef.current.filter((n) => !toDelete.has(n.id));
    setSelectedNodeIds([]);
    applyUpdate(next, strokesRef.current, true);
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
      x: Math.max(20, Math.min(BOARD_WIDTH - cfg.w - 20, Math.round(x - cfg.w / 2))),
      y: Math.max(20, Math.min(BOARD_HEIGHT - cfg.h - 20, Math.round(y - cfg.h / 2))),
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
      const rect = boardRef.current?.getBoundingClientRect();
      const vp = viewportRef.current;
      const nextX = rect
        ? clampViewportX(active.startVx + dx, vp.zoom, rect.width)
        : active.startVx + dx;
      const nextY = rect
        ? clampViewportY(active.startVy + dy, vp.zoom, rect.height)
        : active.startVy + dy;
      const nextVp = { ...vp, x: nextX, y: nextY };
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
              x: Math.max(0, Math.min(BOARD_WIDTH - n.width, Math.round(active.origX + dx))),
              y: Math.max(0, Math.min(BOARD_HEIGHT - n.height, Math.round(active.origY + dy))),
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
              width: Math.max(140, Math.min(1200, Math.round(active.origW + dx))),
              height: Math.max(64, Math.min(1000, Math.round(active.origH + dy))),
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
      const nextZoom = Math.min(1.85, Math.max(0.45, Math.round((vp.zoom + delta) * 100) / 100));
      let nextVp: CanvasViewport;
      if (!rect || focalClientX === undefined || focalClientY === undefined) {
        nextVp = { ...vp, zoom: nextZoom };
      } else {
        const rx = focalClientX - rect.left;
        const ry = focalClientY - rect.top;
        const scale = nextZoom / vp.zoom;
        nextVp = {
          zoom: nextZoom,
          x: clampViewportX(rx - (rx - vp.x) * scale, nextZoom, rect.width),
          y: clampViewportY(ry - (ry - vp.y) * scale, nextZoom, rect.height),
        };
      }
      viewportRef.current = nextVp;
      setViewport(nextVp);
    },
    []
  );

  // Non-passive wheel & touchmove lock inside canvas so only the canvas pans/zooms (never outer page)
  useEffect(() => {
    const el = boardRef.current;
    if (!el || collapsed) return;

    function onNativeWheel(e: WheelEvent) {
      if ((e.target as HTMLElement | null)?.closest("[data-agent-panel]")) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey) {
        const delta = e.deltaY < 0 ? 0.1 : -0.1;
        adjustZoom(delta, e.clientX, e.clientY);
        return;
      }
      const rect = el!.getBoundingClientRect();
      const vp = viewportRef.current;
      const nextVp: CanvasViewport = {
        ...vp,
        x: clampViewportX(vp.x - e.deltaX, vp.zoom, rect.width),
        y: clampViewportY(vp.y - e.deltaY, vp.zoom, rect.height),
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

  const handlePromptAgentClick = useCallback(() => {
    setControlsOpen(false);
    setCollapsed(false);
    if (!agentOpen) {
      setAgentOpen(true);
      setAgentMinimized(false);
    } else if (agentMinimized) {
      setAgentMinimized(false);
    } else {
      setAgentOpen(false);
    }
  }, [agentMinimized, agentOpen]);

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
        ? Math.max(
            60,
            Math.min(
              BOARD_WIDTH - w - 60,
              (-viewportRef.current.x + rect.width * 0.22) / viewportRef.current.zoom
            )
          )
        : 120;
      const viewCy = rect
        ? Math.max(
            60,
            Math.min(
              BOARD_HEIGHT - h - 60,
              (-viewportRef.current.y + rect.height * 0.18) / viewportRef.current.zoom
            )
          )
        : 100;

      let targetX = Math.round(viewCx);
      let targetY = Math.round(viewCy);

      if (overlaps(targetX, targetY)) {
        let found = false;
        for (let gy = 48; gy <= BOARD_HEIGHT - h - 40 && !found; gy += h + gap) {
          for (let gx = 48; gx <= BOARD_WIDTH - w - 40 && !found; gx += w + gap) {
            if (!overlaps(gx, gy)) {
              targetX = gx;
              targetY = gy;
              found = true;
            }
          }
        }
        if (!found) {
          const offset = (existing.length % 6) * 28;
          targetX = Math.min(BOARD_WIDTH - w - 30, 120 + offset);
          targetY = Math.min(BOARD_HEIGHT - h - 30, 120 + offset);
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
    <motion.section
      data-canvas-surface="true"
      initial={fullscreen ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "relative border border-[#592CE5]/20 bg-surface/94 shadow-[0_20px_54px_-18px_rgba(62,52,111,0.18)] ring-1 ring-inset ring-white/70 backdrop-blur-2xl transition-all dark:border-[#EADFFF]/15 dark:bg-[#151122]/96 dark:ring-white/10 dark:shadow-black/65",
        fullscreen
          ? "fixed inset-0 z-[100] flex flex-col rounded-none p-3 sm:p-4"
          : "z-20 mb-5 rounded-[24px]"
      )}
    >
      {/* Top Studio Specular Hairline */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-10 top-0 z-20 h-px bg-gradient-to-r from-transparent via-[#592CE5]/45 to-transparent dark:via-[#EADFFF]/35"
      />

      {/* Minimal Header Bar (Single Button in Embedded Mode; Full Studio Toolbar Visible in Fullscreen) */}
      <div
        className={cn(
          "relative z-30 flex flex-wrap items-center justify-between gap-2.5 border-b border-border/70 bg-gradient-to-r from-surface/95 via-surface/85 to-[#EADFFF]/20 px-4 py-2.5 sm:px-5 dark:from-[#151122] dark:via-[#19142B] dark:to-[#24182D]/60",
          fullscreen ? "rounded-2xl border" : "rounded-t-[24px]"
        )}
      >
        {/* Title Area — Hover-only live summary & last editor */}
        <div
          className="relative flex cursor-default items-center gap-2.5"
          onMouseEnter={() => setHoveredHeader(true)}
          onMouseLeave={() => setHoveredHeader(false)}
        >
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
              onClick={() => setViewport({ x: -40, y: -30, zoom: 1 })}
              title="Reset View"
              className="h-8 rounded-xl border border-border/70 px-2 font-mono text-[10.5px] font-semibold text-foreground hover:bg-muted"
            >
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
              onClick={handlePromptAgentClick}
              title="Open Prompt Agent — context-aware AI creative assistant"
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold shadow-sm transition-all cursor-pointer",
                agentOpen && !agentMinimized
                  ? "border-[#592CE5] bg-[#592CE5] text-white shadow-[#592CE5]/30"
                  : "border-[#592CE5]/35 bg-gradient-to-r from-[#592CE5] to-[#7448F7] text-white hover:brightness-110"
              )}
            >
              <Sparkles className="h-3 w-3" />
              <span>Prompt Agent</span>
              {agentMessages.length > 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#D5FA73]" />
              )}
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
          /* EMBEDDED MODE: TOOLS & DETAILS + PROMPT AGENT */
          <div className="flex items-center gap-2">
            {/* Compact Sparkle Prompt Agent Trigger */}
            <div
              className="relative"
              onMouseEnter={() => setAgentHovered(true)}
              onMouseLeave={() => setAgentHovered(false)}
            >
              <button
                type="button"
                onClick={handlePromptAgentClick}
                aria-expanded={agentOpen && !agentMinimized}
                aria-label="Prompt Agent"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-all cursor-pointer",
                  agentOpen && !agentMinimized
                    ? "border-[#592CE5] bg-[#592CE5] text-white shadow-md shadow-[#592CE5]/35 ring-2 ring-[#592CE5]/25"
                    : "border-[#592CE5]/40 bg-gradient-to-r from-[#592CE5] to-[#7044F5] text-white shadow-[#592CE5]/20 hover:brightness-110"
                )}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Prompt Agent</span>
                {agentMessages.length > 0 && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[#D5FA73]"
                    aria-hidden
                  />
                )}
              </button>

              <AnimatePresence>
                {agentHovered && !(agentOpen && !agentMinimized) && (
                  <motion.div
                    initial={{ opacity: 0, y: 4, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.96 }}
                    transition={{ duration: 0.14 }}
                    className="pointer-events-none absolute right-0 top-full z-50 mt-2 w-56 rounded-xl border border-border/90 bg-surface/98 px-3 py-2 text-[11px] text-muted-foreground shadow-lg backdrop-blur-xl dark:border-[#EADFFF]/18 dark:bg-[#171324]/98"
                  >
                    <p className="font-semibold text-foreground">AI Prompt Agent</p>
                    <p className="mt-0.5 leading-snug">
                      Generate ideas, storyboards &amp; production prompts from this canvas.
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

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
                            applyUpdate([], [], true);
                          }
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/70 px-2 text-[10.5px] font-medium text-rose-500 hover:bg-rose-500/10"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Clear
                      </button>
                    )}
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
              style={{ touchAction: "none", overscrollBehavior: "contain" }}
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

              {/* Transformed Artboard */}
              <div
                style={{
                  width: BOARD_WIDTH,
                  height: BOARD_HEIGHT,
                  transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
                  transformOrigin: "0 0",
                  backgroundImage:
                    "radial-gradient(circle, rgba(89, 44, 229, 0.16) 1.2px, transparent 1.2px)",
                  backgroundSize: "24px 24px",
                }}
                className="relative"
              >
                <svg
                  width={BOARD_WIDTH}
                  height={BOARD_HEIGHT}
                  viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`}
                  className="pointer-events-none absolute inset-0 z-10"
                >
                  <defs>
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

                {nodes.map((node) => {
                  const selected = selectedNodeIds.includes(node.id);
                  const isHovered = hoveredNodeId === node.id;
                  const isFrame = node.kind === "frame";
                  const isText = node.kind === "text";
                  const isImage = node.kind === "image";
                  const isIdea = node.kind === "idea";

                  return (
                    <div
                      key={node.id}
                      data-canvas-node="true"
                      onMouseEnter={() => setHoveredNodeId(node.id)}
                      onMouseLeave={() =>
                        setHoveredNodeId((prev) => (prev === node.id ? null : prev))
                      }
                      onPointerDown={(e) => {
                        if (tool === "eraser" && canEdit) {
                          e.stopPropagation();
                          applyUpdate(
                            nodesRef.current.filter((n) => n.id !== node.id),
                            strokesRef.current,
                            true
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
                        canEdit && tool === "select" ? "cursor-grab active:cursor-grabbing" : ""
                      )}
                    >
                      {/* Hover-Only Attribution Pill (Who Created / Edited This Card) */}
                      <AnimatePresence>
                        {isHovered && node.createdByName && (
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

                      {/* Floating Selection Bar */}
                      {selected && canEdit && (
                        <div className="absolute -top-9 right-0 flex items-center gap-1 rounded-full border border-border bg-surface/96 px-2.5 py-1 shadow-lg backdrop-blur-xl dark:bg-[#171324]/96">
                          {node.kind === "sticky" &&
                            CARD_SWATCHES.slice(0, 5).map((sw) => (
                              <button
                                key={sw.value}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateNodeField(node.id, { color: sw.value }, true);
                                }}
                                className="h-3.5 w-3.5 rounded-full border border-black/15"
                                style={{ backgroundColor: sw.value }}
                              />
                            ))}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteSelectedNode();
                            }}
                            className="ml-1 text-rose-500 hover:text-rose-600"
                            title="Delete Item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      {isFrame && (
                        <div className="flex items-center justify-between gap-2">
                          <input
                            value={node.title ?? ""}
                            readOnly={!canEdit}
                            placeholder="Zone title..."
                            onChange={(e) => updateNodeField(node.id, { title: e.target.value })}
                            onBlur={() => pushHistory(nodesRef.current, strokesRef.current)}
                            className="w-full bg-transparent font-heading text-xs font-bold uppercase tracking-wider text-[#3E346F] outline-none dark:text-[#EADFFF]"
                          />
                        </div>
                      )}

                      {isIdea && (
                        <div className="mb-2 flex items-center justify-between gap-2 border-b border-border/60 pb-1.5">
                          {node.isAiGenerated && (
                            <span
                              title="Generated by Prompt Agent"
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
                            onBlur={() => pushHistory(nodesRef.current, strokesRef.current)}
                            className="min-w-0 flex-1 bg-transparent font-heading text-xs font-bold text-foreground outline-none"
                          />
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
                    </div>
                  );
                })}
              </div>

              {/* Floating Prompt Agent Panel over Right Side of Canvas */}
              <PromptAgentPanel
                projectId={projectId}
                open={agentOpen}
                minimized={agentMinimized}
                onMinimize={() => setAgentMinimized(true)}
                onRestore={() => setAgentMinimized(false)}
                onClose={() => {
                  setAgentOpen(false);
                  setAgentMinimized(false);
                }}
                nodes={nodes}
                strokes={strokes}
                selectedNodeIds={selectedNodeIds}
                imageAttachmentCount={imageAttachmentCount}
                messages={agentMessages}
                setMessages={setAgentMessages}
                contextMode={agentContextMode}
                setContextMode={setAgentContextMode}
                targetTool={agentTargetTool}
                setTargetTool={setAgentTargetTool}
                onAddToCanvas={handleAgentAddToCanvas}
                onSaveAsProductionPrompt={onSaveAsProductionPrompt}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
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
