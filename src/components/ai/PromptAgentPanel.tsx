"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Clapperboard,
  Compass,
  Copy,
  FilePlus2,
  Film,
  Globe,
  GripVertical,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  Minus,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  ScanSearch,
  Send,
  Sparkles,
  Square,
  Users,
  Wand2,
  Workflow,
  X,
  XCircle,
} from "lucide-react";
import { SafeMarkdown } from "@/components/ai/SafeMarkdown";
import type { CanvasGenerationProgressState } from "@/components/ai/CanvasVoiceAssistant";
import { copyToClipboard, cn } from "@/lib/utils";
import {
  AiProposedCanvasPlan,
  CanvasBoardNode,
  CanvasEdge,
  CanvasStroke,
  PersistedAgentMessage,
  PromptAgentAction,
  PromptAgentContextMode,
  PromptAgentContextSummary,
  PromptAgentResponseMeta,
} from "@/types/domain";

const emptySubscribe = () => () => {};

export type AgentChatMessage = PersistedAgentMessage & {
  isStreaming?: boolean;
  liveStage?: string;
};

export interface ProductionPromptDraftPayload {
  title: string;
  tool: string;
  model: string;
  promptText: string;
}

export interface PromptAttachmentRef {
  id: string;
  name: string;
  url?: string;
  excerpt?: string;
}

interface PromptAgentPanelProps {
  projectId: string;
  open: boolean;
  minimized: boolean;
  anchorPosition?: { top: number; left: number } | null;
  canEdit: boolean;
  onMinimize: () => void;
  onClose: () => void;
  nodes: CanvasBoardNode[];
  edges: CanvasEdge[];
  strokes: CanvasStroke[];
  selectedNodeIds: string[];
  availableAttachments: PromptAttachmentRef[];
  imageAttachmentCount: number;
  messages: AgentChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<AgentChatMessage[]>>;
  onPersistMessages?: (next: AgentChatMessage[]) => void;
  contextMode: PromptAgentContextMode;
  setContextMode: (mode: PromptAgentContextMode) => void;
  targetTool: string;
  setTargetTool: (tool: string) => void;
  onAddToCanvas: (payload: {
    title: string;
    text: string;
    referencedNodeIds?: string[];
  }) => void;
  onApplyCanvasPlan: (
    messageId: string,
    plan: AiProposedCanvasPlan,
    allowDestructive: boolean
  ) => void;
  onRejectCanvasPlan: (messageId: string) => void;
  onSaveAsProductionPrompt?: (draft: ProductionPromptDraftPayload) => void;
  onGenerationStateChange?: (state: CanvasGenerationProgressState | null) => void;
  savedSourceIds?: string[];
  onSaveConcept?: (payload: {
    sourceNodeId: string;
    title: string;
    summary: string;
    category: string;
    nodes: CanvasBoardNode[];
    edges: CanvasEdge[];
  }) => void;
}

const QUICK_ACTIONS: Array<{
  id: PromptAgentAction;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: "plan_workflow", label: "Plan Workflow", icon: <Workflow className="h-3 w-3" /> },
  { id: "generate_ideas", label: "Generate Ideas", icon: <Lightbulb className="h-3 w-3" /> },
  { id: "storyboard", label: "Storyboard", icon: <Clapperboard className="h-3 w-3" /> },
  { id: "video_prompt", label: "Video Prompt", icon: <Film className="h-3 w-3" /> },
  { id: "image_prompt", label: "Image Prompt", icon: <ImageIcon className="h-3 w-3" /> },
  { id: "campaign_strategy", label: "Strategy", icon: <Compass className="h-3 w-3" /> },
  { id: "website_prompt", label: "Website Prompt", icon: <Globe className="h-3 w-3" /> },
  { id: "improve_prompt", label: "Improve", icon: <Wand2 className="h-3 w-3" /> },
  { id: "analyze_canvas", label: "Analyze", icon: <ScanSearch className="h-3 w-3" /> },
];

const SUGGESTED_PLANNING_PROMPTS = [
  "Build a complete creative workflow & storyboard for this project",
  "Add 3 more creative concepts connected to our objective",
  "Identify missing steps in this workflow and suggest tools",
  "Create Version 2 without modifying Version 1",
];

export const AGENT_TARGET_TOOLS = [
  "Gemini",
  "Google Flow",
  "Veo",
  "ChatGPT",
  "Grok",
  "Figma",
  "Antigravity",
];

