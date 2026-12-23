"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Check,
  Copy,
  FilePlus2,
  Loader2,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { SafeMarkdown } from "@/components/ai/SafeMarkdown";
import { copyToClipboard, cn } from "@/lib/utils";
import {
  CanvasBoardNode,
  CanvasStroke,
  PromptAgentAction,
  PromptAgentContextMode,
  PromptAgentContextSummary,
  PromptAgentResponseMeta,
} from "@/types/domain";

export interface AgentChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  action?: PromptAgentAction;
  contextMode?: PromptAgentContextMode;
  targetTool?: string;
  metadata?: PromptAgentResponseMeta;
  isStreaming?: boolean;
  error?: string;
}

export interface ProductionPromptDraftPayload {
  title: string;
  tool: string;
  model: string;
  promptText: string;
}

interface PromptAgentPanelProps {
  projectId: string;
  open: boolean;
  minimized: boolean;
  onMinimize: () => void;
  onRestore: () => void;
  onClose: () => void;
  nodes: CanvasBoardNode[];
  strokes: CanvasStroke[];
  selectedNodeIds: string[];
  imageAttachmentCount: number;
  messages: AgentChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<AgentChatMessage[]>>;
  contextMode: PromptAgentContextMode;
  setContextMode: (mode: PromptAgentContextMode) => void;
  targetTool: string;
  setTargetTool: (tool: string) => void;
  onAddToCanvas: (payload: {
    title: string;
    text: string;
    referencedNodeIds?: string[];
  }) => void;
  onSaveAsProductionPrompt?: (draft: ProductionPromptDraftPayload) => void;
}

const QUICK_ACTIONS: Array<{ id: PromptAgentAction; label: string }> = [
  { id: "generate_ideas", label: "Generate Ideas" },
  { id: "image_prompt", label: "Image Prompt" },
  { id: "video_prompt", label: "Video Prompt" },
  { id: "storyboard", label: "Storyboard" },
  { id: "website_prompt", label: "Website Prompt" },
  { id: "campaign_strategy", label: "Campaign Strategy" },
  { id: "improve_prompt", label: "Improve Prompt" },
  { id: "analyze_canvas", label: "Analyze Canvas" },
];

