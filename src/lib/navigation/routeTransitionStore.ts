"use client";

import { useSyncExternalStore } from "react";
import { NotificationItem, Profile } from "@/types/domain";

export const EASE_CINEMATIC = [0.22, 1, 0.36, 1] as const;

export type RouteTransitionKind =
  | "swipe-forward"
  | "back"
  | "project-open"
  | "dashboard"
  | "curtain";

export interface RouteTransitionHint {
  kind: RouteTransitionKind;
  projectId?: string | null;
  ts: number;
}

export interface RouteTransitionSpec {
  kind: RouteTransitionKind;
  from: string | null;
  to: string;
  projectId?: string | null;
  seq: number;
}

export interface PortalHeaderSnapshot {
  shellId: string;
  user: Profile;
  mode: "supabase" | "preview";
  initialNotifications: NotificationItem[];
  backHref?: string;
  backLabel: string;
  hasOnBack: boolean;
  teamActiveTab: "all" | "my" | null;
  allTasksCount?: number;
  myTasksCount?: number;
}

interface PortalShellEntry {
  snapshot: PortalHeaderSnapshot;
  onBack?: () => void;
  onTeamTabSelect?: (tab: "all" | "my") => void;
}

const shellEntries = new Map<string, PortalShellEntry>();
const shellOrder: string[] = [];
let cachedHeaderSnapshot: PortalHeaderSnapshot | null = null;
const headerListeners = new Set<() => void>();

const curtainListeners = new Set<() => void>();
let curtainSeq = 0;

const notifRefreshListeners = new Set<() => void>();

let pendingHint: RouteTransitionHint | null = null;

function notifyHeaderListeners() {
  const activeId = shellOrder.length > 0 ? shellOrder[shellOrder.length - 1] : null;
  const next = activeId ? shellEntries.get(activeId)?.snapshot ?? null : null;
  if (
    cachedHeaderSnapshot &&
    next &&
    cachedHeaderSnapshot.shellId === next.shellId &&
    cachedHeaderSnapshot.user === next.user &&
    cachedHeaderSnapshot.mode === next.mode &&
    cachedHeaderSnapshot.initialNotifications === next.initialNotifications &&
    cachedHeaderSnapshot.backHref === next.backHref &&
    cachedHeaderSnapshot.backLabel === next.backLabel &&
    cachedHeaderSnapshot.hasOnBack === next.hasOnBack &&
    cachedHeaderSnapshot.teamActiveTab === next.teamActiveTab &&
    cachedHeaderSnapshot.allTasksCount === next.allTasksCount &&
    cachedHeaderSnapshot.myTasksCount === next.myTasksCount
  ) {
    return;
  }
  cachedHeaderSnapshot = next;
  headerListeners.forEach((cb) => cb());
}

export function registerPortalHeader(
  shellId: string,
  snapshot: PortalHeaderSnapshot,
  callbacks: {
    onBack?: () => void;
    onTeamTabSelect?: (tab: "all" | "my") => void;
  }
) {
  const existingIdx = shellOrder.indexOf(shellId);
  if (existingIdx !== -1 && existingIdx !== shellOrder.length - 1) {
    // Do not let an exiting older shell hijack the newly mounted active header.
    shellEntries.set(shellId, {
      snapshot,
      onBack: callbacks.onBack,
      onTeamTabSelect: callbacks.onTeamTabSelect,
    });
    return;
  }
  if (existingIdx === -1) {
    shellOrder.push(shellId);
  }
  shellEntries.set(shellId, {
    snapshot,
    onBack: callbacks.onBack,
    onTeamTabSelect: callbacks.onTeamTabSelect,
  });
  notifyHeaderListeners();
}

export function unregisterPortalHeader(shellId: string) {
  shellEntries.delete(shellId);
  const idx = shellOrder.indexOf(shellId);
  if (idx !== -1) {
    shellOrder.splice(idx, 1);
  }
  notifyHeaderListeners();
}

