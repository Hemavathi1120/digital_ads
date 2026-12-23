"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FolderKanban,
  Mail,
  Search,
  ShieldCheck,
  UserCheck,
  UserMinus,
  Users,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn, formatDateTime, formatRelativeTime, getDeadlineMeta } from "@/lib/utils";
import {
  ActivityLog,
  ApprovedUserInvitation,
  DEPARTMENT_META,
  EnrichedProject,
  PROJECT_STATUS_META,
  Profile,
  ROLE_META,
  getPreferredTrackLabel,
} from "@/types/domain";

type RosterFilter = "all" | "active" | "inactive" | "working" | "idle" | "pending";
type ProjectMappingFilter = "all" | "claimed" | "unassigned" | "review" | "completed" | "draft";

interface TeamMappingDashboardProps {
  profiles: Profile[];
  projects: EnrichedProject[];
  invitations: ApprovedUserInvitation[];
  activityLogs: ActivityLog[];
  initialMemberId?: string | null;
}

function getDeptLabels(profile: Profile): string[] {
  if (profile.roleKey === "art_director") return ["Agency Admin"];
  const keys =
    profile.departmentKeys?.length > 0
      ? profile.departmentKeys
      : profile.departmentKey
      ? [profile.departmentKey]
      : [];
  return keys.length > 0
    ? keys.map((k) => DEPARTMENT_META[k]?.label ?? k)
    : ["General"];
}

function resolveProjectOwner(project: EnrichedProject, profileMap: Map<string, Profile>) {
  const owner =
    project.owner ??
    (project.ownerId ? profileMap.get(project.ownerId) ?? null : null);
  const ownerName = owner?.fullName ?? project.ownerNameFallback ?? null;
  return { owner, ownerName };
}

function resolveProjectAssigner(project: EnrichedProject, profileMap: Map<string, Profile>) {
  return (
    project.responsibleArtDirector ??
    (project.responsibleArtDirectorId
      ? profileMap.get(project.responsibleArtDirectorId) ?? null
      : null) ??
    (project.createdBy ? profileMap.get(project.createdBy) ?? null : null) ??
    project.client?.responsibleArtDirector ??
    null
  );
}