const AGENT_TARGET_TOOLS = [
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
  onMinimize,
  onRestore,
  onClose,
  nodes,
  strokes,
  selectedNodeIds,
  imageAttachmentCount,
  messages,
  setMessages,
  contextMode,
  setContextMode,
  targetTool,
  setTargetTool,
  onAddToCanvas,
  onSaveAsProductionPrompt,
}: PromptAgentPanelProps) {
  const reducedMotion = useReducedMotion();
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [latestSummary, setLatestSummary] = useState<PromptAgentContextSummary | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current && open && !minimized) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open, minimized]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  function stopGeneration() {
    abortRef.current?.abort();
    abortRef.current = null;
    inFlightRef.current = false;
    setStreaming(false);
    setMessages((prev) =>
      prev.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m))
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
      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId(),
          role: "model",
          text: "",
          error:
            "Selected Nodes mode is active, but no canvas cards are selected yet. Select a card on the canvas or switch context to Entire Canvas.",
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

    if (opts.replaceMessageId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, text: "", error: undefined, isStreaming: true, metadata: undefined }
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
      };
      const assistantPlaceholder: AgentChatMessage = {
        id: assistantId,
        role: "model",
        text: "",
        action: opts.action,
        targetTool,
        isStreaming: true,
      };
      setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
      setInput("");
    }

    const controller = new AbortController();
    abortRef.current = controller;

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
            strokes,
          },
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
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, isStreaming: false, error: errText } : m
          )
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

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
              type: "meta" | "replace" | "done" | "error" | "aborted";
              text?: string;
              error?: string;
              contextSummary?: PromptAgentContextSummary;
              metadata?: PromptAgentResponseMeta;
            };
            if (evt.type === "meta" && evt.contextSummary) {
              setLatestSummary(evt.contextSummary);
            } else if (evt.type === "replace" && typeof evt.text === "string") {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, text: evt.text ?? "" } : m))
              );
            } else if (evt.type === "done") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        text: evt.text ?? m.text,
                        metadata: evt.metadata,
                        isStreaming: false,
                      }
                    : m
                )
              );
              if (evt.metadata?.contextSummary) {
                setLatestSummary(evt.metadata.contextSummary);
              }
            } else if (evt.type === "error") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        isStreaming: false,
                        error: evt.error || "Generation failed",
                      }
                    : m
                )
              );
            } else if (evt.type === "aborted") {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, isStreaming: false } : m))
              );
            }
          } catch {
            // Skip malformed NDJSON chunk
          }
        }
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  isStreaming: false,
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
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, isStreaming: false } : m))
      );
    }
  }

  function handleRegenerate(assistantMsg: AgentChatMessage) {
    const idx = messages.findIndex((m) => m.id === assistantMsg.id);
    if (idx < 0) return;
    // Find nearest preceding user message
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

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          data-agent-panel="true"
          data-canvas-chrome="true"
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          initial={reducedMotion ? false : { opacity: 0, x: 18, scale: 0.97 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={reducedMotion ? undefined : { opacity: 0, x: 18, scale: 0.97 }}
          transition={{ type: "spring", stiffness: 280, damping: 28 }}
          className={cn(
            "absolute right-3 z-40 flex flex-col overflow-hidden rounded-3xl border border-[#592CE5]/30 bg-surface/95 shadow-[0_24px_60px_-14px_rgba(36,24,45,0.32)] ring-1 ring-inset ring-white/75 backdrop-blur-2xl dark:border-[#EADFFF]/20 dark:bg-[#171324]/96 dark:ring-white/10",
            minimized
              ? "top-3 w-72"
              : "top-3 bottom-3 w-[calc(100%-1.5rem)] sm:w-[400px] md:w-[420px]"
          )}
        >
          {/* Floating Panel Header */}
          <div className="flex items-center justify-between gap-2 border-b border-border/75 bg-gradient-to-r from-[#EADFFF]/55 via-surface/80 to-surface/90 px-3.5 py-2.5 dark:from-[#3E346F]/45 dark:via-[#1B162C]/90 dark:to-[#171324]/95">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#592CE5] text-white shadow-xs shadow-[#592CE5]/35">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <div>
                <h3 className="font-heading text-xs font-bold tracking-tight text-foreground">
                  Prompt Agent
                </h3>
                <p className="text-[10px] text-muted-foreground">
                  {activeNodeCount} nodes · {activeAttachmentCount} refs
                  {latestSummary && latestSummary.analyzedImageCount > 0
                    ? ` · ${latestSummary.analyzedImageCount} inline img`
                    : ""}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {minimized ? (
                <button
                  type="button"
                  onClick={onRestore}
                  title="Expand Prompt Agent"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onMinimize}
                  title="Minimize (keep conversation)"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                title="Close Prompt Agent"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-rose-500/12 hover:text-rose-500 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {!minimized && (
            <>
              {/* Context Mode + Tool Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/25 px-3.5 py-2 text-[11px]">
                <div className="inline-flex rounded-full border border-border/80 bg-surface p-0.5 dark:bg-[#141020]">
                  <button
                    type="button"
                    onClick={() => setContextMode("entire_canvas")}
                    className={cn(
                      "rounded-full px-2.5 py-0.5 font-medium transition-all cursor-pointer",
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
                      "rounded-full px-2.5 py-0.5 font-medium transition-all cursor-pointer",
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
                  className="h-7 rounded-full border border-border/80 bg-surface px-2.5 text-[11px] font-medium text-foreground outline-none focus:border-[#592CE5] dark:bg-[#141020]"
                >
                  {AGENT_TARGET_TOOLS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              {/* Quick Actions */}
              <div className="flex flex-wrap gap-1 border-b border-border/60 px-3.5 py-2">
                {QUICK_ACTIONS.map((qa) => (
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
                    className="rounded-full border border-[#592CE5]/25 bg-[#EADFFF]/45 px-2.5 py-1 text-[10.5px] font-semibold text-[#3E346F] transition-all hover:border-[#592CE5] hover:bg-[#592CE5] hover:text-white disabled:opacity-45 cursor-pointer dark:border-[#EADFFF]/15 dark:bg-[#3E346F]/45 dark:text-[#EADFFF] dark:hover:bg-[#592CE5]"
                  >
                    {qa.label}
                  </button>
                ))}
              </div>

              {/* Conversational Stream Feed */}
              <div
                ref={scrollRef}
                className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3 text-xs"
              >
                {messages.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#592CE5]/25 bg-[#EADFFF]/20 p-4 text-center dark:border-[#EADFFF]/15 dark:bg-[#3E346F]/20">
                    <Sparkles className="mx-auto mb-1.5 h-5 w-5 text-[#592CE5] dark:text-[#EADFFF]" />
                    <p className="font-heading text-xs font-bold text-foreground">
                      DATAI2I Creative Prompt Agent
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                      Reads your canvas notes, arrows, zones, pinned images, and client brief to
                      generate creative concepts, storyboards, and production-ready prompts.
                    </p>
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
                        <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-[#3E346F] px-3 py-2 text-[11.5px] text-white shadow-xs dark:bg-[#592CE5]">
                          {msg.text}
                        </div>
                      ) : (
                        <div className="w-full rounded-2xl border border-border/80 bg-surface/95 p-3 shadow-xs dark:border-[#EADFFF]/12 dark:bg-[#141020]/95">
                          {msg.error ? (
                            <p className="text-[11.5px] font-medium text-rose-500">{msg.error}</p>
                          ) : editingId === msg.id ? (
                            <div className="space-y-2">
                              <textarea
                                rows={6}
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                className="w-full rounded-xl border border-border bg-background p-2 text-[11.5px] text-foreground outline-none focus:border-[#592CE5]"
                              />
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="rounded-lg border border-border px-2.5 py-1 text-[10.5px] font-medium hover:bg-muted"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMessages((prev) =>
                                      prev.map((m) =>
                                        m.id === msg.id ? { ...m, text: editingText } : m
                                      )
                                    );
                                    setEditingId(null);
                                  }}
                                  className="rounded-lg bg-[#592CE5] px-2.5 py-1 text-[10.5px] font-semibold text-white"
                                >
                                  Apply Edit
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              {msg.text ? (
                                <SafeMarkdown content={msg.text} />
                              ) : msg.isStreaming ? (
                                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#592CE5]" />
                                  Analyzing canvas &amp; crafting response...
                                </div>
                              ) : null}

                              {msg.isStreaming && msg.text && (
                                <span className="mt-1 inline-block h-3 w-1.5 animate-pulse rounded-sm bg-[#592CE5]" />
                              )}

                              {!msg.isStreaming && msg.text && (
                                <div className="mt-2.5 flex flex-wrap items-center gap-1 border-t border-border/60 pt-2">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const ok = await copyToClipboard(msg.text);
                                      if (ok) {
                                        setCopiedId(msg.id);
                                        setTimeout(() => setCopiedId(null), 1400);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-border/70 px-2 py-1 text-[10px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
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
                                    className="inline-flex items-center gap-1 rounded-lg border border-border/70 px-2 py-1 text-[10px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                                  >
                                    <Pencil className="h-3 w-3" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={streaming}
                                    onClick={() => handleRegenerate(msg)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-border/70 px-2 py-1 text-[10px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 cursor-pointer"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    <span>Regenerate</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onAddToCanvas({
                                        title:
                                          msg.metadata?.suggestedTitle ||
                                          ACTION_TITLE(msg.action),
                                        text: msg.text,
                                        referencedNodeIds: msg.metadata?.referencedNodeIds,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#592CE5]/35 bg-[#EADFFF]/55 px-2 py-1 text-[10px] font-semibold text-[#3E346F] hover:bg-[#592CE5] hover:text-white cursor-pointer dark:border-[#EADFFF]/20 dark:bg-[#3E346F]/60 dark:text-[#EADFFF]"
                                  >
                                    <Plus className="h-3 w-3" />
                                    <span>Add to Canvas</span>
                                  </button>
                                  {onSaveAsProductionPrompt && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSaveAsProductionPrompt({
                                          title:
                                            msg.metadata?.suggestedTitle ||
                                            ACTION_TITLE(msg.action),
                                          tool: msg.metadata?.suggestedTool || msg.targetTool || targetTool,
                                          model: msg.metadata?.suggestedModel || "",
                                          promptText: msg.text,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg border border-[#95C91A]/50 bg-[#D5FA73]/30 px-2 py-1 text-[10px] font-semibold text-[#15121F] hover:bg-[#D5FA73] cursor-pointer dark:text-[#D5FA73] dark:hover:text-[#15121F]"
                                    >
                                      <FilePlus2 className="h-3 w-3" />
                                      <span>Save as Production Prompt</span>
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

              {/* Conversational Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAgentRequest({ promptText: input, action: "custom" });
                }}
                className="border-t border-border/70 bg-surface/90 p-2.5 dark:bg-[#141020]/90"
              >
                <div className="flex items-end gap-1.5 rounded-2xl border border-border/90 bg-background px-2.5 py-1.5 focus-within:border-[#592CE5]">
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
                    placeholder="Ask Prompt Agent, refine concepts, or specify duration/tone..."
                    className="max-h-24 flex-1 resize-none bg-transparent text-[11.5px] text-foreground outline-none placeholder:text-muted-foreground"
                  />
                  {streaming ? (
                    <button
                      type="button"
                      onClick={stopGeneration}
                      title="Stop Generation"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-500 text-white shadow-xs hover:bg-rose-600 cursor-pointer"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!input.trim()}
                      title="Send"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#592CE5] text-white shadow-xs hover:bg-[#4820C2] disabled:opacity-40 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </form>
            </>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

function ACTION_TITLE(action?: PromptAgentAction): string {
  const match = QUICK_ACTIONS.find((q) => q.id === action);
  return match ? `${match.label} Concept` : "AI Concept";
}
