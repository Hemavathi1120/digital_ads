"use client";

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Keyboard,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Sparkles,
  Square,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AiProposedCanvasPlan,
  CanvasBoardNode,
  CanvasEdge,
  CanvasStroke,
  PromptAgentAction,
} from "@/types/domain";
import { AGENT_TARGET_TOOLS } from "@/components/ai/PromptAgentPanel";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type VoicePhase =
  | "idle"
  | "listening"
  | "confirming"
  | "generating"
  | "destructive_confirm"
  | "applied"
  | "error";

export interface CanvasGenerationProgressState {
  active: boolean;
  stage: string;
  source: "voice" | "agent";
  charsReceived?: number;
  onStop?: () => void;
}

interface CanvasVoiceAssistantProps {
  projectId: string;
  canEdit: boolean;
  fullscreen: boolean;
  nodes: CanvasBoardNode[];
  edges: CanvasEdge[];
  strokes: CanvasStroke[];
  selectedNodeIds: string[];
  targetTool: string;
  setTargetTool: (tool: string) => void;
  canUndo: boolean;
  onUndo: () => void;
  onGenerationStateChange: (state: CanvasGenerationProgressState | null) => void;
  onApplyVoicePlan: (
    plan: AiProposedCanvasPlan,
    meta: { transcript: string; summaryText: string; allowDestructive: boolean }
  ) => { createdCount: number; updatedCount: number; createdIds?: string[] };
  onSaveVoiceConcept?: (payload: {
    summary: string;
    transcript: string;
    nodeIds: string[];
  }) => void;
}

const VOICE_QUICK_ACTIONS: Array<{ id: PromptAgentAction; label: string }> = [
  { id: "plan_workflow", label: "Auto Workflow" },
  { id: "storyboard", label: "Storyboard" },
  { id: "generate_ideas", label: "Concepts" },
  { id: "custom", label: "Edit Existing" },
];

