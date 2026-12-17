"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  Users,
  Briefcase,
  FolderKanban,
  Layers,
  CheckSquare,
  BarChart3,
  History,
  Bell,
  Search,
  Sun,
  Moon,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Palette,
  Sparkles,
  FileCheck2,
  FolderOpen,
} from "lucide-react";
import { DataI2ILogo } from "@/components/brand/DataI2ILogo";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useAppContext } from "@/components/providers/AppProviders";
import { useRealtimeSync } from "@/lib/hooks/useRealtimeSync";
import { cn, formatRelativeTime } from "@/lib/utils";
import {
  AssetItem,
  Client,
  EnrichedProject,
  NotificationItem,
  Profile,
  PromptRecord,
  ROLE_META,
  RoleKey,
} from "@/types/domain";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_BY_ROLE: Record<RoleKey, NavItem[]> = {
  sme: [
    { label: "Executive Dashboard", href: "/sme", icon: LayoutDashboard },
    { label: "User Management", href: "/sme/users", icon: Users },
    { label: "Approvals & Forward", href: "/sme/approvals", icon: FileCheck2 },
    { label: "Clients", href: "/sme/clients", icon: Briefcase },
    { label: "All Projects", href: "/sme/projects", icon: FolderKanban },
    { label: "Services & Depts", href: "/sme/services", icon: Layers },
    { label: "Reports & Analytics", href: "/sme/reports", icon: BarChart3 },
    { label: "Activity History", href: "/sme/activity", icon: History },
  ],
  art_director: [
    { label: "Creative Dashboard", href: "/art-director", icon: LayoutDashboard },
    { label: "Clients", href: "/art-director/clients", icon: Briefcase },
    { label: "Projects", href: "/art-director/projects", icon: FolderKanban },
    { label: "Review Centre", href: "/art-director/reviews", icon: CheckSquare },
    { label: "Team Overview", href: "/art-director/team", icon: Users },
    { label: "Asset Library", href: "/art-director/assets", icon: FolderOpen },
  ],
  team_member: [
    { label: "Project Marketplace", href: "/team", icon: FolderKanban },
  ],
  client: [
    { label: "My Projects", href: "/client", icon: Palette },
  ],
};

interface AppShellProps {
  user: Profile;
  mode: "supabase" | "preview";
  initialNotifications?: NotificationItem[];
  onRealtimeRefresh?: () => void;
  children: React.ReactNode;
}

