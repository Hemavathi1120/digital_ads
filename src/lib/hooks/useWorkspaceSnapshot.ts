"use client";

import { useCallback, useState } from "react";
import { WorkspaceSnapshot } from "@/types/domain";

export function useWorkspaceSnapshot(initial: WorkspaceSnapshot) {
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot>(initial);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/workspace", { cache: "no-store" });
      if (res.ok) {
        const next = (await res.json()) as WorkspaceSnapshot;
        setSnapshot(next);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  return { snapshot, refresh, refreshing };
}

