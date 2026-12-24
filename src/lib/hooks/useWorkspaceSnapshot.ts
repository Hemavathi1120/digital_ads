"use client";

import { useCallback, useRef, useState } from "react";
import { useRealtimeSync } from "@/lib/hooks/useRealtimeSync";
import { WorkspaceSnapshot } from "@/types/domain";

function snapshotSignature(s: WorkspaceSnapshot): string {
  const projSig = s.projects
    .map((p) => `${p.id}:${p.status}:${p.progress}:${p.updatedAt}:${p.lastActivityAt}:${p.ownerId ?? ""}`)
    .join("|");
  const clientSig = s.clients
    .map((c) => `${c.id}:${c.updatedAt}:${c.publicationStatus}`)
    .join("|");
  const profSig = s.profiles
    .map((u) => `${u.id}:${u.isActive}:${u.isApproved}:${u.updatedAt}`)
    .join("|");
  const notifSig = s.notifications.slice(0, 5).map((n) => `${n.id}:${n.isRead}`).join("|");
  const logSig = s.activityLogs[0]?.id ?? "";
  return `${projSig}#${clientSig}#${profSig}#${notifSig}#${logSig}`;
}

export function useWorkspaceSnapshot(initial: WorkspaceSnapshot) {
  const [fetchedSnapshot, setFetchedSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const inFlightRef = useRef(false);
  const queuedRef = useRef(false);
  const lastSigRef = useRef<string>(snapshotSignature(initial));

  const refresh = useCallback(async (opts?: { silent?: boolean }) => {
    if (inFlightRef.current) {
      queuedRef.current = true;
      return;
    }
    inFlightRef.current = true;
    if (!opts?.silent) setRefreshing(true);
    try {
      do {
        queuedRef.current = false;
        const res = await fetch(`/api/workspace?_=${Date.now()}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const next = (await res.json()) as WorkspaceSnapshot;
          const nextSig = snapshotSignature(next);
          if (nextSig !== lastSigRef.current) {
            lastSigRef.current = nextSig;
            setFetchedSnapshot(next);
          }
        }
      } while (queuedRef.current);
    } catch {
      // Preserve current snapshot on transient network hiccup
    } finally {
      inFlightRef.current = false;
      if (!opts?.silent) setRefreshing(false);
    }
  }, []);

  const handleLiveTick = useCallback(() => {
    void refresh({ silent: true });
  }, [refresh]);

  useRealtimeSync(initial.mode, handleLiveTick, { pollIntervalMs: 3000 });

  return { snapshot: fetchedSnapshot ?? initial, refresh, refreshing };
}