const emptySubscribe = () => () => {};

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function CanvasVoiceAssistant({
  projectId,
  canEdit,
  fullscreen,
  nodes,
  edges,
  strokes,
  selectedNodeIds,
  targetTool,
  setTargetTool,
  canUndo,
  onUndo,
  onGenerationStateChange,
  onApplyVoicePlan,
  onSaveVoiceConcept,
}: CanvasVoiceAssistantProps) {
  const reducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [inputMode, setInputMode] = useState<"voice" | "manual">("voice");
  const [transcript, setTranscript] = useState("");
  const [interimText, setInterimText] = useState("");
  const [voiceAction, setVoiceAction] = useState<PromptAgentAction>("plan_workflow");
  const [voiceSpeedMode, setVoiceSpeedMode] = useState<"muse" | "qwen">("muse");
  const speechSupported = useSyncExternalStore(
    emptySubscribe,
    () => Boolean(getSpeechRecognitionCtor()),
    () => true
  );
  const [micWarning, setMicWarning] = useState<string | null>(null);
  const [liveStage, setLiveStage] = useState("Understanding your request");
  const [streamPreview, setStreamPreview] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [voiceSpeakEnabled, setVoiceSpeakEnabled] = useState(true);
  const [pendingDestructivePlan, setPendingDestructivePlan] = useState<{
    plan: AiProposedCanvasPlan;
    summaryText: string;
  } | null>(null);
  const [lastResultInfo, setLastResultInfo] = useState<{
    createdCount: number;
    updatedCount: number;
    summary: string;
    nodeIds: string[];
    saved?: boolean;
  } | null>(null);
  const [audioLevels, setAudioLevels] = useState<number[]>([0.2, 0.35, 0.5, 0.35, 0.2]);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const phaseRef = useRef<VoicePhase>(phase);
  const transcriptRef = useRef(transcript);
  const manualTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevels([0.2, 0.35, 0.5, 0.35, 0.2]);
  }, []);

  const stopSpeechRecognition = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
      recognitionRef.current = null;
    }
    stopAudioMeter();
  }, [stopAudioMeter]);

  useEffect(() => {
    return () => {
      stopSpeechRecognition();
      abortRef.current?.abort();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopSpeechRecognition]);

  const speakFeedback = useCallback(
    (text: string) => {
      if (
        !voiceSpeakEnabled ||
        typeof window === "undefined" ||
        !("speechSynthesis" in window)
      ) {
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(text);
        utt.rate = 1.05;
        utt.pitch = 1.02;
        window.speechSynthesis.speak(utt);
      } catch {
        // ignore speech synthesis restrictions
      }
    },
    [voiceSpeakEnabled]
  );

  const startAudioMeter = useCallback(async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof AudioContext === "undefined"
    ) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!audioCtxRef.current) return;
        analyser.getByteFrequencyData(data);
        const buckets = [2, 5, 9, 13, 17].map((idx) => {
          const val = (data[idx] ?? 0) / 255;
          return Math.min(1, Math.max(0.18, val * 1.35));
        });
        setAudioLevels(buckets);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Visual fallback remains active even if audio analyser isn't granted
    }
  }, []);

  const stopListeningToConfirm = useCallback(() => {
    stopSpeechRecognition();
    const combined = `${transcriptRef.current} ${interimText}`.trim();
    setTranscript(combined);
    setInterimText("");
    setPhase("confirming");
  }, [interimText, stopSpeechRecognition]);

  const startListening = useCallback(() => {
    if (!canEdit) return;
    setOpen(true);
    setInputMode("voice");
    setMicWarning(null);
    setErrorMsg(null);
    setPendingDestructivePlan(null);
    setLastResultInfo(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicWarning(
        "Voice recognition is unavailable in this browser. Type your request below and confirm to auto-generate."
      );
      setPhase("confirming");
      return;
    }

    stopSpeechRecognition();
    setTranscript("");
    setInterimText("");
    // Default smartly to Edit Existing when nodes already exist and user wants changes, or Auto Workflow on fresh boards
    setVoiceAction(nodes.length === 0 ? "plan_workflow" : voiceAction);
    setPhase("listening");

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";

      let finalAccum = "";

      rec.onresult = (ev) => {
        let interim = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          const textPiece = res?.[0]?.transcript ?? "";
          if (res.isFinal) {
            finalAccum = `${finalAccum} ${textPiece}`.trim();
          } else {
            interim += textPiece;
          }
        }
        setTranscript(finalAccum);
        setInterimText(interim.trim());
      };

      rec.onerror = (ev) => {
        const code = ev?.error || "mic_error";
        if (code === "not-allowed" || code === "service-not-allowed") {
          setMicWarning(
            "Microphone access was blocked (or requires HTTPS). Type or paste your prompt below to continue."
          );
          stopSpeechRecognition();
          setPhase("confirming");
        } else if (code === "no-speech") {
          setMicWarning("No speech detected yet — tap the mic again or type your prompt.");
        } else {
          setMicWarning(`Voice input note (${code}). You can also type or edit below.`);
        }
      };

      rec.onend = () => {
        stopAudioMeter();
        recognitionRef.current = null;
        if (phaseRef.current === "listening") {
          setInterimText((currInterim) => {
            if (currInterim.trim()) {
              setTranscript((prev) => `${prev} ${currInterim}`.trim());
            }
            return "";
          });
          setPhase("confirming");
        }
      };

      recognitionRef.current = rec;
      rec.start();
      void startAudioMeter();
    } catch {
      setMicWarning("Could not start microphone capture. Type your prompt below and confirm.");
      setPhase("confirming");
    }
  }, [canEdit, nodes.length, startAudioMeter, stopAudioMeter, stopSpeechRecognition, voiceAction]);

  const switchToManual = useCallback(
    (clearExisting = false) => {
      stopSpeechRecognition();
      setInputMode("manual");
      setMicWarning(null);
      setErrorMsg(null);
      setPendingDestructivePlan(null);
      setLastResultInfo(null);
      if (clearExisting) {
        setTranscript("");
        setInterimText("");
      } else if (interimText.trim()) {
        setTranscript((prev) => `${prev} ${interimText}`.trim());
        setInterimText("");
      }
      setPhase("confirming");
      requestAnimationFrame(() => manualTextareaRef.current?.focus());
    },
    [interimText, stopSpeechRecognition]
  );

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    onGenerationStateChange(null);
    setPhase("confirming");
  }, [onGenerationStateChange]);

  const runConfirmedGeneration = useCallback(async () => {
    const promptText = `${transcript} ${interimText}`.trim();
    if (!promptText || !canEdit) return;

    stopSpeechRecognition();
    setTranscript(promptText);
    setInterimText("");
    setErrorMsg(null);
    setMicWarning(null);
    setStreamPreview("");
    setPendingDestructivePlan(null);
    setLiveStage("Understanding your request");
    setPhase("generating");

    const controller = new AbortController();
    abortRef.current = controller;

    onGenerationStateChange({
      active: true,
      stage: "Understanding your request",
      source: "voice",
      charsReceived: 0,
      onStop: () => {
        controller.abort();
        onGenerationStateChange(null);
        setPhase("confirming");
      },
    });

    try {
      const effectiveAction: PromptAgentAction =
        voiceAction === "custom" && nodes.length === 0 ? "plan_workflow" : voiceAction;

      const res = await fetch(`/api/projects/${projectId}/prompt-agent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          message: promptText,
          action: effectiveAction,
          contextMode: selectedNodeIds.length > 0 ? "selected_nodes" : "entire_canvas",
          selectedNodeIds,
          canvasSnapshot: { nodes, edges, strokes },
          targetTool,
          preferredProvider: voiceSpeedMode,
        }),
      });

      if (!res.ok || !res.body) {
        let errText = "Voice generation request failed.";
        try {
          const j = (await res.json()) as { error?: string };
          if (j.error) errText = j.error;
        } catch {
          // ignore
        }
        setErrorMsg(errText);
        setPhase("error");
        onGenerationStateChange(null);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let donePlan: AiProposedCanvasPlan | null = null;
      let doneText = "";
      let streamErr: string | null = null;
      let receivedDone = false;
      let currentStage = "Understanding your request";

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
              proposedPlan?: AiProposedCanvasPlan | null;
            };
            if (evt.type === "ping") {
              continue;
            } else if (evt.type === "stage" && evt.stage) {
              currentStage = evt.stage;
              setLiveStage(evt.stage);
              onGenerationStateChange({
                active: true,
                stage: evt.stage,
                source: "voice",
                charsReceived: doneText.length,
                onStop: () => {
                  controller.abort();
                  onGenerationStateChange(null);
                  setPhase("confirming");
                },
              });
            } else if (evt.type === "replace" && typeof evt.text === "string") {
              doneText = evt.text;
              setStreamPreview(evt.text);
              onGenerationStateChange({
                active: true,
                stage: currentStage,
                source: "voice",
                charsReceived: evt.text.length,
                onStop: () => {
                  controller.abort();
                  onGenerationStateChange(null);
                  setPhase("confirming");
                },
              });
            } else if (evt.type === "done") {
              receivedDone = true;
              doneText = evt.text ?? doneText;
              donePlan = evt.proposedPlan ?? null;
            } else if (evt.type === "error" && evt.error) {
              receivedDone = true;
              streamErr = evt.error;
            } else if (evt.type === "aborted") {
              receivedDone = true;
              streamErr = "Generation stopped before completion. Tap Retry to run again.";
            }
          } catch {
            // ignore partial line
          }
        }
      }

      onGenerationStateChange(null);

      if (streamErr) {
        setErrorMsg(streamErr);
        setPhase("error");
        return;
      }

      if (!receivedDone) {
        setErrorMsg(
          "Stream connection ended unexpectedly before completion. Tap Retry to generate again."
        );
        setPhase("error");
        return;
      }

      if (!donePlan || donePlan.operations.length === 0) {
        setStreamPreview(doneText);
        setErrorMsg(
          "The AI replied without canvas operations. Try selecting Auto Workflow and confirming again."
        );
        setPhase("error");
        return;
      }

      if (donePlan.hasDestructiveOps) {
        setPendingDestructivePlan({ plan: donePlan, summaryText: doneText });
        setPhase("destructive_confirm");
        speakFeedback("This update removes existing canvas items. Please confirm to apply.");
        return;
      }

      const applied = onApplyVoicePlan(donePlan, {
        transcript: promptText,
        summaryText: doneText,
        allowDestructive: false,
      });

      setLastResultInfo({
        createdCount: applied.createdCount,
        updatedCount: applied.updatedCount,
        summary: donePlan.summary,
        nodeIds: applied.createdIds ?? [],
        saved: false,
      });
      setPhase("applied");
      speakFeedback(
        `Canvas generated. Added ${applied.createdCount} workflow nodes.`
      );
    } catch (err) {
      onGenerationStateChange(null);
      if (controller.signal.aborted) {
        setPhase("confirming");
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : "Voice workflow generation failed.");
      setPhase("error");
    } finally {
      abortRef.current = null;
    }
  }, [
    canEdit,
    edges,
    interimText,
    nodes,
    onApplyVoicePlan,
    onGenerationStateChange,
    projectId,
    selectedNodeIds,
    speakFeedback,
    stopSpeechRecognition,
    strokes,
    targetTool,
    transcript,
    voiceAction,
    voiceSpeedMode,
  ]);

  if (!canEdit) return null;

  const isListening = phase === "listening";
  const isGenerating = phase === "generating";

  return (
    <div
      data-canvas-chrome="true"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        "absolute z-40 flex flex-col items-end",
        fullscreen ? "bottom-4 right-20" : "bottom-3 right-3"
      )}
    >
      {/* Floating Voice Studio Panel (Anchored above bottom-right Voice Orb) */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="voice-assistant-panel"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            style={{ transformOrigin: "bottom right" }}
            className="mb-3 w-[calc(100vw-2.5rem)] max-w-[355px] overflow-hidden rounded-[24px] border border-[#592CE5]/30 bg-surface/96 shadow-[0_24px_60px_-14px_rgba(36,24,45,0.34)] ring-1 ring-inset ring-white/75 backdrop-blur-2xl dark:border-[#EADFFF]/20 dark:bg-[#171324]/96 dark:ring-white/10 dark:shadow-black/80"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-gradient-to-r from-[#24182D] via-[#3E346F] to-[#592CE5] px-4 py-2.5 text-white">
              <div className="flex min-w-0 items-center gap-2">
                <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15">
                  <Mic className="h-3.5 w-3.5 text-[#D5FA73]" />
                  {(isListening || isGenerating) && (
                    <span className="absolute inset-0 animate-ping rounded-full bg-[#D5FA73]/40" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-heading text-xs font-bold leading-tight">
                    Voice Studio Assistant
                  </p>
                  <p className="truncate text-[10px] text-white/80">
                    {isListening
                      ? "Listening live..."
                      : isGenerating
                      ? liveStage
                      : phase === "confirming"
                      ? "Confirm prompt to auto-generate"
                      : "Speak to plan or edit canvas"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setVoiceSpeakEnabled((v) => !v)}
                  title={voiceSpeakEnabled ? "Mute voice confirmation" : "Enable voice confirmation"}
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
                >
                  {voiceSpeakEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopSpeechRecognition();
                    setOpen(false);
                  }}
                  aria-label="Close voice assistant"
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Voice / Manual Mode Bar */}
            {!isGenerating && (
              <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-muted/25 px-3.5 py-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Input Mode
                </span>
                <div className="inline-flex rounded-full border border-border bg-surface p-0.5 text-[10.5px] font-semibold shadow-2xs">
                  <button
                    type="button"
                    onClick={() => {
                      setInputMode("voice");
                      startListening();
                    }}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 transition-all",
                      inputMode === "voice" && phase !== "confirming"
                        ? "bg-[#592CE5] text-white"
                        : isListening
                        ? "bg-[#FF867F] text-white"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Mic className="h-3 w-3" />
                    <span>Voice</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchToManual(phase === "applied")}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 transition-all",
                      inputMode === "manual" || phase === "confirming"
                        ? "bg-[#592CE5] text-white"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Keyboard className="h-3 w-3" />
                    <span>Manual</span>
                  </button>
                </div>
              </div>
            )}

            {/* Body */}
            <div className="space-y-3 p-3.5 text-xs">
              {micWarning && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-snug text-amber-700 dark:text-amber-300">
                  {micWarning}
                </div>
              )}

              {/* PHASE: IDLE */}
              {phase === "idle" && (
                <div className="space-y-3 text-center py-2">
                  <button
                    type="button"
                    onClick={startListening}
                    className="group relative mx-auto flex h-16 w-16 cursor-pointer items-center justify-center rounded-full bg-gradient-to-br from-[#7247FA] via-[#592CE5] to-[#24182D] text-white shadow-lg shadow-[#592CE5]/35 transition-transform hover:scale-105"
                  >
                    <Mic className="h-6 w-6 text-[#D5FA73]" />
                    <span className="pointer-events-none absolute -inset-1.5 rounded-full border border-[#592CE5]/35 transition-transform group-hover:scale-110" />
                  </button>
                  <div>
                    <p className="font-heading text-xs font-bold text-foreground">
                      Tap Mic &amp; Describe Your Workflow
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                      Talk naturally, review your prompt, and confirm to watch the canvas build automatically.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchToManual(false)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-1.5 text-[11px] font-semibold text-foreground hover:border-[#592CE5]/50 hover:bg-[#EADFFF]/40"
                  >
                    <Keyboard className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
                    <span>Type Prompt Manually</span>
                  </button>
                </div>
              )}

              {/* PHASE: LISTENING */}
              {phase === "listening" && (
                <div className="space-y-3">
                  <div className="flex flex-col items-center gap-2 rounded-2xl border border-[#592CE5]/30 bg-[#EADFFF]/30 p-3 dark:bg-[#24182D]/70">
                    {/* Live Mic Waveform */}
                    <div className="flex h-10 items-center justify-center gap-1.5">
                      {audioLevels.map((lvl, idx) => (
                        <motion.span
                          key={idx}
                          animate={{ height: `${Math.round(lvl * 34)}px` }}
                          transition={{ duration: 0.08 }}
                          className="w-1.5 rounded-full bg-gradient-to-t from-[#592CE5] via-[#FF867F] to-[#D5FA73]"
                        />
                      ))}
                    </div>
                    <p className="text-[11px] font-semibold text-[#592CE5] dark:text-[#D5FA73]">
                      Speak now — tap Done Talking when ready to confirm
                    </p>
                  </div>

                  <div className="min-h-[64px] rounded-xl border border-border bg-background/90 p-2.5 text-xs leading-relaxed text-foreground">
                    {transcript || interimText ? (
                      <>
                        <span>{transcript} </span>
                        <span className="text-muted-foreground italic">{interimText}</span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">
                        Listening for voice input... (e.g. &ldquo;Create a 30-second video campaign storyboard&rdquo;)
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        stopSpeechRecognition();
                        setPhase("idle");
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border px-3 py-1.5 text-[11px] font-semibold hover:bg-muted"
                    >
                      <MicOff className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => switchToManual(false)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border px-2.5 py-1.5 text-[11px] font-semibold hover:bg-muted"
                    >
                      <Keyboard className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
                      <span>Manual</span>
                    </button>
                    <button
                      type="button"
                      onClick={stopListeningToConfirm}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#592CE5] px-4 py-1.5 text-[11px] font-bold text-white shadow-sm hover:brightness-110"
                    >
                      <Check className="h-3.5 w-3.5 text-[#D5FA73]" />
                      Review &amp; Confirm
                    </button>
                  </div>
                </div>
              )}

              {/* PHASE: CONFIRMING */}
              {phase === "confirming" && (
                <div className="space-y-2.5">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[10.5px] font-bold text-foreground">
                        {inputMode === "manual" ? "Manual Prompt" : "Confirm Voice Prompt"}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {selectedNodeIds.length > 0
                          ? `Selected (${selectedNodeIds.length})`
                          : `Canvas (${nodes.length} nodes)`}
                      </span>
                    </div>
                    <textarea
                      ref={manualTextareaRef}
                      rows={3}
                      value={transcript}
                      onChange={(e) => setTranscript(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && transcript.trim()) {
                          e.preventDefault();
                          void runConfirmedGeneration();
                        }
                      }}
                      placeholder="Type your creative prompt or canvas instruction (Ctrl+Enter to run)..."
                      className="w-full resize-none rounded-xl border border-border bg-background p-2.5 text-xs leading-relaxed text-foreground outline-none focus:border-[#592CE5]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {VOICE_QUICK_ACTIONS.map((qa) => (
                      <button
                        key={qa.id}
                        type="button"
                        onClick={() => setVoiceAction(qa.id)}
                        className={cn(
                          "cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-all",
                          voiceAction === qa.id
                            ? "border-[#592CE5] bg-[#592CE5] text-white"
                            : "border-border bg-surface text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {qa.label}
                      </button>
                    ))}
                    <select
                      aria-label="Target production tool"
                      value={targetTool}
                      onChange={(e) => setTargetTool(e.target.value)}
                      className="ml-auto h-6 cursor-pointer rounded-full border border-border bg-background px-2 text-[10px] font-semibold outline-none focus:border-[#592CE5]"
                    >
                      {AGENT_TARGET_TOOLS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/30 px-2.5 py-1.5">
                    <span className="text-[10px] font-semibold text-muted-foreground">
                      Studio Engine
                    </span>
                    <div className="inline-flex rounded-full border border-border bg-surface p-0.5 text-[10px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setVoiceSpeedMode("muse")}
                        className={cn(
                          "cursor-pointer rounded-full px-2 py-0.5 transition-all",
                          voiceSpeedMode === "muse"
                            ? "bg-[#592CE5] text-white"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        Fast (Muse)
                      </button>
                      <button
                        type="button"
                        onClick={() => setVoiceSpeedMode("qwen")}
                        className={cn(
                          "cursor-pointer rounded-full px-2 py-0.5 transition-all",
                          voiceSpeedMode === "qwen"
                            ? "bg-[#592CE5] text-white"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        Deep (Qwen)
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={startListening}
                      title={speechSupported ? "Speak again" : "Retry mic"}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border px-2.5 py-1.5 text-[11px] font-semibold hover:bg-muted"
                    >
                      <Mic className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
                      <span>Re-talk</span>
                    </button>
                    <button
                      type="button"
                      disabled={!transcript.trim()}
                      onClick={() => void runConfirmedGeneration()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#592CE5] to-[#3E346F] px-3.5 py-1.5 text-[11px] font-bold text-white shadow-md hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#D5FA73]" />
                      <span>Confirm &amp; Auto-Generate</span>
                    </button>
                  </div>
                </div>
              )}

              {/* PHASE: GENERATING */}
              {phase === "generating" && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2.5 rounded-2xl border border-[#592CE5]/30 bg-[#EADFFF]/25 p-3 dark:bg-[#24182D]/70">
                    <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#592CE5] dark:text-[#D5FA73]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-heading text-xs font-bold text-foreground">
                        {liveStage}
                      </p>
                      <p className="truncate text-[10.5px] text-muted-foreground">
                        Auto-building nodes &amp; connections on canvas...
                      </p>
                    </div>
                  </div>
                  {streamPreview && (
                    <div className="max-h-24 overflow-y-auto rounded-xl border border-border/70 bg-background/80 p-2 text-[10.5px] leading-relaxed text-muted-foreground">
                      {streamPreview.slice(0, 320)}
                      {streamPreview.length > 320 ? "..." : ""}
                    </div>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={stopGeneration}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#FF867F]/20 px-3 py-1 text-[10.5px] font-bold text-[#B42318] hover:bg-[#FF867F]/30 dark:text-[#FF867F]"
                    >
                      <Square className="h-2.5 w-2.5 fill-current" />
                      Stop Generation
                    </button>
                  </div>
                </div>
              )}

              {/* PHASE: DESTRUCTIVE CONFIRMATION */}
              {phase === "destructive_confirm" && pendingDestructivePlan && (
                <div className="space-y-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3">
                  <p className="flex items-center gap-1.5 font-heading text-xs font-bold text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    Confirm Canvas Deletions
                  </p>
                  <p className="text-[11px] leading-snug text-foreground">
                    {pendingDestructivePlan.plan.summary} includes node or link removals. Apply anyway?
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPendingDestructivePlan(null);
                        setPhase("confirming");
                      }}
                      className="cursor-pointer rounded-full border border-border bg-surface px-3 py-1 text-[10.5px] font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const applied = onApplyVoicePlan(pendingDestructivePlan.plan, {
                          transcript,
                          summaryText: pendingDestructivePlan.summaryText,
                          allowDestructive: true,
                        });
                        setPendingDestructivePlan(null);
                        setLastResultInfo({
                          createdCount: applied.createdCount,
                          updatedCount: applied.updatedCount,
                          summary: pendingDestructivePlan.plan.summary,
                          nodeIds: applied.createdIds ?? [],
                          saved: false,
                        });
                        setPhase("applied");
                      }}
                      className="cursor-pointer rounded-full bg-[#592CE5] px-3 py-1 text-[10.5px] font-bold text-white"
                    >
                      Confirm &amp; Apply
                    </button>
                  </div>
                </div>
              )}

              {/* PHASE: APPLIED */}
              {phase === "applied" && lastResultInfo && (
                <div className="space-y-2.5">
                  <div className="flex items-start gap-2 rounded-2xl border border-[#8EC316]/40 bg-[#D5FA73]/25 p-3 dark:bg-[#D5FA73]/10">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4D7C0F] dark:text-[#D5FA73]" />
                    <div className="min-w-0">
                      <p className="font-heading text-xs font-bold text-foreground">
                        Canvas Auto-Generated!
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                        Added {lastResultInfo.createdCount} nodes &amp; updated{" "}
                        {lastResultInfo.updatedCount}. {lastResultInfo.summary}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {canUndo && (
                        <button
                          type="button"
                          onClick={onUndo}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[10.5px] font-semibold hover:bg-muted"
                        >
                          <Undo2 className="h-3 w-3" />
                          Undo
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void runConfirmedGeneration()}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[10.5px] font-semibold hover:bg-muted"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Regenerate
                      </button>
                      {onSaveVoiceConcept && (
                        <button
                          type="button"
                          onClick={() => {
                            onSaveVoiceConcept({
                              summary: lastResultInfo.summary,
                              transcript,
                              nodeIds: lastResultInfo.nodeIds,
                            });
                            setLastResultInfo((prev) => (prev ? { ...prev, saved: true } : prev));
                          }}
                          className={cn(
                            "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-bold transition-colors",
                            lastResultInfo.saved
                              ? "border-[#8EC316]/60 bg-[#D5FA73] text-[#15121F]"
                              : "border-[#592CE5]/35 bg-[#EADFFF]/50 text-[#3E346F] hover:bg-[#592CE5] hover:text-white dark:bg-[#3E346F]/60 dark:text-[#EADFFF]"
                          )}
                        >
                          {lastResultInfo.saved ? (
                            <BookmarkCheck className="h-3 w-3" />
                          ) : (
                            <Bookmark className="h-3 w-3" />
                          )}
                          <span>{lastResultInfo.saved ? "Saved" : "Save"}</span>
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => switchToManual(true)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border px-3 py-1.5 text-[11px] font-semibold hover:bg-muted"
                      >
                        <Keyboard className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
                        <span>Manual</span>
                      </button>
                      <button
                        type="button"
                        onClick={startListening}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#592CE5] px-3.5 py-1.5 text-[11px] font-bold text-white hover:brightness-110"
                      >
                        <Mic className="h-3.5 w-3.5 text-[#D5FA73]" />
                        <span>Talk Again</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* PHASE: ERROR */}
              {phase === "error" && (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-2.5 text-[11px] text-red-700 dark:text-red-300">
                    {errorMsg || "Unable to generate workflow."}
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPhase("confirming")}
                      className="cursor-pointer rounded-full border border-border px-3 py-1 text-[10.5px] font-semibold hover:bg-muted"
                    >
                      Edit Prompt
                    </button>
                    <button
                      type="button"
                      onClick={() => void runConfirmedGeneration()}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#592CE5] px-3 py-1 text-[10.5px] font-bold text-white"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Retry
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom-Right Anchored Circular Voice Assistant Orb */}
      <div
        className="relative"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <AnimatePresence>
          {hovered && !open && (
            <motion.div
              initial={{ opacity: 0, x: 6, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 6, scale: 0.96 }}
              transition={{ duration: 0.14 }}
              className="pointer-events-none absolute bottom-1/2 right-full mr-3 w-48 translate-y-1/2 rounded-2xl border border-border/90 bg-white/98 px-3 py-2 text-[11px] text-muted-foreground shadow-xl backdrop-blur-xl dark:border-[#EADFFF]/20 dark:bg-[#171324]/98"
            >
              <p className="font-heading font-bold text-foreground">Voice Assistant</p>
              <p className="mt-0.5 leading-snug">
                Talk &amp; confirm to auto-generate the Studio Canvas.
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          whileHover={{ scale: 1.07, y: -1 }}
          whileTap={{ scale: 0.93 }}
          onClick={() => {
            if (!open) {
              setOpen(true);
              if (phase === "idle") {
                if (inputMode === "manual" || !speechSupported) {
                  switchToManual(false);
                } else {
                  startListening();
                }
              }
            } else {
              stopSpeechRecognition();
              setOpen(false);
            }
          }}
          aria-expanded={open}
          aria-label="Toggle Voice Canvas Assistant"
          className={cn(
            "group relative flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-white/75 shadow-[0_14px_32px_-6px_rgba(89,44,229,0.55)] ring-2 transition-all dark:border-white/20",
            isListening
              ? "bg-gradient-to-br from-[#FF867F] via-[#592CE5] to-[#24182D] ring-[#FF867F]/60"
              : isGenerating
              ? "bg-gradient-to-br from-[#592CE5] via-[#3E346F] to-[#24182D] ring-[#D5FA73]/80"
              : "bg-gradient-to-br from-[#592CE5] via-[#3E346F] to-[#24182D] ring-[#592CE5]/25 hover:ring-[#D5FA73]/60"
          )}
        >
          {(isListening || isGenerating) && !reducedMotion && (
            <motion.span
              aria-hidden
              animate={{ scale: [1, 1.38, 1], opacity: [0.55, 0, 0.55] }}
              transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
              className={cn(
                "pointer-events-none absolute inset-0 rounded-full",
                isListening ? "bg-[#FF867F]" : "bg-[#D5FA73]"
              )}
            />
          )}
          {isGenerating ? (
            <Loader2 className="relative h-5 w-5 animate-spin text-[#D5FA73]" />
          ) : open ? (
            <Mic className="relative h-5 w-5 text-[#D5FA73]" />
          ) : (
            <Mic className="relative h-5 w-5 text-[#D5FA73] transition-transform group-hover:scale-110" />
          )}
        </motion.button>
      </div>
    </div>
  );
}
