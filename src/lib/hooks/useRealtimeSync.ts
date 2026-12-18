"use client";

import { useEffect, useRef } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function useRealtimeSync(
  mode: "supabase" | "preview",
  onEvent: () => void
) {
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const trigger = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        onEventRef.current();
      }, 120);
    };

    if (mode === "supabase") {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) return;

      const uniqueId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const topic = `datai2i-live-sync-${uniqueId}`;
      const channel = supabase
        .channel(topic)
        .on("postgres_changes", { event: "*", schema: "public", table: "clients" }, trigger)
        .on("postgres_changes", { event: "*", schema: "public", table: "projects" }, trigger)
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, trigger)
        .on("postgres_changes", { event: "*", schema: "public", table: "activity_logs" }, trigger)
        .on("postgres_changes", { event: "*", schema: "public", table: "deliverables" }, trigger)
        .on("postgres_changes", { event: "*", schema: "public", table: "assets" }, trigger)
        .on("postgres_changes", { event: "*", schema: "public", table: "prompts" }, trigger)
        .on("postgres_changes", { event: "*", schema: "public", table: "reviews" }, trigger)
        .on("postgres_changes", { event: "*", schema: "public", table: "approvals" }, trigger)
        .on("postgres_changes", { event: "*", schema: "public", table: "comments" }, trigger)
        .subscribe();

      return () => {
        if (debounceTimer) clearTimeout(debounceTimer);
        void supabase.removeChannel(channel);
      };
    }

    const es = new EventSource("/api/realtime/stream");
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data) as { type?: string };
        if (parsed.type && parsed.type !== "connected" && parsed.type !== "ping") {
          trigger();
        }
      } catch {
        // Ignore malformed event
      }
    };
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      es.close();
    };
  }, [mode]);
}