export function invokeActivePortalBack() {
  const activeId = shellOrder.length > 0 ? shellOrder[shellOrder.length - 1] : null;
  if (!activeId) return;
  const entry = shellEntries.get(activeId);
  notifyRouteHint({ kind: "back" });
  entry?.onBack?.();
}

export function invokeActiveTeamTabSelect(tab: "all" | "my") {
  const activeId = shellOrder.length > 0 ? shellOrder[shellOrder.length - 1] : null;
  if (!activeId) return;
  shellEntries.get(activeId)?.onTeamTabSelect?.(tab);
}

function subscribePortalHeader(cb: () => void) {
  headerListeners.add(cb);
  return () => {
    headerListeners.delete(cb);
  };
}

function getPortalHeaderSnapshot() {
  return cachedHeaderSnapshot;
}

function getServerPortalHeaderSnapshot(): PortalHeaderSnapshot | null {
  return null;
}

export function usePortalHeaderSnapshot(): PortalHeaderSnapshot | null {
  return useSyncExternalStore(
    subscribePortalHeader,
    getPortalHeaderSnapshot,
    getServerPortalHeaderSnapshot
  );
}

export function subscribeCurtainSeq(cb: () => void) {
  curtainListeners.add(cb);
  return () => {
    curtainListeners.delete(cb);
  };
}

export function getCurtainSeqSnapshot() {
  return curtainSeq;
}

export function getServerCurtainSeqSnapshot() {
  return 0;
}

export function triggerPortalCurtain() {
  curtainSeq += 1;
  curtainListeners.forEach((cb) => cb());
}

export function subscribeHeaderNotificationsRefresh(cb: () => void) {
  notifRefreshListeners.add(cb);
  return () => {
    notifRefreshListeners.delete(cb);
  };
}

export function emitHeaderNotificationsRefresh() {
  notifRefreshListeners.forEach((cb) => cb());
}

export function notifyRouteHint(
  hint: Omit<RouteTransitionHint, "ts"> & { ts?: number }
) {
  pendingHint = {
    kind: hint.kind,
    projectId: hint.projectId ?? null,
    ts: hint.ts ?? Date.now(),
  };
}

export function getFreshRouteHint(): RouteTransitionHint | null {
  if (!pendingHint) return null;
  if (Date.now() - pendingHint.ts > 3000) return null;
  return pendingHint;
}

export function clearRouteHintAfterCommit() {
  pendingHint = null;
}

function isAuthRoute(path: string | null): boolean {
  if (!path) return false;
  return path === "/login" || path.startsWith("/auth");
}

function isDashboardRoot(path: string): boolean {
  return path === "/art-director" || path === "/team";
}

function isMajorPortalHop(fromPath: string | null, toPath: string): boolean {
  if (!fromPath || fromPath === toPath) return false;
  if (isAuthRoute(fromPath) !== isAuthRoute(toPath)) return true;
  if (
    (fromPath === "/art-director" && toPath === "/art-director/users") ||
    (fromPath === "/art-director/users" && toPath === "/art-director")
  ) {
    return true;
  }
  if (
    (fromPath.startsWith("/art-director") && toPath.startsWith("/team")) ||
    (fromPath.startsWith("/team") && toPath.startsWith("/art-director"))
  ) {
    return true;
  }
  return false;
}

export function classifyRouteTransition(
  fromPath: string | null,
  toPath: string,
  hint: RouteTransitionHint | null
): RouteTransitionKind {
  if (hint?.kind === "back") return "back";
  if (hint?.kind === "curtain") return "curtain";
  if (hint?.kind === "project-open" && toPath.startsWith("/projects/")) {
    return "project-open";
  }

  if (isMajorPortalHop(fromPath, toPath)) {
    return "curtain";
  }

  if (toPath.startsWith("/projects/") && !fromPath?.startsWith("/projects/")) {
    return "project-open";
  }

  if (fromPath?.startsWith("/projects/") && !toPath.startsWith("/projects/")) {
    return "back";
  }

  if (isDashboardRoot(toPath) && !fromPath?.startsWith("/projects/")) {
    return "dashboard";
  }

  return "swipe-forward";
}
