"use client";

import React, { useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Bookmark,
  Check,
  Copy,
  FilePlus2,
  Focus,
  GitBranch,
  Layers,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { copyToClipboard, cn, formatRelativeTime } from "@/lib/utils";
import { SavedConceptItem } from "@/types/domain";
import { ProductionPromptDraftPayload } from "@/components/ai/PromptAgentPanel";

const emptySubscribe = () => () => {};

interface SavedConceptsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  savedConcepts: SavedConceptItem[];
  canEdit: boolean;
  onFocusOrPlaceConcept: (concept: SavedConceptItem) => void;
  onDeleteConcept: (conceptId: string) => void;
  onSaveAsProductionPrompt?: (draft: ProductionPromptDraftPayload) => void;
}

export function SavedConceptsDrawer({
  open,
  onOpenChange,
  savedConcepts,
  canEdit,
  onFocusOrPlaceConcept,
  onDeleteConcept,
  onSaveAsProductionPrompt,
}: SavedConceptsDrawerProps) {
  const reducedMotion = useReducedMotion();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = savedConcepts.slice().reverse();
    if (!q) return sorted;
    return sorted.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.nodes.some(
          (n) =>
            (n.title ?? "").toLowerCase().includes(q) ||
            n.text.toLowerCase().includes(q)
        )
    );
  }, [query, savedConcepts]);

  const panelContent = (
    <AnimatePresence>
      {open && (
        <motion.aside
          key="saved-concepts-left-drawer"
          data-canvas-chrome="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -24, scale: 0.97 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -24, scale: 0.97 }}
          transition={{ type: "spring", stiffness: 360, damping: 30 }}
          className="fixed bottom-6 left-4 top-20 z-[125] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[26px] border border-[#592CE5]/30 bg-surface/96 shadow-[0_24px_60px_-14px_rgba(36,24,45,0.34)] ring-1 ring-inset ring-white/75 backdrop-blur-2xl dark:border-[#EADFFF]/20 dark:bg-[#171324]/96 dark:ring-white/10 dark:shadow-black/80"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-gradient-to-r from-[#24182D] via-[#3E346F] to-[#592CE5] px-4 py-3 text-white">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/15">
                <Bookmark className="h-4 w-4 text-[#D5FA73]" />
              </div>
              <div className="min-w-0">
                <p className="truncate font-heading text-xs font-bold leading-tight">
                  Saved Concepts
                </p>
                <p className="truncate text-[10px] text-white/80">
                  {savedConcepts.length}{" "}
                  {savedConcepts.length === 1 ? "concept" : "concepts"} bookmarked separately
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Close Saved Concepts"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Search when list grows */}
          {savedConcepts.length > 2 && (
            <div className="border-b border-border/60 px-3.5 py-2">
              <div className="flex items-center gap-2 rounded-full border border-border bg-background/90 px-3 py-1.5 text-xs">
                <Search className="h-3.5 w-3.5 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search saved concepts..."
                  className="w-full bg-transparent text-xs outline-none placeholder:text-muted-foreground"
                />
              </div>
            </div>
          )}

          {/* List */}
          <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5 text-xs">
            {filtered.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 px-4 py-8 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#592CE5]/25 bg-[#EADFFF]/40 dark:bg-[#24182D]">
                  <Bookmark className="h-5 w-5 text-[#592CE5] dark:text-[#D5FA73]" />
                </div>
                <p className="font-heading text-xs font-bold text-foreground">
                  {savedConcepts.length === 0
                    ? "No Saved Concepts Yet"
                    : "No Matching Concepts"}
                </p>
                <p className="max-w-[235px] text-[11px] leading-relaxed text-muted-foreground">
                  {savedConcepts.length === 0
                    ? "Click the Save button on any generated concept card, section, Voice result, or Prompt Agent output to bookmark it here."
                    : "Try clearing your search filter to view all saved concepts."}
                </p>
              </div>
            ) : (
              filtered.map((concept) => {
                const contentCards = concept.nodes.filter((n) => n.kind !== "frame");
                const combinedPrompt = contentCards
                  .map(
                    (n) =>
                      `${n.title ? `### ${n.title}\n` : ""}${n.text || ""}`.trim()
                  )
                  .filter(Boolean)
                  .join("\n\n") || concept.summary;

                return (
                  <div
                    key={concept.id}
                    className="space-y-2 rounded-2xl border border-border/80 bg-background/85 p-3 shadow-2xs transition-colors hover:border-[#592CE5]/45 dark:bg-[#1E1930]/85"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#EADFFF]/75 px-2 py-0.5 text-[9.5px] font-bold text-[#3E346F] dark:bg-[#592CE5]/30 dark:text-[#EADFFF]">
                          <Sparkles className="h-2.5 w-2.5 text-[#592CE5] dark:text-[#D5FA73]" />
                          {concept.category}
                        </span>
                        <h4 className="mt-1 truncate font-heading text-xs font-bold text-foreground">
                          {concept.title}
                        </h4>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => onDeleteConcept(concept.id)}
                          title="Remove from Saved Concepts"
                          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-rose-500/12 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {concept.summary && (
                      <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                        {concept.summary}
                      </p>
                    )}

                    {/* Mini preview pills of cards inside this concept */}
                    {contentCards.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {contentCards.slice(0, 4).map((card, i) => (
                          <span
                            key={card.id || i}
                            className="inline-flex max-w-[140px] truncate rounded-md border border-border/70 bg-surface px-1.5 py-0.5 text-[9.5px] font-medium text-foreground"
                          >
                            {card.title || card.tag || "Card"}
                          </span>
                        ))}
                        {contentCards.length > 4 && (
                          <span className="rounded-md bg-muted px-1.5 py-0.5 text-[9.5px] font-semibold text-muted-foreground">
                            +{contentCards.length - 4} more
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="h-3 w-3 text-[#592CE5] dark:text-[#D5FA73]" />
                        {contentCards.length || 1}{" "}
                        {(contentCards.length || 1) === 1 ? "card" : "cards"}
                        {concept.edges.length > 0 && (
                          <>
                            {" · "}
                            <GitBranch className="h-3 w-3" />
                            {concept.edges.length}
                          </>
                        )}
                      </span>
                      <span className="truncate">
                        {concept.savedByName} ·{" "}
                        {concept.savedAt ? formatRelativeTime(concept.savedAt) : "Saved"}
                      </span>
                    </div>

                    {/* Per-Concept Actions */}
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2">
                      <button
                        type="button"
                        onClick={() => onFocusOrPlaceConcept(concept)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#592CE5] px-2.5 py-1 text-[10px] font-bold text-white shadow-2xs hover:brightness-110"
                      >
                        <Focus className="h-3 w-3 text-[#D5FA73]" />
                        <span>Show / Place</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await copyToClipboard(
                            `${concept.title}\n\n${combinedPrompt}`
                          );
                          if (ok) {
                            setCopiedId(concept.id);
                            setTimeout(() => setCopiedId(null), 1400);
                          }
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[10px] font-semibold text-foreground hover:bg-muted"
                      >
                        {copiedId === concept.id ? (
                          <Check className="h-3 w-3 text-[#8EC316]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedId === concept.id ? "Copied" : "Copy"}</span>
                      </button>

                      {onSaveAsProductionPrompt && (
                        <button
                          type="button"
                          onClick={() =>
                            onSaveAsProductionPrompt({
                              title: concept.title.slice(0, 120),
                              tool:
                                contentCards.find((c) => c.toolName)?.toolName || "Gemini",
                              model: "Studio Canvas",
                              promptText: combinedPrompt,
                            })
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[10px] font-semibold text-foreground hover:bg-muted"
                        >
                          <FilePlus2 className="h-3 w-3 text-[#592CE5] dark:text-[#D5FA73]" />
                          <span>Production</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );

  if (!isHydrated) return null;
  return createPortal(panelContent, document.body);
}

interface LeftCanvasSavedTriggerProps {
  open: boolean;
  count: number;
  onClick: () => void;
}

export function LeftCanvasSavedTrigger({
  open,
  count,
  onClick,
}: LeftCanvasSavedTriggerProps) {
  return (
    <button
      type="button"
      data-canvas-chrome="true"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={open ? "Close Saved Concepts panel" : "Open Saved Concepts on left"}
      aria-expanded={open}
      className={cn(
        "absolute left-3 top-3 z-30 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold shadow-lg backdrop-blur-xl transition-all",
        open
          ? "border-[#592CE5] bg-[#592CE5] text-white ring-2 ring-[#D5FA73]/60"
          : "border-[#592CE5]/30 bg-surface/95 text-foreground hover:border-[#592CE5] hover:bg-[#EADFFF]/60 dark:border-[#EADFFF]/20 dark:bg-[#171324]/95 dark:hover:bg-[#24182D]"
      )}
    >
      <Bookmark
        className={cn(
          "h-3.5 w-3.5",
          open ? "fill-[#D5FA73] text-[#D5FA73]" : "text-[#592CE5] dark:text-[#D5FA73]"
        )}
      />
      <span>Saved Concepts</span>
      <span
        className={cn(
          "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9.5px] font-extrabold tabular-nums",
          open
            ? "bg-[#D5FA73] text-[#15121F]"
            : "bg-[#592CE5]/15 text-[#592CE5] dark:bg-[#592CE5]/35 dark:text-[#EADFFF]"
        )}
      >
        {count}
      </span>
    </button>
  );
}
