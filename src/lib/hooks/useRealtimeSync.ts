"use client";

import { useEffect, useRef } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export interface UseRealtimeSyncOptions {
  /** Filter project-scoped canvas events if desired. */
  projectId?: string | null;
  /** Whether to react to `canvas_updated` events (defaults to false). */
  includeCanvas?: boolean;
  /** Background fallback poll interval while tab is visible (ms). Defaults to 3000. Set 0 to disable. */
  pollIntervalMs?: number;
}

const BROADCAST_CHANNEL = "datai2i-live-sync";

type SseListener = (event: { type?: string; projectId?: string | null }) => void;

const sharedSseState: {
  es: EventSource | null;
  listeners: Set<SseListener>;
} = {
  es: null,
  listeners: new Set(),
};

function acquireSharedEventSource(listener: SseListener): () => void {
  if (typeof window === "undefined" || typeof EventSource === "undefined") {
    return () => {};
  }
  sharedSseState.listeners.add(listener);

  if (!sharedSseState.es) {
    const es = new EventSource("/api/realtime/stream");
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data) as {
          type?: string;
          projectId?: string | null;
        };
        if (parsed.type && parsed.type !== "connected" && parsed.type !== "ping") {
          for (const fn of sharedSseState.listeners) {
            try {
              fn(parsed);
            } catch {
              // Ignore listener errors
            }
          }
        }
      } catch {
        // Ignore malformed event
      }
    };
    sharedSseState.es = es;
  }

  return () => {
    sharedSseState.listeners.delete(listener);
    if (sharedSseState.listeners.size === 0 && sharedSseState.es) {
      sharedSseState.es.close();
      sharedSseState.es = null;
    }
  };
}

export function broadcastLocalSync(type = "mutation", projectId?: string | null) {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
  try {
    const ch = new BroadcastChannel(BROADCAST_CHANNEL);
    ch.postMessage({ type, projectId: projectId ?? null, ts: Date.now() });
    ch.close();
  } catch {
    // Ignore restricted BroadcastChannel contexts
  }
}

export function useRealtimeSync(
  mode: "supabase" | "preview",
  onEvent: () => void,
  options: UseRealtimeSyncOptions = {}
) {
  const { projectId = null, includeCanvas = false, pollIntervalMs = 3000 } = options;
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const triggerImmediate = () => {
      if (disposed) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = null;
      onEventRef.current();
    };

    const trigger = (eventType?: string, eventProjectId?: string | null) => {
      if (disposed) return;
      if (eventType === "canvas_updated" && !includeCanvas) return;
      if (
        projectId &&
        eventProjectId &&
        eventProjectId !== projectId &&
        eventType !== "user_updated" &&
        eventType !== "user_invited" &&
        eventType !== "user_deleted" &&
        eventType !== "client_updated"
      ) {
        return;
      }
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!disposed) onEventRef.current();
      }, 90);
    };

    // 1. Shared Singleton Server-Side SSE Live Bus (1 stream per browser tab across all views)
    const releaseSse = acquireSharedEventSource((parsed) => {
      trigger(parsed.type, parsed.projectId ?? null);
    });

    // 2. Supabase Postgres Realtime (supplemental channel when running on Supabase)
    let supabaseChannel: ReturnType<
      NonNullable<ReturnType<typeof createSupabaseBrowserClient>>["channel"]
    > | null = null;
    let supabaseClient: ReturnType<typeof createSupabaseBrowserClient> = null;

    if (mode === "supabase") {
      supabaseClient = createSupabaseBrowserClient();
      if (supabaseClient) {
        const uniqueId =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const topic = `datai2i-live-sync-${uniqueId}`;
        const ch = supabaseClient
          .channel(topic)
          .on("postgres_changes", { event: "*", schema: "public", table: "clients" }, () => trigger())
          .on("postgres_changes", { event: "*", schema: "public", table: "projects" }, () => trigger())
          .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => trigger())
          .on("postgres_changes", { event: "*", schema: "public", table: "activity_logs" }, () => trigger())
          .on("postgres_changes", { event: "*", schema: "public", table: "deliverables" }, () => trigger())
          .on("postgres_changes", { event: "*", schema: "public", table: "deliverable_versions" }, () => trigger())
          .on("postgres_changes", { event: "*", schema: "public", table: "assets" }, () => trigger())
          .on("postgres_changes", { event: "*", schema: "public", table: "prompts" }, () => trigger())
          .on("postgres_changes", { event: "*", schema: "public", table: "reviews" }, () => trigger())
          .on("postgres_changes", { event: "*", schema: "public", table: "approvals" }, () => trigger())
          .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () => trigger())
          .on("postgres_changes", { event: "*", schema: "public", table: "comments" }, () => trigger())
          .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => trigger());
        if (includeCanvas) {
          ch.on("postgres_changes", { event: "*", schema: "public", table: "project_canvas" }, () =>
            trigger("canvas_updated", projectId)
          );
        }
        supabaseChannel = ch.subscribe();
      }
    }

    // 3. Same-browser cross-tab BroadcastChannel
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel(BROADCAST_CHANNEL);
        bc.onmessage = (evt) => {
          const data = evt.data as { type?: string; projectId?: string | null } | null;
          trigger(data?.type, data?.projectId ?? null);
        };
      } catch {
        bc = null;
      }
    }

    // 4. Deferred mount sync + instant refresh on window focus / tab visible / network reconnect
    const mountTimer = setTimeout(() => {
      if (!disposed) onEventRef.current();
    }, 0);

    const handleFocusOrOnline = () => {
      if (document.visibilityState === "visible") {
        triggerImmediate();
      }
    };
    window.addEventListener("focus", handleFocusOrOnline);
    window.addEventListener("online", handleFocusOrOnline);
    document.addEventListener("visibilitychange", handleFocusOrOnline);

    // 5. Resilient background sync while tab is visible (catches any missed push or external DB write)
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    if (pollIntervalMs > 0) {
      pollTimer = setInterval(() => {
        if (document.visibilityState === "visible") {
          onEventRef.current();
        }
      }, pollIntervalMs);
    }

    return () => {
      disposed = true;
      clearTimeout(mountTimer);
      if (debounceTimer) clearTimeout(debounceTimer);
      if (pollTimer) clearInterval(pollTimer);
      window.removeEventListener("focus", handleFocusOrOnline);
      window.removeEventListener("online", handleFocusOrOnline);
      document.removeEventListener("visibilitychange", handleFocusOrOnline);
      releaseSse();
      if (bc) bc.close();
      if (supabaseClient && supabaseChannel) {
        void supabaseClient.removeChannel(supabaseChannel);
      }
    };
  }, [includeCanvas, mode, pollIntervalMs, projectId]);
}
