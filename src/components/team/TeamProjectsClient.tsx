"use client";

import React, { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { FolderKanban, Search } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ProjectTileCard } from "@/components/projects/ProjectTileCard";
import { TILE_STAGGER_CONTAINER } from "@/components/tiles/VerticalTile";
import { Input } from "@/components/ui/input";
import { useWorkspaceSnapshot } from "@/lib/hooks/useWorkspaceSnapshot";
import { cn } from "@/lib/utils";
import { WorkspaceSnapshot } from "@/types/domain";

type TeamTabMode = "all" | "my";
type TeamStatusFilter =
  | "all"
  | "available"
  | "in_progress"
  | "under_review"
  | "revision_required"
  | "completed";

const TEAM_STATUS_FILTERS: Array<{
  key: TeamStatusFilter;
  label: string;
  match: (p: WorkspaceSnapshot["projects"][number]) => boolean;
}> = [
  { key: "all", label: "All Statuses", match: () => true },
  {
    key: "available",
    label: "Available",
    match: (p) => !p.ownerId && p.status === "available",
  },
  {
    key: "in_progress",
    label: "In Progress",
    match: (p) => p.status === "claimed" || p.status === "in_progress",
  },
  {
    key: "under_review",
    label: "Under Review",
    match: (p) =>
      p.status === "submitted" ||
      p.status === "art_director_review" ||
      p.status === "internally_approved",
  },
  {
    key: "revision_required",
    label: "Revision Required",
    match: (p) => p.status === "revision_required",
  },
  {
    key: "completed",
    label: "Completed",
    match: (p) => p.status === "completed",
  },
];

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
    const url = next === "my" ? "/team?tab=my" : "/team";
    router.push(url, { scroll: false });
  }

  const [statusFilter, setStatusFilter] = useState<TeamStatusFilter>("all");
  const [search, setSearch] = useState("");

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
    const statusMatcher =
      TEAM_STATUS_FILTERS.find((f) => f.key === statusFilter)?.match ?? (() => true);
    const q = search.trim().toLowerCase();
    return source.filter((p) => {
      if (!statusMatcher(p)) return false;
      if (!q) return true;
      const brand = (p.client?.businessName || p.title).toLowerCase();
      const owner = (p.owner?.fullName || "").toLowerCase();
      return brand.includes(q) || owner.includes(q) || p.title.toLowerCase().includes(q);
    });
  }, [activeTab, myProjects, projects, search, statusFilter]);

  const isMyTab = activeTab === "my";

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refresh}
    >
      <div className="space-y-6">
        {/* Full Hero Section matching Art Director Projects */}
        <motion.section
          whileHover={{ y: -2 }}
          transition={{ duration: 0.22 }}
          className="group relative overflow-hidden rounded-3xl border border-[#592CE5]/30 bg-surface/90 shadow-xl shadow-[#3E346F]/8 ring-1 ring-inset ring-white/45 backdrop-blur-2xl dark:border-[#EADFFF]/15 dark:bg-[#191427]/90 dark:ring-white/8 dark:shadow-black/45"
        >
          {/* Atmospheric studio backdrop */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={isMyTab ? "/images/tile-production.jpg" : "/images/tile-projects.jpg"}
            alt=""
            aria-hidden
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25 transition-transform duration-500 group-hover:scale-[1.02] dark:opacity-35"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-surface/95 via-surface/85 to-surface/65 dark:from-[#15121F]/95 dark:via-[#15121F]/85 dark:to-[#15121F]/60"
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

              <div className="relative w-full lg:w-72">
                <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search brand or owner..."
                  className="h-10 rounded-full border-border/80 bg-surface/90 pl-10 shadow-sm backdrop-blur-md"
                />
              </div>
            </div>
          </div>
        </motion.section>

        {/* Standalone Header Bar with All Projects / My Projects + Status Detailings */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-surface/85 p-3 shadow-xs backdrop-blur-xl lg:flex-row lg:items-center lg:justify-between dark:bg-[#191427]/85">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "all", label: `All Projects (${projects.length})` },
                { key: "my", label: `My Projects (${myProjects.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => selectTab(tab.key)}
                className={cn(
                  "rounded-full border px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  activeTab === tab.key
                    ? "border-[#3E346F] bg-[#3E346F] text-white shadow-2xs"
                    : "border-border/80 bg-surface/75 text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {TEAM_STATUS_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatusFilter(f.key)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  statusFilter === f.key
                    ? "border-[#592CE5]/40 bg-[#EADFFF] text-[#3E346F] dark:border-[#EADFFF]/25 dark:bg-[#3E346F]/60 dark:text-[#EADFFF]"
                    : "border-border/80 bg-surface/75 text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Projects Tile Grid */}
        {displayedProjects.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border bg-surface/50 p-10 text-center">
            <p className="font-heading text-base font-semibold text-foreground">
              {search.trim()
                ? "No matching projects"
                : isMyTab
                ? "No projects claimed yet"
                : "No published projects yet"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {search.trim()
                ? "Clear your search query to see projects in this view."
                : isMyTab
                ? "Switch to All Projects above and click Take Responsibility inside any available project."
                : "Published projects created by the Art Director will appear here automatically."}
            </p>
          </div>
        ) : (
          <motion.div
            key={`team-grid-${activeTab}`}
            variants={TILE_STAGGER_CONTAINER}
            initial="hidden"
            animate="show"
            className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          >
            {displayedProjects.map((project) => (
              <ProjectTileCard
                key={`${activeTab}-${project.id}`}
                project={project}
                layoutPrefix={activeTab}
              />
            ))}
          </motion.div>
        )}
      </div>
    </AppShell>
  );
}