export function AppShell({
  user,
  mode,
  initialNotifications = [],
  onRealtimeRefresh,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useAppContext();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [markedAllReadAt, setMarkedAllReadAt] = useState<number | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<{
    projects: EnrichedProject[];
    clients: Client[];
    assets: AssetItem[];
    prompts: PromptRecord[];
  } | null>(null);

  const notifications = markedAllReadAt
    ? initialNotifications.map((n) =>
        new Date(n.createdAt).getTime() <= markedAllReadAt ? { ...n, isRead: true } : n
      )
    : initialNotifications;

  const handleRefresh = useCallback(() => {
    if (onRealtimeRefresh) {
      onRealtimeRefresh();
    } else {
      router.refresh();
    }
  }, [onRealtimeRefresh, router]);

  useRealtimeSync(mode, handleRefresh);

  useEffect(() => {
    if (!searchQuery.trim()) return;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(searchQuery.trim())}`);
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data);
        }
      } catch {
        // Ignore transient search errors
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  async function markAllRead() {
    setMarkedAllReadAt(Date.now());
    await fetch("/api/notifications", { method: "PATCH", body: JSON.stringify({}) });
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const navItems = NAV_BY_ROLE[user.roleKey] ?? [];
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 76 : 244 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className="hidden md:flex shrink-0 flex-col border-r border-border bg-surface/90 backdrop-blur-md"
      >
        <div className="flex h-16 items-center justify-between border-b border-border px-4">
          <DataI2ILogo collapsed={collapsed} />
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href !== "/sme" &&
                item.href !== "/art-director" &&
                item.href !== "/team" &&
                item.href !== "/client" &&
                pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150",
                  active
                    ? "bg-[#3E346F] text-white shadow-sm dark:bg-[#554985]"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
                title={collapsed ? item.label : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-3">
          <div
            className={cn(
              "flex items-center gap-2.5 rounded-xl bg-muted/60 p-2.5",
              collapsed && "justify-center"
            )}
          >
            <Avatar name={user.fullName} src={user.avatarUrl} size="sm" />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-foreground">{user.fullName}</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {ROLE_META[user.roleKey].label}
                </p>
              </div>
            )}
          </div>
        </div>
      </motion.aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex md:hidden"
          >
            <div
              className="fixed inset-0 bg-[#15121F]/60 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.22 }}
              className="relative z-10 flex w-64 flex-col border-r border-border bg-surface p-4"
            >
              <div className="mb-5 flex items-center justify-between">
                <DataI2ILogo />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="flex-1 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium",
                        active
                          ? "bg-[#3E346F] text-white"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {mode === "preview" && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300/60 bg-amber-50/90 px-4 py-1.5 text-[11px] text-amber-950 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-100">
            <span className="font-medium">
              Development Preview Mode — Supabase env credentials are not set. Data persists in local preview store.
            </span>
            <Badge variant="amber">Preview Mode</Badge>
          </div>
        )}

        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-surface/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-muted-foreground hover:bg-muted md:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (!val.trim()) setSearchResults(null);
                  setSearchOpen(true);
                }}
                placeholder={
                  user.roleKey === "client"
                    ? "Search your projects & assets..."
                    : "Global search: projects, clients, assets, prompts..."
                }
                className="h-9 pl-9 bg-muted/60 border-transparent focus:border-border focus:bg-surface"
              />
              {searchOpen && searchResults && searchQuery.trim() && (
                <div className="absolute left-0 right-0 top-11 z-40 max-h-96 overflow-y-auto rounded-2xl border border-border bg-surface p-3 shadow-xl">
                  {searchResults.projects.length === 0 &&
                  searchResults.clients.length === 0 &&
                  searchResults.assets.length === 0 &&
                  searchResults.prompts.length === 0 ? (
                    <p className="p-2 text-xs text-muted-foreground">
                      No matching authorized records found.
                    </p>
                  ) : (
                    <div className="space-y-3 text-xs">
                      {searchResults.projects.length > 0 && (
                        <div>
                          <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Projects
                          </p>
                          {searchResults.projects.map((p) => (
                            <Link
                              key={p.id}
                              href={
                                user.roleKey === "client"
                                  ? `/client/projects/${p.id}`
                                  : `/projects/${p.id}`
                              }
                              className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-muted"
                            >
                              <span className="font-medium text-foreground">{p.title}</span>
                              <span className="text-[11px] text-muted-foreground">
                                {p.client?.businessName}
                              </span>
                            </Link>
                          ))}
                        </div>
                      )}
                      {searchResults.assets.length > 0 && (
                        <div>
                          <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Assets
                          </p>
                          {searchResults.assets.map((a) => (
                            <Link
                              key={a.id}
                              href={
                                user.roleKey === "client"
                                  ? `/client/projects/${a.projectId}`
                                  : `/projects/${a.projectId}?tab=assets`
                              }
                              className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-muted"
                            >
                              <span className="font-medium">{a.title}</span>
                              <Badge variant="neutral">{a.category}</Badge>
                            </Link>
                          ))}
                        </div>
                      )}
                      {searchResults.prompts.length > 0 && (
                        <div>
                          <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Prompts
                          </p>
                          {searchResults.prompts.map((pr) => (
                            <Link
                              key={pr.id}
                              href={`/projects/${pr.projectId}?tab=prompts`}
                              className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-muted"
                            >
                              <span className="flex items-center gap-1.5 font-medium">
                                <Sparkles className="h-3 w-3 text-primary" />
                                {pr.title}
                              </span>
                              <span className="text-[11px] text-muted-foreground">{pr.aiTool}</span>
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              className="hidden sm:flex items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-1 text-[11px] text-muted-foreground"
              title="Real-time updates connected"
            >
              <span className="h-2 w-2 rounded-full bg-[#D5FA73] ring-2 ring-[#3E346F]/30" />
              <span>Live</span>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative rounded-xl border border-border bg-surface p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#D5FA73] px-1 text-[10px] font-bold text-[#15121F]">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-11 z-40 w-80 rounded-2xl border border-border bg-surface p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between px-1">
                    <span className="font-display text-xs font-semibold">Notifications</span>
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
                      notifications.slice(0, 12).map((n) => (
                        <Link
                          key={n.id}
                          href={n.link || "#"}
                          onClick={() => setNotifOpen(false)}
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
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-xl border border-border bg-surface p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

