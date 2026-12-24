"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  Bell,
  ChevronDown,
  LogOut,
  Moon,
  Search,
  Sparkles,
  Sun,
  Users,
  X,
} from "lucide-react";
import { DataI2ILogo } from "@/components/brand/DataI2ILogo";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useAppContext } from "@/components/providers/AppProviders";
import {
  invokeActivePortalBack,
  invokeActiveTeamTabSelect,
  notifyRouteHint,
  PortalHeaderSnapshot,
  subscribeHeaderNotificationsRefresh,
  triggerPortalCurtain,
} from "@/lib/navigation/routeTransitionStore";
import { broadcastLocalSync } from "@/lib/hooks/useRealtimeSync";
import { cn, formatRelativeTime } from "@/lib/utils";
import {
  AssetItem,
  Client,
  EnrichedProject,
  NotificationItem,
  PromptRecord,
  ROLE_META,
} from "@/types/domain";

export function AppShellHeader({ header }: { header: PortalHeaderSnapshot }) {
  const router = useRouter();
  const { theme, toggleTheme } = useAppContext();

  const {
    user,
    mode,
    initialNotifications,
    backHref,
    backLabel,
    hasOnBack,
    teamActiveTab,
    allTasksCount,
    myTasksCount,
  } = header;

  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const [liveNotifications, setLiveNotifications] = useState<NotificationItem[] | null>(null);
  const [markedAllReadAt, setMarkedAllReadAt] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<{
    projects: EnrichedProject[];
    clients: Client[];
    assets: AssetItem[];
    prompts: PromptRecord[];
  } | null>(null);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await fetch(`/api/notifications?_=${Date.now()}`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { notifications?: NotificationItem[] };
        if (Array.isArray(data.notifications)) {
          setLiveNotifications(data.notifications);
        }
      }
    } catch {
      // Ignore transient network hiccup
    }
  }, []);

  useEffect(() => {
    return subscribeHeaderNotificationsRefresh(() => {
      void refreshNotifications();
    });
  }, [refreshNotifications]);

  const baseNotifications = liveNotifications ?? initialNotifications;
  const notifications = markedAllReadAt
    ? baseNotifications.map((n) => ({
        ...n,
        isRead: n.isRead || new Date(n.createdAt).getTime() <= markedAllReadAt,
      }))
    : baseNotifications;

  useEffect(() => {
    if (!profileMenuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setProfileMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    if (!searchQuery.trim()) return;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(searchQuery)}`, {
          cache: "no-store",
        });
        if (res.ok) {
          setSearchResults(await res.json());
        }
      } catch {
        // Ignore transient search error
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const visibleSearchResults = searchQuery.trim() ? searchResults : null;

  async function markAllRead() {
    setMarkedAllReadAt(Date.now());
    await fetch("/api/notifications", { method: "PATCH", body: JSON.stringify({}) });
    broadcastLocalSync("notifications_read");
  }

  async function handleLogout() {
    notifyRouteHint({ kind: "curtain" });
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const homeHref = ROLE_META[user.roleKey]?.portalPath ?? "/art-director";
  const utilityCircleClass =
    "flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-600 shadow-[0_3px_12px_rgba(15,23,42,0.08)] transition-all duration-200 hover:-translate-y-0.5 hover:text-slate-950 hover:shadow-[0_6px_18px_rgba(15,23,42,0.13)] dark:bg-[#1D182F] dark:text-slate-300 dark:shadow-black/45 dark:hover:text-white cursor-pointer";

  return (
    <>
      {mode === "preview" && (
        <div className="relative z-40 flex flex-wrap items-center justify-between gap-2 border-b border-amber-300/60 bg-amber-50/90 px-4 py-1 text-[11px] text-amber-950 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-100">
          <span className="font-medium">
            Development Preview Mode — Data persists in local preview store.
          </span>
          <Badge variant="amber">Preview</Badge>
        </div>
      )}

      {/* Persistent Minimal Top Header Bar — never re-mounts or slides during page transitions */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 shadow-[0_2px_16px_-6px_rgba(15,23,42,0.07)] backdrop-blur-xl dark:border-white/10 dark:bg-[#120E1D]/90 dark:shadow-black/55">
        <div
          className={cn(
            "mx-auto flex h-[66px] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8",
            user.roleKey === "team_member" && "lg:grid lg:grid-cols-[1fr_auto_1fr]"
          )}
        >
          <div className="flex min-w-0 items-center gap-3 sm:gap-5 lg:justify-self-start">
            <Link
              href={homeHref}
              onClick={() => notifyRouteHint({ kind: "back" })}
              className="shrink-0 transition-transform duration-200 hover:scale-[1.02] focus:outline-none"
            >
              <DataI2ILogo />
            </Link>

            {(hasOnBack || backHref) && (
              <div className="flex items-center gap-1 border-l border-slate-200/80 pl-3.5 dark:border-white/12">
                {hasOnBack ? (
                  <button
                    type="button"
                    onClick={invokeActivePortalBack}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-medium text-slate-600 transition-colors hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/8 dark:hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>{backLabel}</span>
                  </button>
                ) : (
                  <Link
                    href={backHref!}
                    onClick={() => notifyRouteHint({ kind: "back" })}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-medium text-slate-600 transition-colors hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/8 dark:hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>{backLabel}</span>
                  </Link>
                )}
              </div>
            )}
          </div>

          {user.roleKey === "team_member" && (
            <nav
              aria-label="Team tasks navigation"
              className="flex items-center gap-4 sm:gap-7 lg:justify-self-center"
            >
              {(
                [
                  { key: "all", label: "All Tasks", count: allTasksCount, href: "/team" },
                  { key: "my", label: "My Tasks", count: myTasksCount, href: "/team?tab=my" },
                ] as const
              ).map((item) => {
                const isActive = teamActiveTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      if (teamActiveTab !== null) {
                        invokeActiveTeamTabSelect(item.key);
                      } else {
                        notifyRouteHint({ kind: item.key === "all" ? "back" : "swipe-forward" });
                        router.push(item.href);
                      }
                    }}
                    className={cn(
                      "relative inline-flex items-center gap-1.5 py-1.5 text-[13px] transition-colors cursor-pointer whitespace-nowrap",
                      isActive
                        ? "font-semibold text-slate-950 dark:text-white"
                        : "font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    )}
                  >
                    <span>{item.label}</span>
                    {typeof item.count === "number" && (
                      <span
                        className={cn(
                          "hidden rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none sm:inline-block",
                          isActive
                            ? "bg-[#592CE5]/12 text-[#592CE5] dark:bg-[#EADFFF]/15 dark:text-[#EADFFF]"
                            : "bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300"
                        )}
                      >
                        {item.count}
                      </span>
                    )}
                    {isActive && (
                      <motion.span
                        layoutId="team-nav-underline"
                        className="absolute inset-x-0 -bottom-[2px] h-[2px] rounded-full bg-[#592CE5] dark:bg-[#D5FA73]"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          <div className="flex items-center gap-2.5 lg:justify-self-end">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-all cursor-pointer",
                searchOpen
                  ? "border-[#592CE5]/45 bg-[#592CE5]/8 text-[#3E346F] dark:border-[#EADFFF]/35 dark:bg-[#3E346F]/40 dark:text-white"
                  : "border-slate-200/90 bg-white text-slate-600 shadow-2xs hover:border-slate-300 hover:bg-slate-50/80 hover:text-slate-950 dark:border-white/15 dark:bg-[#1A152B] dark:text-slate-300 dark:hover:text-white"
              )}
              aria-label="Search workspace"
              title="Search"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search</span>
            </button>

            <div className="flex items-center gap-2">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  className={cn(
                    utilityCircleClass,
                    "relative",
                    notifOpen && "ring-2 ring-[#592CE5]/30 text-slate-950 dark:text-white"
                  )}
                  aria-label="Notifications"
                  title="Notifications"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#592CE5] px-1 text-[10px] font-bold text-white shadow-xs">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 top-11 z-50 w-80 rounded-2xl border border-border/90 bg-surface/95 p-3 shadow-xl shadow-[#3E346F]/10 backdrop-blur-2xl sm:w-96 dark:bg-[#191427]/95 dark:shadow-black/50">
                    <div className="mb-2 flex items-center justify-between px-1">
                      <span className="text-xs font-semibold">Notifications</span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="text-[11px] font-medium text-primary hover:underline"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 space-y-1.5 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <p className="p-3 text-center text-xs text-muted-foreground">
                          All caught up.
                        </p>
                      ) : (
                        notifications.slice(0, 12).map((n) => {
                          const safeLink =
                            !n.link ||
                            n.link.startsWith("/sme") ||
                            n.link.startsWith("/client") ||
                            n.link.startsWith("/vault")
                              ? homeHref
                              : n.link;
                          return (
                            <Link
                              key={n.id}
                              href={safeLink}
                              onClick={() => {
                                if (safeLink.startsWith("/projects/")) {
                                  notifyRouteHint({ kind: "project-open" });
                                }
                                setNotifOpen(false);
                              }}
                              className={cn(
                                "block rounded-xl border p-2.5 text-xs transition-colors hover:bg-muted",
                                n.isRead
                                  ? "border-transparent opacity-75"
                                  : "border-primary/20 bg-[#EADFFF]/35 dark:bg-[#3E346F]/25"
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-foreground">{n.title}</span>
                                <span className="text-[10px] text-muted-foreground">
                                  {formatRelativeTime(n.createdAt)}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-muted-foreground">{n.message}</p>
                            </Link>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={toggleTheme}
                className={utilityCircleClass}
                aria-label="Toggle theme"
                title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>

            <div ref={profileMenuRef} className="relative pl-0.5">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  setProfileMenuOpen((v) => !v);
                }}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                className={cn(
                  "inline-flex items-center gap-2 rounded-full bg-white py-1 pl-1.5 pr-3 shadow-[0_3px_12px_rgba(15,23,42,0.08)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_6px_18px_rgba(15,23,42,0.12)] dark:bg-[#1D182F] dark:shadow-black/45 cursor-pointer",
                  profileMenuOpen && "ring-2 ring-[#592CE5]/30"
                )}
              >
                <Avatar name={user.fullName} src={user.avatarUrl} size="sm" />
                <div className="hidden sm:block text-left leading-tight">
                  <p className="text-xs font-semibold text-foreground">{user.fullName}</p>
                  <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#95C91A] dark:bg-[#D5FA73]" />
                    {ROLE_META[user.roleKey].label}
                  </p>
                </div>
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 text-muted-foreground transition-transform duration-200",
                    profileMenuOpen && "rotate-180 text-foreground"
                  )}
                />
              </button>

              <AnimatePresence>
                {profileMenuOpen && (
                  <motion.div
                    role="menu"
                    initial={{ opacity: 0, y: 6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.96 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute right-0 top-11 z-50 w-52 overflow-hidden rounded-2xl border border-border/90 bg-surface/95 p-1.5 shadow-xl shadow-[#3E346F]/10 backdrop-blur-2xl dark:bg-[#191427]/95 dark:shadow-black/50"
                  >
                    {user.roleKey === "art_director" && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            triggerPortalCurtain();
                            notifyRouteHint({ kind: "curtain" });
                            router.push("/art-director?view=users");
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted cursor-pointer"
                        >
                          <Users className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
                          <span>Role Assign</span>
                        </button>
                        <div className="my-1 h-px bg-border/60" />
                      </>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        void handleLogout();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-rose-600 transition-colors hover:bg-rose-500/10 dark:text-rose-400 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign out</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        <AnimatePresence>
          {searchOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="border-t border-border/60 bg-surface/90"
            >
              <div className="relative mx-auto max-w-2xl px-4 py-3">
                <div className="relative flex items-center gap-2">
                  <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search projects, clients, assets, prompts..."
                    className="h-9 pl-9 pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      setSearchQuery("");
                    }}
                    className="absolute right-2.5 text-muted-foreground hover:text-foreground"
                    aria-label="Close search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {visibleSearchResults && (
                  <div className="mt-2 max-h-80 overflow-y-auto rounded-2xl border border-border bg-surface p-3 shadow-xl text-xs space-y-3">
                    {visibleSearchResults.projects.length === 0 &&
                    visibleSearchResults.assets.length === 0 &&
                    visibleSearchResults.prompts.length === 0 ? (
                      <p className="p-2 text-center text-muted-foreground">
                        No matching records found.
                      </p>
                    ) : (
                      <>
                        {visibleSearchResults.projects.length > 0 && (
                          <div>
                            <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Projects
                            </p>
                            {visibleSearchResults.projects.map((p) => (
                              <Link
                                key={p.id}
                                href={`/projects/${p.id}`}
                                onClick={() => {
                                  notifyRouteHint({ kind: "project-open", projectId: p.id });
                                  setSearchOpen(false);
                                }}
                                className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-muted"
                              >
                                <span className="font-medium text-foreground">
                                  {p.client?.businessName || p.title}
                                </span>
                                <span className="text-[11px] text-muted-foreground">{p.title}</span>
                              </Link>
                            ))}
                          </div>
                        )}
                        {visibleSearchResults.assets.length > 0 && (
                          <div>
                            <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Media &amp; Assets
                            </p>
                            {visibleSearchResults.assets.map((a) => (
                              <Link
                                key={a.id}
                                href={`/projects/${a.projectId}`}
                                onClick={() => {
                                  notifyRouteHint({ kind: "project-open", projectId: a.projectId });
                                  setSearchOpen(false);
                                }}
                                className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-muted"
                              >
                                <span className="font-medium">{a.title}</span>
                                <Badge variant="neutral">{a.category}</Badge>
                              </Link>
                            ))}
                          </div>
                        )}
                        {visibleSearchResults.prompts.length > 0 && (
                          <div>
                            <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Prompts
                            </p>
                            {visibleSearchResults.prompts.map((pr) => (
                              <Link
                                key={pr.id}
                                href={`/projects/${pr.projectId}`}
                                onClick={() => {
                                  notifyRouteHint({ kind: "project-open", projectId: pr.projectId });
                                  setSearchOpen(false);
                                }}
                                className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-muted"
                              >
                                <span className="flex items-center gap-1.5 font-medium">
                                  <Sparkles className="h-3 w-3 text-[#592CE5]" />
                                  {pr.title}
                                </span>
                                <span className="text-[11px] text-muted-foreground">{pr.aiTool}</span>
                              </Link>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>
    </>
  );
}
