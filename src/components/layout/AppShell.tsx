"use client";

import React, { useCallback, useId, useLayoutEffect } from "react";
import {
  emitHeaderNotificationsRefresh,
  registerPortalHeader,
  unregisterPortalHeader,
} from "@/lib/navigation/routeTransitionStore";
import { useRealtimeSync } from "@/lib/hooks/useRealtimeSync";
import { NotificationItem, Profile } from "@/types/domain";

interface AppShellProps {
  user: Profile;
  mode: "supabase" | "preview";
  initialNotifications?: NotificationItem[];
  onRealtimeRefresh?: () => void;
  backHref?: string;
  backLabel?: string;
  onBack?: () => void;
  teamActiveTab?: "all" | "my" | null;
  allTasksCount?: number;
  myTasksCount?: number;
  onTeamTabSelect?: (tab: "all" | "my") => void;
  children: React.ReactNode;
}

export function AppShell({
  user,
  mode,
  initialNotifications = [],
  onRealtimeRefresh,
  backHref,
  backLabel = "Home",
  onBack,
  teamActiveTab = null,
  allTasksCount,
  myTasksCount,
  onTeamTabSelect,
  children,
}: AppShellProps) {
  const shellId = useId();
  const hasOnBack = Boolean(onBack);

  const handleRealtimeEvent = useCallback(() => {
    onRealtimeRefresh?.();
    emitHeaderNotificationsRefresh();
  }, [onRealtimeRefresh]);

  useRealtimeSync(mode, handleRealtimeEvent);

  useLayoutEffect(() => {
    registerPortalHeader(
      shellId,
      {
        shellId,
        user,
        mode,
        initialNotifications,
        backHref,
        backLabel,
        hasOnBack,
        teamActiveTab,
        allTasksCount,
        myTasksCount,
      },
      { onBack, onTeamTabSelect }
    );
  }, [
    shellId,
    user,
    mode,
    initialNotifications,
    backHref,
    backLabel,
    hasOnBack,
    teamActiveTab,
    allTasksCount,
    myTasksCount,
    onBack,
    onTeamTabSelect,
  ]);

  useLayoutEffect(() => {
    return () => {
      unregisterPortalHeader(shellId);
    };
  }, [shellId]);

  return (
    <main className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-7 sm:px-6 sm:py-8 lg:px-8">
      {children}
    </main>
  );
}