export function TeamMappingDashboard({
  profiles,
  projects,
  invitations,
  activityLogs,
  initialMemberId = null,
}: TeamMappingDashboardProps) {
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>("all");
  const [projectFilter, setProjectFilter] = useState<ProjectMappingFilter>("all");
  const [search, setSearch] = useState("");
  const [focusedMemberId, setFocusedMemberId] = useState<string | null>(initialMemberId);

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const pendingInvites = useMemo(
    () => invitations.filter((i) => i.status === "pending"),
    [invitations]
  );

  // Per-member enriched workload & activity stats
  const memberRows = useMemo(() => {
    return profiles.map((member) => {
      const ownedProjects = projects.filter((p) => {
        if (p.ownerId === member.id) return true;
        if (!p.ownerId && p.ownerNameFallback && p.ownerNameFallback === member.fullName) {
          return true;
        }
        return false;
      });
      const collaboratingProjects = projects.filter(
        (p) => p.ownerId !== member.id && p.collaboratorIds.includes(member.id)
      );
      const createdOrDirectedProjects = projects.filter(
        (p) =>
          p.createdBy === member.id ||
          p.responsibleArtDirectorId === member.id
      );

      const activeOwned = ownedProjects.filter(
        (p) => p.status !== "completed" && p.status !== "internally_approved"
      );
      const completedOwned = ownedProjects.filter(
        (p) => p.status === "completed" || p.status === "internally_approved"
      );
      const reviewOwned = ownedProjects.filter(
        (p) => p.status === "submitted" || p.status === "art_director_review"
      );
      const revisionOwned = ownedProjects.filter((p) => p.status === "revision_required");

      const recentLog =
        activityLogs.find(
          (log) =>
            log.actorId === member.id ||
            log.actorName.toLowerCase() === member.fullName.toLowerCase()
        ) ?? null;

      return {
        member,
        deptLabels: getDeptLabels(member),
        ownedProjects,
        collaboratingProjects,
        createdOrDirectedProjects,
        activeOwned,
        completedOwned,
        reviewOwned,
        revisionOwned,
        recentLog,
      };
    });
  }, [activityLogs, profiles, projects]);

  const stats = useMemo(() => {
    const activeMembers = profiles.filter((p) => p.isActive && p.isApproved);
    const inactiveMembers = profiles.filter((p) => !p.isActive || !p.isApproved);
    const workingMembers = memberRows.filter(
      (r) => r.member.isActive && r.activeOwned.length > 0
    );
    const claimedProjects = projects.filter(
      (p) => Boolean(p.ownerId || p.ownerNameFallback || p.status !== "available")
    );
    const unassignedProjects = projects.filter(
      (p) =>
        p.publicationStatus === "published" &&
        !p.ownerId &&
        !p.ownerNameFallback &&
        p.status === "available"
    );
    const reviewOrRevision = projects.filter(
      (p) =>
        p.status === "submitted" ||
        p.status === "art_director_review" ||
        p.status === "revision_required"
    );
    const completedProjects = projects.filter(
      (p) => p.status === "completed" || p.status === "internally_approved"
    );

    return {
      totalProfiles: profiles.length,
      activeCount: activeMembers.length,
      inactiveCount: inactiveMembers.length,
      workingCount: workingMembers.length,
      pendingInviteCount: pendingInvites.length,
      claimedCount: claimedProjects.length,
      unassignedCount: unassignedProjects.length,
      reviewOrRevisionCount: reviewOrRevision.length,
      completedCount: completedProjects.length,
    };
  }, [memberRows, pendingInvites.length, profiles, projects]);

  const filteredMemberRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memberRows.filter((row) => {
      const m = row.member;
      if (focusedMemberId && m.id !== focusedMemberId) return false;

      if (rosterFilter === "active" && !(m.isActive && m.isApproved)) return false;
      if (rosterFilter === "inactive" && m.isActive && m.isApproved) return false;
      if (rosterFilter === "working" && row.activeOwned.length === 0) return false;
      if (rosterFilter === "idle" && (row.activeOwned.length > 0 || !m.isActive)) return false;
      if (rosterFilter === "pending") return false;

      if (!q) return true;
      const matchesOwned = row.ownedProjects.some(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.client?.businessName ?? "").toLowerCase().includes(q)
      );
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        row.deptLabels.some((d) => d.toLowerCase().includes(q)) ||
        matchesOwned
      );
    });
  }, [focusedMemberId, memberRows, rosterFilter, search]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      const { owner, ownerName } = resolveProjectOwner(p, profileMap);
      const assigner = resolveProjectAssigner(p, profileMap);
      const isDraft = p.publicationStatus === "draft";
      const isCompleted = p.status === "completed" || p.status === "internally_approved";
      const isUnassigned = !isDraft && !owner && !ownerName && p.status === "available";
      const isClaimed = Boolean(owner || ownerName) || (!isDraft && p.status !== "available");
      const isReview =
        p.status === "submitted" ||
        p.status === "art_director_review" ||
        p.status === "revision_required";

      if (focusedMemberId) {
        const matchesMember =
          owner?.id === focusedMemberId ||
          p.collaboratorIds.includes(focusedMemberId) ||
          assigner?.id === focusedMemberId;
        if (!matchesMember) return false;
      }

      if (projectFilter === "claimed" && !isClaimed) return false;
      if (projectFilter === "unassigned" && !isUnassigned) return false;
      if (projectFilter === "review" && !isReview) return false;
      if (projectFilter === "completed" && !isCompleted) return false;
      if (projectFilter === "draft" && !isDraft) return false;

      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        (p.client?.businessName ?? "").toLowerCase().includes(q) ||
        (ownerName ?? "").toLowerCase().includes(q) ||
        (assigner?.fullName ?? "").toLowerCase().includes(q)
      );
    });
  }, [focusedMemberId, profileMap, projectFilter, projects, search]);

  const focusedMember = focusedMemberId ? profileMap.get(focusedMemberId) ?? null : null;

  return (
    <div className="space-y-6">
      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-border/80 bg-surface/90 p-3.5 shadow-2xs backdrop-blur-xl dark:bg-[#171324]/90">
          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Active Team</span>
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
          </div>
          <p className="mt-1 font-heading text-2xl font-bold text-foreground">
            {stats.activeCount}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {stats.workingCount} actively working
          </p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-surface/90 p-3.5 shadow-2xs backdrop-blur-xl dark:bg-[#171324]/90">
          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Inactive / Unapproved</span>
            <UserMinus className="h-3.5 w-3.5 text-rose-500" />
          </div>
          <p className="mt-1 font-heading text-2xl font-bold text-foreground">
            {stats.inactiveCount}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {stats.pendingInviteCount} pending invites
          </p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-surface/90 p-3.5 shadow-2xs backdrop-blur-xl dark:bg-[#171324]/90">
          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Claimed Tasks</span>
            <UserCheck className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#EADFFF]" />
          </div>
          <p className="mt-1 font-heading text-2xl font-bold text-foreground">
            {stats.claimedCount}
          </p>
          <p className="text-[11px] text-muted-foreground">Responsibility taken</p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-surface/90 p-3.5 shadow-2xs backdrop-blur-xl dark:bg-[#171324]/90">
          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Unassigned</span>
            <Clock className="h-3.5 w-3.5 text-amber-500" />
          </div>
          <p className="mt-1 font-heading text-2xl font-bold text-foreground">
            {stats.unassignedCount}
          </p>
          <p className="text-[11px] text-muted-foreground">Available to claim</p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-surface/90 p-3.5 shadow-2xs backdrop-blur-xl dark:bg-[#171324]/90">
          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Review / Revision</span>
            <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
          </div>
          <p className="mt-1 font-heading text-2xl font-bold text-foreground">
            {stats.reviewOrRevisionCount}
          </p>
          <p className="text-[11px] text-muted-foreground">Awaiting AD / rework</p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-surface/90 p-3.5 shadow-2xs backdrop-blur-xl dark:bg-[#171324]/90">
          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Completed</span>
            <CheckCircle2 className="h-3.5 w-3.5 text-[#95C91A] dark:text-[#D5FA73]" />
          </div>
          <p className="mt-1 font-heading text-2xl font-bold text-foreground">
            {stats.completedCount}
          </p>
          <p className="text-[11px] text-muted-foreground">Of {projects.length} total</p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-surface/88 p-3.5 shadow-xs backdrop-blur-xl lg:flex-row lg:items-center lg:justify-between dark:bg-[#171324]/88">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "all", label: `All Members (${profiles.length})` },
              { key: "active", label: `Active (${stats.activeCount})` },
              { key: "inactive", label: `Inactive (${stats.inactiveCount})` },
              { key: "working", label: `Assigned Work (${stats.workingCount})` },
              { key: "idle", label: "Idle" },
              { key: "pending", label: `Pending Invites (${stats.pendingInviteCount})` },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => {
                setFocusedMemberId(null);
                setRosterFilter(f.key);
              }}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-all cursor-pointer",
                rosterFilter === f.key && !focusedMemberId
                  ? "border-[#3E346F] bg-gradient-to-b from-[#4B3E87] to-[#3E346F] text-white shadow-xs"
                  : "border-border/75 bg-surface/75 text-muted-foreground hover:text-foreground dark:bg-[#1F1A30]/75"
              )}
            >
              {f.label}
            </button>
          ))}
          {focusedMember && (
            <button
              type="button"
              onClick={() => setFocusedMemberId(null)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#592CE5]/45 bg-[#EADFFF]/80 px-3 py-1 text-xs font-semibold text-[#3E346F] dark:bg-[#592CE5]/30 dark:text-[#EADFFF] cursor-pointer"
            >
              <span>Filtered: {focusedMember.fullName}</span>
              <span>×</span>
            </button>
          )}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search member, email, client or task..."
            className="h-9 rounded-full bg-surface/90 pl-9"
          />
        </div>
      </div>

      {/* SECTION 1: Member Activity & Responsibility Details */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#592CE5] dark:text-[#EADFFF]" />
            <h2 className="font-heading text-base font-bold text-foreground">
              Team Roster — Active Status &amp; Assigned Responsibilities
            </h2>
          </div>
          <span className="text-xs text-muted-foreground">
            Click any project pill to inspect or reassign
          </span>
        </div>

        {rosterFilter === "pending" ? (
          pendingInvites.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-surface/50 p-6 text-center text-xs text-muted-foreground">
              No pending invitations right now.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {pendingInvites.map((inv) => {
                const inviter = inv.invitedBy ? profileMap.get(inv.invitedBy) : null;
                return (
                  <div
                    key={inv.id}
                    className="rounded-2xl border border-border/80 bg-surface/90 p-4 shadow-2xs dark:bg-[#171324]/90"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-heading text-sm font-bold text-foreground">
                          {inv.fullName}
                        </p>
                        <p className="text-xs text-muted-foreground">{inv.email}</p>
                      </div>
                      <Badge variant="amber">Pending Setup</Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span>Role: {ROLE_META[inv.roleKey]?.label}</span>
                      <span>·</span>
                      <span>
                        Dept:{" "}
                        {inv.departmentKey
                          ? DEPARTMENT_META[inv.departmentKey]?.label ?? inv.departmentKey
                          : "General"}
                      </span>
                      <span>·</span>
                      <span>Invited by: {inviter?.fullName ?? "Art Director"}</span>
                      <span>·</span>
                      <span>Sent {formatRelativeTime(inv.createdAt)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : filteredMemberRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface/50 p-6 text-center text-xs text-muted-foreground">
            No team members match this filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {filteredMemberRows.map((row) => {
              const {
                member,
                deptLabels,
                ownedProjects,
                collaboratingProjects,
                createdOrDirectedProjects,
                activeOwned,
                completedOwned,
                recentLog,
              } = row;
              const isOnlineActive = member.isActive && member.isApproved;

              return (
                <div
                  key={member.id}
                  className={cn(
                    "rounded-2xl border p-4 shadow-2xs backdrop-blur-xl transition-all",
                    isOnlineActive
                      ? "border-border/85 bg-surface/92 dark:bg-[#171324]/92"
                      : "border-rose-500/30 bg-rose-500/[0.03] dark:border-rose-400/25 dark:bg-[#1B131E]/85"
                  )}
                >
                  {/* Top Identity Row */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="relative shrink-0">
                        <Avatar name={member.fullName} src={member.avatarUrl} size="md" />
                        <span
                          title={isOnlineActive ? "Account Active" : "Account Inactive"}
                          className={cn(
                            "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface dark:border-[#171324]",
                            isOnlineActive ? "bg-emerald-500" : "bg-rose-500"
                          )}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-heading text-sm font-bold text-foreground truncate">
                            {member.fullName}
                          </h3>
                          <Badge variant={isOnlineActive ? "lime" : "danger"}>
                            {member.isActive
                              ? member.isApproved
                                ? "Active"
                                : "Unapproved"
                              : "Inactive"}
                          </Badge>
                          <Badge variant={member.roleKey === "art_director" ? "indigo" : "neutral"}>
                            {ROLE_META[member.roleKey]?.label}
                          </Badge>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1 truncate">
                            <Mail className="h-3 w-3 shrink-0" />
                            {member.email}
                          </span>
                          <span>·</span>
                          <span>{deptLabels.join(", ")}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right text-[11px]">
                      <p className="font-medium text-foreground">
                        {member.lastLoginAt
                          ? `Last sign-in ${formatRelativeTime(member.lastLoginAt)}`
                          : "Never signed in"}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {member.lastLoginAt
                          ? formatDateTime(member.lastLoginAt)
                          : `Joined ${formatRelativeTime(member.createdAt)}`}
                      </p>
                    </div>
                  </div>

                  {/* Workload Tally */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="rounded-full bg-[#3E346F]/10 px-2.5 py-0.5 font-semibold text-[#3E346F] dark:bg-white/10 dark:text-[#EADFFF]">
                      {activeOwned.length} Active Owned
                    </span>
                    <span className="rounded-full bg-[#D5FA73]/25 px-2.5 py-0.5 font-semibold text-[#15121F] dark:bg-[#D5FA73]/15 dark:text-[#D5FA73]">
                      {completedOwned.length} Completed
                    </span>
                    {collaboratingProjects.length > 0 && (
                      <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium text-foreground">
                        {collaboratingProjects.length} Collaborating
                      </span>
                    )}
                    {member.roleKey === "art_director" && (
                      <span className="rounded-full bg-[#592CE5]/15 px-2.5 py-0.5 font-medium text-[#592CE5] dark:text-[#EADFFF]">
                        {createdOrDirectedProjects.length} Directed / Published
                      </span>
                    )}
                  </div>

                  {/* Taken Responsibility Project List */}
                  <div className="mt-3 space-y-1.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Taken Responsibility ({ownedProjects.length})
                    </p>
                    {ownedProjects.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-border/70 px-3 py-2 text-xs text-muted-foreground">
                        {member.roleKey === "art_director"
                          ? "Oversees published client briefs and reviews team deliverables."
                          : "No tasks currently claimed by this member."}
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {ownedProjects.map((p) => {
                          const assigner = resolveProjectAssigner(p, profileMap);
                          const isDone =
                            p.status === "completed" || p.status === "internally_approved";
                          const dlMeta = getDeadlineMeta(
                            p.deadline ?? p.client?.deadline,
                            isDone
                          );
                          const statusMeta = PROJECT_STATUS_META[p.status];
                          return (
                            <Link
                              key={p.id}
                              href={`/projects/${p.id}`}
                              className="group flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/35 px-3 py-2 text-xs transition-colors hover:border-[#592CE5]/45 hover:bg-muted/65"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-foreground truncate">
                                    {p.client?.businessName || p.title}
                                  </span>
                                  {p.client?.businessName && p.title !== p.client.businessName && (
                                    <span className="text-[11px] text-muted-foreground truncate">
                                      · {p.title}
                                    </span>
                                  )}
                                  <Badge variant={statusMeta?.tone ?? "indigo"}>
                                    {statusMeta?.label ?? p.status}
                                  </Badge>
                                  <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">
                                    {p.progress}%
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground">
                                  <span>
                                    Assigned/Published by:{" "}
                                    <strong className="font-medium text-foreground/90">
                                      {assigner?.fullName ?? "Art Director"}
                                    </strong>
                                  </span>
                                  {p.claimedAt && (
                                    <span>
                                      · Claimed {formatRelativeTime(p.claimedAt)} (
                                      {formatDateTime(p.claimedAt)})
                                    </span>
                                  )}
                                  {dlMeta && (
                                    <span
                                      className={cn(
                                        "inline-flex items-center gap-1 font-medium",
                                        dlMeta.tone === "danger"
                                          ? "text-rose-600 dark:text-rose-300"
                                          : dlMeta.tone === "amber"
                                          ? "text-amber-600 dark:text-amber-300"
                                          : ""
                                      )}
                                    >
                                      · <CalendarClock className="h-3 w-3" /> {dlMeta.shortLabel}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Latest Activity Footer */}
                  {recentLog && (
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                      <span className="truncate">
                        Latest action:{" "}
                        <strong className="font-medium text-foreground">
                          {recentLog.action.replace(/_/g, " ")}
                        </strong>{" "}
                        {recentLog.details ? `— ${recentLog.details}` : ""}
                      </span>
                      <span className="shrink-0">{formatRelativeTime(recentLog.createdAt)}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SECTION 2: Complete Project -> Assigner -> Owner Responsibility Mapping Table */}
      <section className="space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4 text-[#592CE5] dark:text-[#EADFFF]" />
            <h2 className="font-heading text-base font-bold text-foreground">
              Complete Project Responsibility Map ({filteredProjects.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "all", label: "All" },
                { key: "claimed", label: "Claimed" },
                { key: "unassigned", label: "Unassigned" },
                { key: "review", label: "Review / Revision" },
                { key: "completed", label: "Completed" },
                { key: "draft", label: "Drafts" },
              ] as const
            ).map((pf) => (
              <button
                key={pf.key}
                type="button"
                onClick={() => setProjectFilter(pf.key)}
                className={cn(
                  "rounded-full border px-3 py-1 text-[11px] font-medium transition-all cursor-pointer",
                  projectFilter === pf.key
                    ? "border-[#592CE5] bg-[#592CE5] text-white"
                    : "border-border/75 bg-surface/75 text-muted-foreground hover:text-foreground"
                )}
              >
                {pf.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-border/80 bg-surface/92 shadow-xs backdrop-blur-xl dark:bg-[#171324]/92">
          <table className="w-full min-w-[920px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-muted/40 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">Client &amp; Project</th>
                <th className="px-4 py-3">Assigned / Published By</th>
                <th className="px-4 py-3">Responsibility Taken By</th>
                <th className="px-4 py-3">Track &amp; Deadline</th>
                <th className="px-4 py-3">Status &amp; Progress</th>
                <th className="px-4 py-3">Latest Activity</th>
                <th className="px-4 py-3 text-right">Open</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filteredProjects.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                    No projects match this filter.
                  </td>
                </tr>
              ) : (
                filteredProjects.map((p) => {
                  const assigner = resolveProjectAssigner(p, profileMap);
                  const { owner, ownerName } = resolveProjectOwner(p, profileMap);
                  const isDraft = p.publicationStatus === "draft";
                  const isDone =
                    p.status === "completed" || p.status === "internally_approved";
                  const dlMeta = getDeadlineMeta(
                    p.deadline ?? p.client?.deadline,
                    isDone
                  );
                  const statusMeta = PROJECT_STATUS_META[p.status];
                  const latestProjectLog =
                    activityLogs.find((a) => a.projectId === p.id) ?? null;

                  return (
                    <tr
                      key={p.id}
                      className="transition-colors hover:bg-muted/30"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          {p.client?.logoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={p.client.logoUrl}
                              alt={p.client.businessName}
                              className="h-8 w-8 shrink-0 rounded-lg border border-border object-cover"
                            />
                          ) : (
                            <Avatar name={p.client?.businessName || p.title} size="sm" />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground truncate max-w-[180px]">
                              {p.client?.businessName || p.title}
                            </p>
                            <p className="text-[11px] text-muted-foreground truncate max-w-[180px]">
                              {p.title}
                              {isDraft ? " (Draft)" : ""}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Avatar
                            name={assigner?.fullName ?? "Art Director"}
                            src={assigner?.avatarUrl}
                            size="sm"
                            className="h-6 w-6 text-[10px]"
                          />
                          <div>
                            <p className="font-medium text-foreground">
                              {assigner?.fullName ?? "Art Director"}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {p.publishedAt
                                ? `Published ${formatRelativeTime(p.publishedAt)}`
                                : `Created ${formatRelativeTime(p.createdAt)}`}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        {owner || ownerName ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <div className="relative">
                                <Avatar
                                  name={ownerName ?? "Member"}
                                  src={owner?.avatarUrl}
                                  size="sm"
                                  className="h-6 w-6 text-[10px]"
                                />
                                {owner && (
                                  <span
                                    className={cn(
                                      "absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-surface",
                                      owner.isActive ? "bg-emerald-500" : "bg-rose-500"
                                    )}
                                  />
                                )}
                              </div>
                              <div>
                                <p className="font-semibold text-foreground">
                                  {ownerName}
                                  {owner && !owner.isActive ? " (Inactive)" : ""}
                                </p>
                                <p className="text-[10px] text-muted-foreground">
                                  {p.claimedAt
                                    ? `Claimed ${formatRelativeTime(p.claimedAt)} · ${formatDateTime(p.claimedAt)}`
                                    : owner
                                    ? getDeptLabels(owner).join(", ")
                                    : "Responsible owner"}
                                </p>
                              </div>
                            </div>
                            {p.collaborators.length > 0 && (
                              <p className="text-[10px] text-muted-foreground">
                                + Collaborators:{" "}
                                {p.collaborators.map((c) => c.fullName).join(", ")}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                            <Clock className="h-3 w-3" />
                            Unassigned — Awaiting claim
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap gap-1">
                            {p.departments.length > 0 ? (
                              p.departments.map((d) => (
                                <span
                                  key={d.id}
                                  className="rounded-full bg-[#3E346F]/10 px-2 py-0.5 text-[10px] font-medium text-[#3E346F] dark:bg-white/10 dark:text-[#EADFFF]"
                                >
                                  {getPreferredTrackLabel(d.departmentKey)}
                                </span>
                              ))
                            ) : (
                              <span className="text-[11px] text-muted-foreground capitalize">
                                {p.priority} priority
                              </span>
                            )}
                          </div>
                          {dlMeta && (
                            <p
                              className={cn(
                                "inline-flex items-center gap-1 text-[11px] font-semibold",
                                dlMeta.tone === "danger"
                                  ? "text-rose-600 dark:text-rose-300"
                                  : dlMeta.tone === "amber"
                                  ? "text-amber-600 dark:text-amber-300"
                                  : "text-muted-foreground"
                              )}
                            >
                              <CalendarClock className="h-3 w-3" />
                              {dlMeta.shortLabel}
                            </p>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="space-y-1">
                          <Badge variant={isDraft ? "neutral" : statusMeta?.tone ?? "indigo"}>
                            {isDraft ? "Draft" : statusMeta?.label ?? p.status}
                          </Badge>
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-border/60">
                              <div
                                className={cn(
                                  "h-full rounded-full",
                                  isDone
                                    ? "bg-[#95C91A] dark:bg-[#D5FA73]"
                                    : p.status === "revision_required"
                                    ? "bg-amber-500"
                                    : "bg-[#592CE5]"
                                )}
                                style={{ width: `${Math.min(100, Math.max(0, p.progress))}%` }}
                              />
                            </div>
                            <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">
                              {p.progress}%
                            </span>
                          </div>
                          {p.blockingReason && (
                            <p className="text-[10px] text-rose-500 truncate max-w-[160px]">
                              Blocked: {p.blockingReason}
                            </p>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        {latestProjectLog ? (
                          <div className="max-w-[200px]">
                            <p className="truncate font-medium text-foreground">
                              {latestProjectLog.actorName} ·{" "}
                              {latestProjectLog.action.replace(/_/g, " ")}
                            </p>
                            <p className="truncate text-[10px] text-muted-foreground">
                              {formatRelativeTime(latestProjectLog.createdAt)}
                              {latestProjectLog.details
                                ? ` — ${latestProjectLog.details}`
                                : ""}
                            </p>
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            Updated {formatRelativeTime(p.lastActivityAt)}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/projects/${p.id}`}
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 text-[11px] font-semibold text-foreground transition-colors hover:border-[#592CE5]/50 hover:bg-muted"
                        >
                          <span>Open</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 3: Live Agency Activity Trail */}
      {activityLogs.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#592CE5] dark:text-[#EADFFF]" />
            <h2 className="font-heading text-base font-bold text-foreground">
              Recent Assignment &amp; Activity Timeline
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-2 rounded-2xl border border-border/80 bg-surface/90 p-4 backdrop-blur-xl sm:grid-cols-2 lg:grid-cols-3 dark:bg-[#171324]/90">
            {activityLogs.slice(0, 12).map((log) => {
              const relatedProject = log.projectId
                ? projects.find((pr) => pr.id === log.projectId) ?? null
                : null;
              return (
                <div
                  key={log.id}
                  className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-muted/30 p-3 text-xs"
                >
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#592CE5] dark:text-[#EADFFF]" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-foreground truncate">
                      {log.actorName}{" "}
                      <span className="font-normal text-muted-foreground">
                        {log.action.replace(/_/g, " ")}
                      </span>
                    </p>
                    {log.details && (
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                        {log.details}
                      </p>
                    )}
                    <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-muted-foreground/80">
                      <span className="truncate">
                        {relatedProject
                          ? relatedProject.client?.businessName || relatedProject.title
                          : "Agency"}
                      </span>
                      <span className="shrink-0">{formatRelativeTime(log.createdAt)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
