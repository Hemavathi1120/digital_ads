"use client";

import { useEffect } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function useRealtimeSync(
  mode: "supabase" | "preview",
  onEvent: () => void
) {
  useEffect(() => {
    if (mode === "supabase") {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) return;

      const channel = supabase
        .channel("datai2i-live-sync")
        .on("postgres_changes", { event: "*", schema: "public", table: "projects" }, onEvent)
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, onEvent)
        .on("postgres_changes", { event: "*", schema: "public", table: "activity_logs" }, onEvent)
        .on("postgres_changes", { event: "*", schema: "public", table: "deliverables" }, onEvent)
        .on("postgres_changes", { event: "*", schema: "public", table: "approvals" }, onEvent)
        .on("postgres_changes", { event: "*", schema: "public", table: "comments" }, onEvent)
        .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, onEvent)
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }

    const es = new EventSource("/api/realtime/stream");
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data) as { type?: string };
        if (parsed.type && parsed.type !== "connected" && parsed.type !== "ping") {
          onEvent();
        }
      } catch {
        // Ignore malformed event
      }
    };
    return () => {
      es.close();
    };
  }, [mode, onEvent]);
}

