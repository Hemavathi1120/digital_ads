"use client";

import React, { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { CalendarClock, FolderKanban, Search } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ProjectTileCard } from "@/components/projects/ProjectTileCard";
import { TILE_STAGGER_CONTAINER } from "@/components/tiles/VerticalTile";
import { Input } from "@/components/ui/input";
import { EASE_CINEMATIC } from "@/lib/navigation/routeTransitionStore";
import { useWorkspaceSnapshot } from "@/lib/hooks/useWorkspaceSnapshot";
import { cn, getDeadlineMeta } from "@/lib/utils";
import { WorkspaceSnapshot } from "@/types/domain";

type TeamTabMode = "all" | "my";

export function TeamProjectsClient({
  initial,
  initialTab = "all",
}: {
  initial: WorkspaceSnapshot;
  initialTab?: TeamTabMode;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, projects, notifications } = snapshot;

  const tabParam = searchParams.get("tab") ?? searchParams.get("view");
  const activeTab: TeamTabMode =
    tabParam === "my" || tabParam === "assigned"
      ? "my"
      : tabParam === "all" || tabParam === "projects"
      ? "all"
      : searchParams.toString() === ""
      ? "all"
      : initialTab;

  function selectTab(next: TeamTabMode) {
    if (next === activeTab) return;
    const url = next === "my" ? "/team?tab=my" : "/team";
    router.replace(url, { scroll: false });
  }

  const [search, setSearch] = useState("");
  const [sortByDeadline, setSortByDeadline] = useState(true);

  const myProjects = useMemo(
    () =>
      projects.filter(
        (p) =>
          p.ownerId === currentUser.id ||
          p.collaboratorIds.includes(currentUser.id)
      ),
    [projects, currentUser.id]
  );

  const displayedProjects = useMemo(() => {
    const source = activeTab === "my" ? myProjects : projects;
    const q = search.trim().toLowerCase();
    const filtered = !q
      ? source
      : source.filter((p) => {
          const brand = (p.client?.businessName || p.title).toLowerCase();
          const owner = (p.owner?.fullName || p.ownerNameFallback || "").toLowerCase();
          const matchesMe =
            p.ownerId === currentUser.id &&
            (q === "you" || q === "me" || q === "claimed by you" || q === "claimed by me");
          return (
            brand.includes(q) ||
            owner.includes(q) ||
            p.title.toLowerCase().includes(q) ||
            matchesMe
          );
        });
    if (!sortByDeadline) return filtered;
    return [...filtered].sort((a, b) => {
      const aDone = a.status === "completed" || a.status === "internally_approved";
      const bDone = b.status === "completed" || b.status === "internally_approved";
      const aMeta = getDeadlineMeta(a.deadline ?? a.client?.deadline, aDone);
      const bMeta = getDeadlineMeta(b.deadline ?? b.client?.deadline, bDone);
      const aRank = aMeta ? aMeta.urgencyRank : aDone ? 200_000 : 50_000;
      const bRank = bMeta ? bMeta.urgencyRank : bDone ? 200_000 : 50_000;
      if (aRank !== bRank) return aRank - bRank;
      return b.lastActivityAt.localeCompare(a.lastActivityAt);
    });
  }, [activeTab, currentUser.id, myProjects, projects, search, sortByDeadline]);

  const isMyTab = activeTab === "my";

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refresh}
      teamActiveTab={activeTab}
      allTasksCount={projects.length}
      myTasksCount={myProjects.length}
      onTeamTabSelect={selectTab}
    >
      <div className="space-y-6">
        {/* Full Hero Section matching Art Director Projects */}
        <motion.section
          whileHover={{ y: -2 }}
          transition={{ duration: 0.22 }}
          className="group relative overflow-hidden rounded-[28px] border border-[#592CE5]/30 bg-surface/92 shadow-[0_14px_38px_-14px_rgba(62,52,111,0.16)] ring-1 ring-inset ring-white/55 backdrop-blur-2xl dark:border-[#EADFFF]/15 dark:bg-[#171324]/92 dark:ring-white/8 dark:shadow-black/50"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-10 top-0 z-10 h-px bg-gradient-to-r from-transparent via-white/80 to-transparent dark:via-white/25"
          />
          {/* Atmospheric studio backdrop */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={isMyTab ? "/images/tile-production.jpg" : "/images/tile-projects.jpg"}
            alt=""
            aria-hidden
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-22 transition-transform duration-500 group-hover:scale-[1.02] dark:opacity-32"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-surface via-surface/88 to-surface/65 dark:from-[#120E1D]/95 dark:via-[#151123]/88 dark:to-[#120E1D]/60"
          />

          <div className="relative z-10 p-6 sm:p-7">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#592CE5]/40 bg-[#592CE5]/15 text-[#592CE5] shadow-sm backdrop-blur-md dark:text-[#EADFFF]">
                  <FolderKanban className="h-7 w-7" />
                </div>
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-2 rounded-full border border-[#592CE5]/30 bg-[#592CE5]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#3E346F] dark:text-[#EADFFF]">
                    <span>Team Studio</span>
                    <span>·</span>
                    <span>{displayedProjects.length} Projects</span>
                  </div>
                  <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                    {isMyTab ? "My Projects" : "Studio Projects"}
                  </h1>
                  <p className="max-w-xl text-xs text-muted-foreground sm:text-sm">
                    {isMyTab
                      ? "Your claimed production workspaces and active deliverables."
                      : "Browse all published client projects, inspect requirements, and take responsibility for available work."}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={() => setSortByDeadline((v) => !v)}
                  className={cn(
                    "inline-flex h-10 items-center justify-center gap-1.5 rounded-full border px-3.5 text-xs font-medium whitespace-nowrap transition-all cursor-pointer backdrop-blur-md",
                    sortByDeadline
                      ? "border-[#592CE5]/45 bg-[#EADFFF]/85 text-[#3E346F] shadow-xs dark:border-[#EADFFF]/30 dark:bg-[#3E346F]/65 dark:text-[#EADFFF]"
                      : "border-border/80 bg-surface/90 text-muted-foreground hover:text-foreground"
                  )}
                  title="Prioritize projects by soonest deadline"
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  <span>{sortByDeadline ? "Deadline Priority" : "Recent First"}</span>
                </button>
                <div className="group relative w-full lg:w-72">
                  <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-muted-foreground transition-colors group-focus-within:text-[#592CE5] dark:group-focus-within:text-[#EADFFF]" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search brand or owner..."
                    className="h-10 rounded-full border-border/80 bg-surface/90 pl-10 shadow-sm backdrop-blur-md"
                  />
                </div>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Projects Tile Grid with Smooth Horizontal Tab Swipe */}
        <div className="relative overflow-x-clip">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={`team-tab-${activeTab}`}
              initial={{ opacity: 0, x: isMyTab ? 44 : -44 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: isMyTab ? -44 : 44 }}
              transition={{ duration: 0.34, ease: EASE_CINEMATIC }}
            >
              {displayedProjects.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-border bg-surface/50 p-10 text-center">
                  <p className="font-heading text-base font-semibold text-foreground">
                    {search.trim()
                      ? "No matching projects"
                      : isMyTab
                      ? "No tasks claimed yet"
                      : "No published tasks yet"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {search.trim()
                      ? "Clear your search query to see tasks in this view."
                      : isMyTab
                      ? "Switch to All Tasks in the header and click Take Responsibility inside any available project."
                      : "Published projects created by the Art Director will appear here automatically."}
                  </p>
                </div>
              ) : (
                <motion.div
                  key={`team-grid-${activeTab}`}
                  variants={TILE_STAGGER_CONTAINER}
                  initial="hidden"
                  animate="show"
                  className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
                >
                  {displayedProjects.map((project) => (
                    <ProjectTileCard
                      key={`${activeTab}-${project.id}`}
                      project={project}
                      currentUserId={currentUser.id}
                      layoutPrefix={activeTab}
                      projectHrefQuery={activeTab === "my" ? "?from=my" : ""}
                    />
                  ))}
                </motion.div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </AppShell>
  );
}