function nextMsgId() {
  return `pam_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function PromptAgentPanel({
  projectId,
  open,
  minimized,
  anchorPosition,
  canEdit,
  onMinimize,
  onClose,
  nodes,
  edges,
  strokes,
  selectedNodeIds,
  availableAttachments,
  imageAttachmentCount,
  messages,
  setMessages,
  onPersistMessages,
  contextMode,
  setContextMode,
  targetTool,
  setTargetTool,
  onAddToCanvas,
  onApplyCanvasPlan,
  onRejectCanvasPlan,
  onSaveAsProductionPrompt,
  onGenerationStateChange,
  savedSourceIds = [],
  onSaveConcept,
}: PromptAgentPanelProps) {
  const reducedMotion = useReducedMotion();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [panelWidth, setPanelWidth] = useState(440);
  const [attachPickerOpen, setAttachPickerOpen] = useState(false);
  const [selectedAttachments, setSelectedAttachments] = useState<PromptAttachmentRef[]>([]);
  const [destructiveConfirmMap, setDestructiveConfirmMap] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [latestSummary, setLatestSummary] = useState<PromptAgentContextSummary | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const resizeDragRef = useRef<{ startX: number; startW: number } | null>(null);

  const isVisible = open && !minimized;

  useEffect(() => {
    if (scrollRef.current && isVisible) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isVisible]);

  useEffect(() => {
    const onChatOpened = () => {
      if (open && !minimized && typeof window !== "undefined" && window.innerWidth < 1024) {
        onMinimize();
      }
    };
    window.addEventListener("datastudio:chat-opened", onChatOpened);
    return () => window.removeEventListener("datastudio:chat-opened", onChatOpened);
  }, [open, minimized, onMinimize]);

  useEffect(() => {
    function onPointerMove(e: PointerEvent) {
      if (!resizeDragRef.current) return;
      const dx = e.clientX - resizeDragRef.current.startX;
      setPanelWidth(Math.min(680, Math.max(360, resizeDragRef.current.startW + dx)));
    }
    function onPointerUp() {
      resizeDragRef.current = null;
    }
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  function commitMessages(updater: (prev: AgentChatMessage[]) => AgentChatMessage[]) {
    setMessages((prev) => {
      const next = updater(prev);
      if (onPersistMessages) {
        onPersistMessages(next);
      }
      return next;
    });
  }

  function stopGeneration() {
    abortRef.current?.abort();
    abortRef.current = null;
    inFlightRef.current = false;
    setStreaming(false);
    onGenerationStateChange?.(null);
    commitMessages((prev) =>
      prev.map((m) =>
        m.isStreaming ? { ...m, isStreaming: false, liveStage: undefined } : m
      )
    );
  }

  async function runAgentRequest(opts: {
    promptText: string;
    action: PromptAgentAction;
    replaceMessageId?: string;
    historyOverride?: AgentChatMessage[];
  }) {
    if (inFlightRef.current) return;
    const trimmed = opts.promptText.trim();
    if (!trimmed && opts.action === "custom") return;

    if (contextMode === "selected_nodes" && selectedNodeIds.length === 0) {
      commitMessages((prev) => [
        ...prev,
        {
          id: nextMsgId(),
          role: "model",
          text: "",
          error:
            "Selected Nodes mode is active, but no canvas nodes are selected yet. Select nodes on the canvas or switch to Entire Canvas.",
          createdAt: new Date().toISOString(),
        },
      ]);
      return;
    }

    inFlightRef.current = true;
    setStreaming(true);

    const historySource = opts.historyOverride ?? messages;
    const historyTurns = historySource
      .filter((m) => !m.error && m.text.trim())
      .slice(-12)
      .map((m) => ({ role: m.role, text: m.text }));

    const userDisplay =
      trimmed ||
      QUICK_ACTIONS.find((a) => a.id === opts.action)?.label ||
      "Analyze Canvas";

    const assistantId = opts.replaceMessageId ?? nextMsgId();
    const nowIso = new Date().toISOString();

    if (opts.replaceMessageId) {
      commitMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                text: "",
                error: undefined,
                proposedPlan: null,
                isStreaming: true,
                liveStage: "Understanding your request",
                metadata: undefined,
              }
            : m
        )
      );
    } else {
      const userMsg: AgentChatMessage = {
        id: nextMsgId(),
        role: "user",
        text: userDisplay,
        action: opts.action,
        contextMode,
        targetTool,
        attachmentNames:
          selectedAttachments.length > 0
            ? selectedAttachments.map((a) => a.name)
            : undefined,
        createdAt: nowIso,
      };
      const assistantPlaceholder: AgentChatMessage = {
        id: assistantId,
        role: "model",
        text: "",
        action: opts.action,
        targetTool,
        isStreaming: true,
        liveStage: "Understanding your request",
        createdAt: nowIso,
      };
      commitMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
      setInput("");
    }

    const controller = new AbortController();
    abortRef.current = controller;
    onGenerationStateChange?.({
      active: true,
      stage: "Understanding your request",
      source: "agent",
      charsReceived: 0,
      onStop: () => stopGeneration(),
    });

    try {
      const res = await fetch(`/api/projects/${projectId}/prompt-agent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          message: trimmed,
          action: opts.action,
          contextMode,
          selectedNodeIds,
          canvasSnapshot: {
            nodes,
            edges,
            strokes,
          },
          attachments: selectedAttachments.map((a) => ({
            name: a.name,
            url: a.url,
            excerpt: a.excerpt,
          })),
          history: historyTurns,
          targetTool,
        }),
      });

      if (!res.ok || !res.body) {
        let errText = "Prompt Agent request failed.";
        try {
          const j = (await res.json()) as { error?: string };
          if (j.error) errText = j.error;
        } catch {
          // ignore non-json
        }
        commitMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, isStreaming: false, liveStage: undefined, error: errText }
              : m
          )
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let receivedTerminal = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const evt = JSON.parse(line) as {
              type: "ping" | "stage" | "meta" | "replace" | "done" | "error" | "aborted";
              stage?: string;
              text?: string;
              error?: string;
              contextSummary?: PromptAgentContextSummary;
              metadata?: PromptAgentResponseMeta;
              proposedPlan?: AiProposedCanvasPlan | null;
            };
            if (evt.type === "ping") {
              continue;
            } else if (evt.type === "stage" && evt.stage) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, liveStage: evt.stage } : m
                )
              );
              onGenerationStateChange?.({
                active: true,
                stage: evt.stage,
                source: "agent",
                onStop: () => stopGeneration(),
              });
            } else if (evt.type === "meta" && evt.contextSummary) {
              setLatestSummary(evt.contextSummary);
            } else if (evt.type === "replace" && typeof evt.text === "string") {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, text: evt.text ?? "" } : m))
              );
            } else if (evt.type === "done") {
              receivedTerminal = true;
              commitMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        text: evt.text ?? m.text,
                        metadata: evt.metadata,
                        proposedPlan: evt.proposedPlan ?? null,
                        isStreaming: false,
                        liveStage: undefined,
                      }
                    : m
                )
              );
              if (evt.metadata?.contextSummary) {
                setLatestSummary(evt.metadata.contextSummary);
              }
            } else if (evt.type === "error") {
              receivedTerminal = true;
              commitMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        isStreaming: false,
                        liveStage: undefined,
                        error: evt.error || "Generation failed",
                      }
                    : m
                )
              );
            } else if (evt.type === "aborted") {
              receivedTerminal = true;
              commitMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, isStreaming: false, liveStage: undefined }
                    : m
                )
              );
            }
          } catch {
            // Skip malformed NDJSON chunk
          }
        }
      }
      if (!receivedTerminal && !controller.signal.aborted) {
        commitMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  isStreaming: false,
                  liveStage: undefined,
                  error:
                    "Stream connection ended unexpectedly before completion. Click Regenerate to retry.",
                }
              : m
          )
        );
      }
      setSelectedAttachments([]);
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        commitMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  isStreaming: false,
                  liveStage: undefined,
                  error: "Network error contacting Prompt Agent.",
                }
              : m
          )
        );
      }
    } finally {
      inFlightRef.current = false;
      abortRef.current = null;
      setStreaming(false);
      onGenerationStateChange?.(null);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, isStreaming: false, liveStage: undefined }
            : m
        )
      );
    }
  }

  function handleRegenerate(assistantMsg: AgentChatMessage) {
    const idx = messages.findIndex((m) => m.id === assistantMsg.id);
    if (idx < 0) return;
    let userMsg: AgentChatMessage | null = null;
    let userIdx = -1;
    for (let i = idx - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        userMsg = messages[i];
        userIdx = i;
        break;
      }
    }
    const action = assistantMsg.action ?? userMsg?.action ?? "custom";
    const promptText = userMsg?.text ?? "";
    const priorHistory = userIdx > 0 ? messages.slice(0, userIdx) : [];
    void runAgentRequest({
      promptText,
      action,
      replaceMessageId: assistantMsg.id,
      historyOverride: priorHistory,
    });
  }

  const activeNodeCount =
    contextMode === "selected_nodes" ? selectedNodeIds.length : nodes.length;
  const activeAttachmentCount =
    contextMode === "selected_nodes"
      ? nodes.filter((n) => selectedNodeIds.includes(n.id) && n.kind === "image").length
      : imageAttachmentCount + nodes.filter((n) => n.kind === "image").length;

  const hasConversation = messages.length > 0;

  if (!isHydrated) return null;

  const anchorLeft = anchorPosition?.left ?? 20;
  const anchorTop = anchorPosition?.top ?? 80;

  return createPortal(
    <div
      data-agent-panel="true"
      data-canvas-chrome="true"
      style={{
        pointerEvents: "auto",
        left: anchorLeft,
        top: anchorTop,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed z-[118] flex flex-col items-start"
    >
      {/* Floating Tall Resizable Planning Agent Panel Anchored to Top-Left Button */}
      <AnimatePresence>
        {isVisible && (
          <motion.aside
            key={`prompt-agent-${projectId}`}
            initial={reducedMotion ? false : { opacity: 0, x: -14, y: -8, scale: 0.94 }}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, x: -14, y: -8, scale: 0.94 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            style={{
              transformOrigin: "top left",
              width: `min(calc(100vw - ${Math.min(anchorLeft + 16, 48)}px), ${panelWidth}px)`,
              height: `min(760px, calc(100vh - ${Math.max(24, anchorTop + 16)}px))`,
            }}
            className="relative flex min-h-[380px] flex-col overflow-hidden rounded-[26px] border border-[#592CE5]/35 bg-surface/97 shadow-2xl shadow-[#24182D]/25 ring-1 ring-inset ring-white/55 backdrop-blur-2xl dark:border-[#EADFFF]/20 dark:bg-[#171324]/97 dark:shadow-black/80 dark:ring-white/10"
          >
            {/* Right-Edge Drag Resize Handle */}
            <div
              onPointerDown={(e) => {
                e.preventDefault();
                resizeDragRef.current = { startX: e.clientX, startW: panelWidth };
              }}
              title="Drag to resize width"
              className="group absolute bottom-12 right-0 top-12 z-20 hidden w-2.5 cursor-ew-resize items-center justify-center sm:flex"
            >
              <span className="flex h-8 w-2 items-center justify-center rounded-full bg-[#592CE5]/20 opacity-0 transition-opacity group-hover:opacity-100 dark:bg-[#EADFFF]/25">
                <GripVertical className="h-3 w-3 text-[#592CE5] dark:text-[#EADFFF]" />
              </span>
            </div>

            {/* Header Matching DATAI2I Studio Brand Palette */}
            <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-gradient-to-r from-[#592CE5] via-[#4621B8] to-[#24182D] px-4 py-3 text-white">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15">
                  <Sparkles className="h-4 w-4 text-[#D5FA73]" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate font-heading text-sm font-bold leading-tight">
                      Creative Planning Agent
                    </p>
                    {streaming && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#D5FA73]/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#D5FA73]">
                        <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
                        Live
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[10px] text-white/80">
                    {activeNodeCount} nodes · {edges.length} links · {activeAttachmentCount} refs
                    {latestSummary && latestSummary.analyzedImageCount > 0
                      ? ` · ${latestSummary.analyzedImageCount} img`
                      : ""}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {messages.length > 0 && !streaming && (
                  <button
                    type="button"
                    onClick={() => commitMessages(() => [])}
                    title="Clear conversation history"
                    className="rounded-full px-2 py-1 text-[10px] font-semibold text-white/75 transition-colors hover:bg-white/15 hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={onMinimize}
                  title="Minimize (keep conversation)"
                  aria-label="Minimize prompt agent"
                  className="rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white cursor-pointer"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  title="Close Prompt Agent"
                  aria-label="Close prompt agent"
                  className="rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Context Scope + Target Tool Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-4 py-2 text-[11px]">
              <div className="inline-flex rounded-full border border-border/80 bg-surface p-0.5 dark:bg-[#130F1F]">
                <button
                  type="button"
                  onClick={() => setContextMode("entire_canvas")}
                  className={cn(
                    "cursor-pointer rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold transition-all",
                    contextMode === "entire_canvas"
                      ? "bg-[#592CE5] text-white shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Entire Canvas
                </button>
                <button
                  type="button"
                  onClick={() => setContextMode("selected_nodes")}
                  className={cn(
                    "cursor-pointer rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold transition-all",
                    contextMode === "selected_nodes"
                      ? "bg-[#592CE5] text-white shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Selected ({selectedNodeIds.length})
                </button>
              </div>

              <select
                aria-label="Target production tool"
                value={targetTool}
                onChange={(e) => setTargetTool(e.target.value)}
                className="h-7 cursor-pointer rounded-full border border-border/80 bg-surface px-2.5 text-[11px] font-semibold text-foreground outline-none focus:border-[#592CE5] dark:bg-[#130F1F]"
              >
                {AGENT_TARGET_TOOLS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            {/* Compact Workflow & Creative Action Pills */}
            <div className="flex flex-wrap gap-1 border-b border-border/60 px-3.5 py-2">
              {QUICK_ACTIONS.map((qa) => {
                const isPlan = qa.id === "plan_workflow";
                return (
                  <button
                    key={qa.id}
                    type="button"
                    disabled={streaming}
                    onClick={() =>
                      void runAgentRequest({
                        promptText: input.trim(),
                        action: qa.id,
                      })
                    }
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-all disabled:opacity-45",
                      isPlan
                        ? "border-[#592CE5] bg-[#592CE5] text-white shadow-2xs hover:brightness-110"
                        : "border-border/75 bg-surface/85 text-[#24182D] hover:border-[#592CE5]/50 hover:bg-[#EADFFF]/65 dark:border-white/12 dark:bg-white/6 dark:text-[#EADFFF]"
                    )}
                  >
                    <span className={isPlan ? "text-[#D5FA73]" : "text-[#592CE5] dark:text-[#D5FA73]"}>
                      {qa.icon}
                    </span>
                    <span>{qa.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Conversation Stream */}
            <div
              ref={scrollRef}
              className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5 text-xs"
            >
              {!hasConversation ? (
                <div className="space-y-3 py-2">
                  <div className="rounded-2xl border border-[#592CE5]/20 bg-[#EADFFF]/25 p-4 text-center dark:border-[#EADFFF]/15 dark:bg-[#24182D]/60">
                    <Sparkles className="mx-auto mb-1.5 h-5 w-5 text-[#592CE5] dark:text-[#D5FA73]" />
                    <p className="font-heading text-xs font-bold text-foreground">
                      One Prompt. Complete Creative Workflow.
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                      Describe a campaign or workflow change—I generate linked objectives, concepts, storyboards, prompts, tasks &amp; review gates as editable draft nodes.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Try asking
                    </p>
                    {SUGGESTED_PLANNING_PROMPTS.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        disabled={streaming}
                        onClick={() =>
                          void runAgentRequest({ promptText: sp, action: "plan_workflow" })
                        }
                        className="block w-full cursor-pointer rounded-xl border border-border/75 bg-surface/85 px-3 py-2 text-left text-[11px] font-medium text-foreground transition-colors hover:border-[#592CE5]/50 hover:bg-[#592CE5]/6 dark:bg-[#141020]/90"
                      >
                        &ldquo;{sp}&rdquo;
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={cn(
                      "flex flex-col gap-1.5",
                      msg.role === "user" ? "items-end" : "items-start"
                    )}
                  >
                    {msg.role === "user" ? (
                      <div className="max-w-[90%] space-y-1 rounded-2xl rounded-br-sm bg-gradient-to-br from-[#592CE5] to-[#3E346F] px-3.5 py-2 text-[11.5px] font-medium text-white shadow-xs">
                        <p>{msg.text}</p>
                        {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {msg.attachmentNames.map((n) => (
                              <span
                                key={n}
                                className="rounded-full bg-white/15 px-2 py-0.5 text-[9.5px]"
                              >
                                {n}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div
                        className={cn(
                          "w-full space-y-2.5 rounded-2xl border bg-surface/95 p-3.5 shadow-xs transition-all dark:bg-[#141020]/95",
                          msg.isStreaming
                            ? "border-[#592CE5]/50 ring-1 ring-[#592CE5]/20 dark:border-[#D5FA73]/35"
                            : "border-border/80 dark:border-[#EADFFF]/12"
                        )}
                      >
                        {/* Real-Time Server Generation Stage */}
                        {msg.isStreaming && msg.liveStage && (
                          <div className="flex items-center gap-2 rounded-xl border border-[#592CE5]/20 bg-[#EADFFF]/35 px-2.5 py-1.5 text-[10.5px] font-semibold text-[#592CE5] dark:border-[#EADFFF]/15 dark:bg-[#24182D] dark:text-[#D5FA73]">
                            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                            <span>{msg.liveStage}...</span>
                          </div>
                        )}

                        {msg.error ? (
                          <div className="space-y-2">
                            <p className="text-[11.5px] font-medium text-rose-500">{msg.error}</p>
                            <button
                              type="button"
                              disabled={streaming}
                              onClick={() => handleRegenerate(msg)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[10.5px] font-semibold text-foreground hover:bg-muted"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Retry
                            </button>
                          </div>
                        ) : editingId === msg.id ? (
                          <div className="space-y-2">
                            <textarea
                              rows={6}
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                              className="w-full rounded-xl border border-border bg-background p-2.5 text-[11.5px] text-foreground outline-none focus:border-[#592CE5]"
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="cursor-pointer rounded-lg border border-border px-2.5 py-1 text-[10.5px] font-medium hover:bg-muted"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  commitMessages((prev) =>
                                    prev.map((m) =>
                                      m.id === msg.id ? { ...m, text: editingText } : m
                                    )
                                  );
                                  setEditingId(null);
                                }}
                                className="cursor-pointer rounded-lg bg-[#592CE5] px-2.5 py-1 text-[10.5px] font-semibold text-white"
                              >
                                Apply Edit
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            {msg.text && <SafeMarkdown content={msg.text} />}
                            {msg.isStreaming && msg.text && (
                              <span className="inline-block h-3 w-1.5 animate-pulse rounded-sm bg-[#592CE5]" />
                            )}

                            {/* Human-in-the-Loop Proposed Canvas Workflow Draft Plan */}
                            {!msg.isStreaming && msg.proposedPlan && (
                              <div className="space-y-2.5 rounded-2xl border border-[#592CE5]/30 bg-gradient-to-br from-[#EADFFF]/40 via-surface to-[#D5FA73]/12 p-3 dark:border-[#EADFFF]/20 dark:from-[#24182D]/85 dark:via-[#171324] dark:to-[#1F2516]">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div>
                                    <p className="flex items-center gap-1.5 font-heading text-[11.5px] font-bold text-foreground">
                                      <Workflow className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
                                      Canvas Workflow Draft
                                    </p>
                                    <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                                      {msg.proposedPlan.summary}
                                    </p>
                                  </div>
                                  {msg.proposedPlan.appliedAt ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-[#D5FA73] px-2.5 py-0.5 text-[10px] font-bold text-[#15121F]">
                                      <CheckCircle2 className="h-3 w-3 text-emerald-700" />
                                      Applied
                                    </span>
                                  ) : msg.proposedPlan.rejectedAt ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                      <XCircle className="h-3 w-3" />
                                      Rejected
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-[#592CE5]/12 px-2 py-0.5 text-[10px] font-semibold text-[#592CE5] dark:bg-[#592CE5]/35 dark:text-[#EADFFF]">
                                      {msg.proposedPlan.operations.length} ops ready
                                    </span>
                                  )}
                                </div>

                                {/* Compact Operation Breakdown Chips */}
                                <div className="flex flex-wrap gap-1 text-[10px]">
                                  {(() => {
                                    const ops = msg.proposedPlan.operations;
                                    const creates = ops.filter((o) => o.op === "CREATE_NODE").length;
                                    const updates = ops.filter((o) =>
                                      o.op === "UPDATE_NODE" ||
                                      o.op === "EXPAND_NODE" ||
                                      o.op === "REGENERATE_NODE"
                                    ).length;
                                    const connects = ops.filter((o) => o.op === "CONNECT_NODES").length;
                                    const deletes = ops.filter((o) => o.op === "DELETE_NODE").length;
                                    const versions = ops.filter((o) => o.op === "CREATE_VERSION").length;
                                    return (
                                      <>
                                        {creates > 0 && (
                                          <span className="rounded-full border border-[#592CE5]/25 bg-white/80 px-2 py-0.5 font-semibold text-[#3E346F] dark:bg-white/10 dark:text-[#EADFFF]">
                                            +{creates} nodes
                                          </span>
                                        )}
                                        {updates > 0 && (
                                          <span className="rounded-full border border-border bg-white/80 px-2 py-0.5 font-semibold text-foreground dark:bg-white/10">
                                            ~{updates} edits
                                          </span>
                                        )}
                                        {connects > 0 && (
                                          <span className="rounded-full border border-border bg-white/80 px-2 py-0.5 font-semibold text-foreground dark:bg-white/10">
                                            {connects} links
                                          </span>
                                        )}
                                        {versions > 0 && (
                                          <span className="rounded-full border border-[#95C91A]/40 bg-[#D5FA73]/30 px-2 py-0.5 font-semibold text-[#15121F] dark:text-[#D5FA73]">
                                            New Version Snapshot
                                          </span>
                                        )}
                                        {deletes > 0 && (
                                          <span className="rounded-full border border-[#FF867F]/50 bg-[#FF867F]/15 px-2 py-0.5 font-semibold text-rose-700 dark:text-[#FF867F]">
                                            -{deletes} delete
                                          </span>
                                        )}
                                      </>
                                    );
                                  })()}
                                </div>

                                {/* Team Role Recommendations (Advisory Only — Never Auto-Assigned) */}
                                {msg.proposedPlan.recommendedTeamRoles &&
                                  msg.proposedPlan.recommendedTeamRoles.length > 0 && (
                                    <div className="rounded-xl border border-border/70 bg-surface/85 p-2 text-[10.5px] dark:bg-[#141020]/80">
                                      <p className="flex items-center gap-1 font-semibold text-foreground">
                                        <Users className="h-3 w-3 text-[#592CE5] dark:text-[#D5FA73]" />
                                        Suggested Studio Roles (Manual Assignment Only)
                                      </p>
                                      <ul className="mt-1 space-y-0.5 text-muted-foreground">
                                        {msg.proposedPlan.recommendedTeamRoles.map((r, rIdx) => (
                                          <li key={`${r.roleLabel}-${rIdx}`}>
                                            <strong className="text-foreground">
                                              {r.roleLabel}
                                              {r.suggestedMemberName ? ` (${r.suggestedMemberName})` : ""}
                                            </strong>
                                            {r.reason ? ` — ${r.reason}` : ""}
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}

                                {msg.proposedPlan.missingInfoQuestions &&
                                  msg.proposedPlan.missingInfoQuestions.length > 0 && (
                                    <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-2 text-[10.5px] text-amber-900 dark:text-amber-200">
                                      <p className="font-semibold">Clarifying Questions:</p>
                                      <ul className="mt-0.5 list-disc pl-4">
                                        {msg.proposedPlan.missingInfoQuestions.map((q, qIdx) => (
                                          <li key={qIdx}>{q}</li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}

                                {/* Destructive Confirmation Guard */}
                                {!msg.proposedPlan.appliedAt &&
                                  !msg.proposedPlan.rejectedAt &&
                                  msg.proposedPlan.hasDestructiveOps && (
                                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#FF867F]/50 bg-[#FF867F]/12 p-2 text-[10.5px] font-medium text-rose-700 dark:text-[#FF867F]">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(destructiveConfirmMap[msg.id])}
                                        onChange={(e) =>
                                          setDestructiveConfirmMap((prev) => ({
                                            ...prev,
                                            [msg.id]: e.target.checked,
                                          }))
                                        }
                                      />
                                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                      <span>Confirm destructive node/link removal</span>
                                    </label>
                                  )}

                                {/* Apply / Reject / Regenerate Controls */}
                                {!msg.proposedPlan.appliedAt && !msg.proposedPlan.rejectedAt && (
                                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    <button
                                      type="button"
                                      disabled={
                                        !canEdit ||
                                        (msg.proposedPlan.hasDestructiveOps &&
                                          !destructiveConfirmMap[msg.id])
                                      }
                                      onClick={() =>
                                        onApplyCanvasPlan(
                                          msg.id,
                                          msg.proposedPlan!,
                                          Boolean(destructiveConfirmMap[msg.id])
                                        )
                                      }
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#592CE5] px-3 py-1.5 text-[10.5px] font-bold text-white shadow-xs transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                                    >
                                      <CheckCircle2 className="h-3 w-3 text-[#D5FA73]" />
                                      <span>Apply to Canvas</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onRejectCanvasPlan(msg.id)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1.5 text-[10.5px] font-semibold text-foreground hover:bg-muted"
                                    >
                                      <XCircle className="h-3 w-3" />
                                      <span>Reject</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={streaming}
                                      onClick={() => handleRegenerate(msg)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1.5 text-[10.5px] font-semibold text-foreground hover:bg-muted disabled:opacity-45"
                                    >
                                      <RotateCcw className="h-3 w-3" />
                                      <span>Regenerate</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Standard Response Actions */}
                            {!msg.isStreaming && msg.text && (
                              <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const ok = await copyToClipboard(msg.text);
                                    if (ok) {
                                      setCopiedId(msg.id);
                                      setTimeout(() => setCopiedId(null), 1400);
                                    }
                                  }}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border/75 px-2 py-1 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                >
                                  {copiedId === msg.id ? (
                                    <Check className="h-3 w-3 text-[#8EC316]" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                  <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(msg.id);
                                    setEditingText(msg.text);
                                  }}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border/75 px-2 py-1 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                >
                                  <Pencil className="h-3 w-3" />
                                  <span>Edit</span>
                                </button>
                                {!msg.proposedPlan && (
                                  <button
                                    type="button"
                                    disabled={streaming}
                                    onClick={() => handleRegenerate(msg)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border/75 px-2 py-1 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    <span>Regenerate</span>
                                  </button>
                                )}
                                {!msg.proposedPlan && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onAddToCanvas({
                                        title:
                                          msg.metadata?.suggestedTitle || ACTION_TITLE(msg.action),
                                        text: msg.text,
                                        referencedNodeIds: msg.metadata?.referencedNodeIds,
                                      })
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#592CE5]/35 bg-[#EADFFF]/55 px-2 py-1 text-[10px] font-semibold text-[#3E346F] transition-colors hover:bg-[#592CE5] hover:text-white dark:border-[#EADFFF]/20 dark:bg-[#3E346F]/60 dark:text-[#EADFFF]"
                                  >
                                    <Plus className="h-3 w-3" />
                                    <span>Add Card</span>
                                  </button>
                                )}
                                {onSaveConcept && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const title =
                                        msg.metadata?.suggestedTitle || ACTION_TITLE(msg.action);
                                      const planNodes: CanvasBoardNode[] = (
                                        msg.proposedPlan?.operations ?? []
                                      )
                                        .filter((o) => o.op === "CREATE_NODE")
                                        .map((o, idx) => ({
                                          id: o.tempId || `saved-${msg.id}-${idx}`,
                                          kind: o.kind ?? "idea",
                                          nodeRole: o.nodeRole ?? "idea",
                                          status: o.status ?? "draft",
                                          x: 96 + idx * 300,
                                          y: 120,
                                          width: 270,
                                          height: 190,
                                          title: o.title || title,
                                          text: o.text || msg.text,
                                          color: o.color || "#592CE5",
                                          tag: o.tag || "AI Concept",
                                          toolName: o.toolName || msg.targetTool,
                                          isAiGenerated: true,
                                        }));
                                      onSaveConcept({
                                        sourceNodeId: msg.id,
                                        title,
                                        summary: msg.proposedPlan?.summary || msg.text.slice(0, 240),
                                        category: msg.proposedPlan ? "Workflow Plan" : "AI Concept",
                                        nodes: planNodes,
                                        edges: [],
                                      });
                                    }}
                                    className={cn(
                                      "inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors",
                                      savedSourceIds.includes(msg.id)
                                        ? "border-[#8EC316]/60 bg-[#D5FA73] text-[#15121F]"
                                        : "border-[#592CE5]/35 bg-[#EADFFF]/40 text-[#3E346F] hover:bg-[#592CE5] hover:text-white dark:bg-[#3E346F]/60 dark:text-[#EADFFF]"
                                    )}
                                  >
                                    {savedSourceIds.includes(msg.id) ? (
                                      <BookmarkCheck className="h-3 w-3" />
                                    ) : (
                                      <Bookmark className="h-3 w-3" />
                                    )}
                                    <span>
                                      {savedSourceIds.includes(msg.id) ? "Saved" : "Save Concept"}
                                    </span>
                                  </button>
                                )}
                                {onSaveAsProductionPrompt && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onSaveAsProductionPrompt({
                                        title:
                                          msg.metadata?.suggestedTitle || ACTION_TITLE(msg.action),
                                        tool:
                                          msg.metadata?.suggestedTool || msg.targetTool || targetTool,
                                        model: msg.metadata?.suggestedModel || "",
                                        promptText: msg.text,
                                      })
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#95C91A]/50 bg-[#D5FA73]/30 px-2 py-1 text-[10px] font-semibold text-[#15121F] transition-colors hover:bg-[#D5FA73] dark:text-[#D5FA73] dark:hover:text-[#15121F]"
                                  >
                                    <FilePlus2 className="h-3 w-3" />
                                    <span>Save Prompt</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Prompt Input + Project File Attachments */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAgentRequest({ promptText: input, action: "custom" });
              }}
              className="relative border-t border-border/70 bg-surface/95 p-3 dark:bg-[#141020]/95"
            >
              {attachPickerOpen && (
                <div className="mb-2 max-h-36 space-y-1 overflow-y-auto rounded-2xl border border-border bg-background p-2 text-[11px] shadow-md">
                  <div className="flex items-center justify-between px-1 pb-1">
                    <span className="font-semibold text-foreground">
                      Attach Project References
                    </span>
                    <button
                      type="button"
                      onClick={() => setAttachPickerOpen(false)}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {availableAttachments.length === 0 ? (
                    <p className="px-1 py-1 text-muted-foreground">
                      No brand or reference images uploaded yet.
                    </p>
                  ) : (
                    availableAttachments.map((att) => {
                      const picked = selectedAttachments.some((s) => s.id === att.id);
                      return (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() =>
                            setSelectedAttachments((prev) =>
                              picked ? prev.filter((x) => x.id !== att.id) : [...prev, att]
                            )
                          }
                          className={cn(
                            "flex w-full cursor-pointer items-center justify-between rounded-xl px-2 py-1 text-left transition-colors",
                            picked
                              ? "bg-[#592CE5]/15 font-semibold text-[#592CE5] dark:text-[#D5FA73]"
                              : "hover:bg-muted"
                          )}
                        >
                          <span className="truncate">{att.name}</span>
                          {picked && <Check className="h-3 w-3 shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {selectedAttachments.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1">
                  {selectedAttachments.map((att) => (
                    <span
                      key={att.id}
                      className="inline-flex items-center gap-1 rounded-full bg-[#EADFFF]/75 px-2 py-0.5 text-[10px] font-semibold text-[#24182D] dark:bg-[#3E346F] dark:text-[#EADFFF]"
                    >
                      <Paperclip className="h-2.5 w-2.5" />
                      <span className="max-w-[140px] truncate">{att.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedAttachments((prev) => prev.filter((x) => x.id !== att.id))
                        }
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-end gap-1.5 rounded-2xl border border-border/90 bg-background px-2.5 py-2 focus-within:border-[#592CE5]">
                <button
                  type="button"
                  onClick={() => setAttachPickerOpen((v) => !v)}
                  title="Attach reference files"
                  className={cn(
                    "flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-colors",
                    attachPickerOpen || selectedAttachments.length > 0
                      ? "bg-[#592CE5]/15 text-[#592CE5] dark:text-[#D5FA73]"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Paperclip className="h-3.5 w-3.5" />
                </button>
                <textarea
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      if (!streaming && input.trim()) {
                        void runAgentRequest({ promptText: input, action: "custom" });
                      }
                    }
                  }}
                  placeholder="Describe workflow, edit a scene, expand storyboard, or organize canvas..."
                  className="max-h-24 flex-1 resize-none bg-transparent text-[11.5px] text-foreground outline-none placeholder:text-muted-foreground"
                />
                {streaming ? (
                  <button
                    type="button"
                    onClick={stopGeneration}
                    title="Stop Generation"
                    className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-rose-500 text-white shadow-xs hover:bg-rose-600"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    title="Send"
                    className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#592CE5] text-white shadow-xs transition-all hover:bg-[#4820C2] disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </form>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>,
    document.body
  );
}

function ACTION_TITLE(action?: PromptAgentAction): string {
  const match = QUICK_ACTIONS.find((q) => q.id === action);
  return match ? `${match.label} Concept` : "AI Concept";
}
