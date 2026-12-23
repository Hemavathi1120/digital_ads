"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowRight,
  UserPlus,
  Ban,
  CalendarClock,
  CheckCircle2,
  Copy,
  Trash2,
  Eye,
  EyeOff,
  MailCheck,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { DeleteMemberDialog, TileDeleteButton } from "@/components/projects/DeleteProjectDialog";
import { TeamMappingDashboard } from "@/components/art-director/TeamMappingDashboard";
import {
  VerticalTile,
  TILE_STAGGER_CONTAINER,
  TILE_STAGGER_ITEM,
  LIVING_SPRING,
} from "@/components/tiles/VerticalTile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAppContext } from "@/components/providers/AppProviders";
import { useWorkspaceSnapshot } from "@/lib/hooks/useWorkspaceSnapshot";
import { cn, formatDateTime, formatRelativeTime, getDeadlineMeta } from "@/lib/utils";
import {
  ActivityLog,
  DEPARTMENT_META,
  DepartmentKey,
  EnrichedProject,
  PROJECT_STATUS_META,
  Profile,
  ApprovedUserInvitation,
  ROLE_META,
  RoleKey,
  WorkspaceSnapshot,
} from "@/types/domain";

const DEPARTMENTS: DepartmentKey[] = ["content_creator", "web_developer", "marketing"];

interface RoleAssignmentGalleryProps {
  currentUser: Profile;
  profiles: Profile[];
  invitations: ApprovedUserInvitation[];
  projects?: EnrichedProject[];
  activityLogs?: ActivityLog[];
  refresh: () => Promise<void>;
}

export function RoleAssignmentGallery({
  currentUser,
  profiles,
  invitations,
  projects = [],
  activityLogs = [],
  refresh,
}: RoleAssignmentGalleryProps) {
  const router = useRouter();
  const { toast } = useAppContext();

  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [roleKey, setRoleKey] = useState<RoleKey>("team_member");
  const [departmentKeys, setDepartmentKeys] = useState<DepartmentKey[]>(["content_creator"]);
  const [provisionNow, setProvisionNow] = useState(true);
  const [initialPassword, setInitialPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [memberToDelete, setMemberToDelete] = useState<Profile | null>(null);
  const editingUser = profiles.find((p) => p.id === editingUserId) ?? null;
  const [editRole, setEditRole] = useState<RoleKey>("team_member");
  const [editDepts, setEditDepts] = useState<DepartmentKey[]>(["content_creator"]);
  const [editNewPassword, setEditNewPassword] = useState("");

  function toggleDept(
    dk: DepartmentKey,
    current: DepartmentKey[],
    setter: (next: DepartmentKey[]) => void
  ) {
    if (current.includes(dk)) {
      if (current.length > 1) setter(current.filter((x) => x !== dk));
    } else {
      setter([...current, dk]);
    }
  }

  function openEdit(userId: string) {
    const u = profiles.find((p) => p.id === userId);
    if (!u) return;
    setEditingUserId(userId);
    setEditRole(u.roleKey);
    const depts =
      u.departmentKeys?.length > 0
        ? u.departmentKeys
        : u.departmentKey
          ? [u.departmentKey]
          : ["content_creator" as DepartmentKey];
    setEditDepts(depts);
    setEditNewPassword("");
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (provisionNow && initialPassword.trim().length < 8) {
      toast({
        title: "Password required",
        description: "Provide an initial password (min 8 characters) or switch to Invite Link.",
        variant: "warning",
      });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          fullName,
          roleKey,
          departmentKey: roleKey === "team_member" ? departmentKeys[0] ?? "content_creator" : null,
          departmentKeys: roleKey === "team_member" ? departmentKeys : [],
          provisionImmediately: provisionNow,
          initialPassword: provisionNow ? initialPassword.trim() : undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        toast({ title: "Failed", description: data.error ?? "Unable to add member", variant: "error" });
        return;
      }
      toast({
        title: provisionNow ? "Member Provisioned" : "Invitation Created",
        description: `${email} approved as ${ROLE_META[roleKey].label}.`,
        variant: "success",
      });
      setInviteOpen(false);
      setEmail("");
      setFullName("");
      setRoleKey("team_member");
      setDepartmentKeys(["content_creator"]);
      setInitialPassword("");
      await refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: editingUser.id,
          roleKey: editRole,
          departmentKey: editRole === "team_member" ? editDepts[0] ?? "content_creator" : null,
          departmentKeys: editRole === "team_member" ? editDepts : [],
          newPassword: editNewPassword.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Update failed", description: data.error ?? "Unable to update member", variant: "error" });
        return;
      }
      toast({ title: "Updated", description: `${editingUser.fullName} updated.`, variant: "success" });
      setEditingUserId(null);
      await refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(userId: string, nextActive: boolean) {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, isActive: nextActive, isApproved: true }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast({ title: "Failed", description: data.error ?? "Unable to update status", variant: "error" });
      return;
    }
    toast({
      title: nextActive ? "Account Activated" : "Account Deactivated",
      description: nextActive ? "Portal access restored." : "Portal access revoked.",
      variant: nextActive ? "success" : "warning",
    });
    await refresh();
  }

  async function revokeInvite(invitationId: string) {
    const res = await fetch(`/api/users?invitationId=${encodeURIComponent(invitationId)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast({ title: "Failed", description: "Unable to revoke invitation", variant: "error" });
      return;
    }
    toast({ title: "Invitation revoked", variant: "default" });
    await refresh();
  }

  const pendingInvites = invitations.filter((i) => i.status === "pending");

  return (
    <div className="space-y-7">
      <section className="group relative overflow-hidden rounded-[28px] border border-[#592CE5]/30 bg-surface/92 p-6 shadow-[0_14px_38px_-14px_rgba(62,52,111,0.16)] ring-1 ring-inset ring-white/55 backdrop-blur-2xl sm:p-7 dark:border-[#EADFFF]/15 dark:bg-[#171324]/92 dark:ring-white/8 dark:shadow-black/50">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-10 top-0 z-10 h-px bg-gradient-to-r from-transparent via-white/80 to-transparent dark:via-white/25"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/tile-roles.jpg"
          alt=""
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 dark:opacity-30"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-surface via-surface/88 to-surface/65 dark:from-[#120E1D]/95 dark:via-[#151123]/88 dark:to-[#120E1D]/60"
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#592CE5]/30 bg-[#592CE5]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#3E346F] dark:text-[#EADFFF]">
              <span>Team Directory</span>
              <span>·</span>
              <span>{profiles.length} Members</span>
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Role Assignment
            </h1>
            <p className="text-xs text-muted-foreground sm:text-sm">
              Select any member tile to manage roles, departments, passwords, and portal access.
            </p>
          </div>
          <Button
            type="button"
            size="lg"
            onClick={() => setInviteOpen(true)}
            className="rounded-full px-6 shadow-md shadow-[#3E346F]/20"
          >
            <UserPlus className="mr-2 h-4 w-4" />
            Add Member
          </Button>
        </div>
      </section>

      {/* Minimal Portrait Tile Grid */}
      <motion.div
        variants={TILE_STAGGER_CONTAINER}
        initial="hidden"
        animate="show"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
      >
        {/* Add Member Portrait Tile */}
        <motion.div variants={TILE_STAGGER_ITEM}>
          <VerticalTile
            onClick={() => setInviteOpen(true)}
            accent="indigo"
            backgroundImage="/images/tile-roles.jpg"
            ariaLabel="Add Member"
            className="border-dashed border-[#592CE5]/45 bg-[#592CE5]/5 dark:bg-[#3E346F]/20"
            topRight={<Badge variant="indigo">Invite</Badge>}
            visual={
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#592CE5]/35 bg-surface/75 text-[#592CE5] shadow-sm backdrop-blur-md transition-transform duration-300 group-hover:scale-105 dark:bg-[#15121F]/65 dark:text-[#EADFFF]">
                <UserPlus className="h-6 w-6" />
              </div>
            }
            footer={
              <div className="space-y-1">
                <h3 className="font-heading text-base font-bold tracking-tight text-foreground">
                  Add Member
                </h3>
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="truncate">Approve &amp; assign role</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-foreground" />
                </div>
              </div>
            }
          />
        </motion.div>

        {/* Member Vertical Tiles */}
        {profiles.map((u) => {
          const deptList =
            u.departmentKeys?.length > 0
              ? u.departmentKeys
              : u.departmentKey
                ? [u.departmentKey]
                : [];
          const deptLabel =
            u.roleKey === "art_director"
              ? "Agency Admin"
              : deptList.length > 0
                ? deptList.map((dk) => DEPARTMENT_META[dk]?.shortLabel ?? dk).join(" · ")
                : "General";

          return (
            <motion.div key={u.id} variants={TILE_STAGGER_ITEM}>
              <VerticalTile
                layoutId={`member-tile-${u.id}`}
                onClick={() => openEdit(u.id)}
                accent={u.isActive ? (u.roleKey === "art_director" ? "indigo" : "lime") : "amber"}
                backgroundImage={u.avatarUrl || "/images/tile-roles.jpg"}
                ariaLabel={`Edit ${u.fullName}`}
                topLeft={
                  u.id !== currentUser.id ? (
                    <TileDeleteButton
                      ariaLabel={`Delete ${u.fullName}`}
                      onClick={() => setMemberToDelete(u)}
                    />
                  ) : undefined
                }
                topRight={
                  <Badge variant={u.isActive ? "lime" : "danger"} className="backdrop-blur-md">
                    {u.isActive ? "Active" : "Inactive"}
                  </Badge>
                }
                visual={
                  u.avatarUrl ? (
                    <div className="h-full w-full" aria-hidden />
                  ) : (
                    <Avatar
                      name={u.fullName}
                      size="lg"
                      className="h-16 w-16 shadow-md transition-transform duration-300 group-hover:scale-105"
                    />
                  )
                }
                footer={
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-full bg-[#3E346F]/12 px-2 py-0.5 text-[10px] font-semibold text-[#3E346F] dark:bg-white/10 dark:text-[#EADFFF]">
                        {ROLE_META[u.roleKey].label}
                      </span>
                      <span className="truncate text-[11px] text-muted-foreground">{deptLabel}</span>
                    </div>
                    <h3 className="font-heading text-base font-bold tracking-tight text-foreground truncate">
                      {u.fullName}
                    </h3>
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate">{u.email}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-foreground" />
                    </div>
                  </div>
                }
              />
            </motion.div>
          );
        })}
      </motion.div>

      {/* Pending Invitations */}
      {pendingInvites.length > 0 && (
        <div className="space-y-3">
          <p className="font-heading text-sm font-semibold text-foreground">
            Pending Invitations ({pendingInvites.length})
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {pendingInvites.map((inv) => (
              <VerticalTile
                key={inv.id}
                interactive={false}
                accent="neutral"
                backgroundImage="/images/tile-roles.jpg"
                topRight={<Badge variant="amber">Pending</Badge>}
                visual={
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-surface/75 text-muted-foreground backdrop-blur-md dark:bg-[#15121F]/65">
                    <MailCheck className="h-6 w-6" />
                  </div>
                }
                footer={
                  <div className="space-y-1.5">
                    <div>
                      <p className="font-heading text-sm font-bold text-foreground truncate">
                        {inv.fullName}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">{inv.email}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 flex-1 text-[11px]"
                        onClick={() => {
                          const url = `${window.location.origin}/auth/setup-password?token=${inv.inviteToken}`;
                          void navigator.clipboard.writeText(url);
                          toast({ title: "Invite link copied", variant: "success" });
                        }}
                      >
                        <Copy className="mr-1 h-3 w-3" />
                        Copy
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2"
                        onClick={() => void revokeInvite(inv.id)}
                        title="Revoke invitation"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      </Button>
                    </div>
                  </div>
                }
              />
            ))}
          </div>
        </div>
      )}

      {/* Team Roster — Active Status & Assigned Responsibilities (inside Role Assignment opened from Art Director profile) */}
      <TeamMappingDashboard
        profiles={profiles}
        projects={projects}
        invitations={invitations}
        activityLogs={activityLogs}
      />

      {/* Invite Member Modal */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle>Invite &amp; Approve Member</DialogTitle>
            <DialogDescription>
              Approve a work email and assign their portal role.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleInvite} className="space-y-4 text-xs">
            <div>
              <label className="mb-1 block font-medium">Member Name *</label>
              <Input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Arjun Menon"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Email Address *</label>
              <Input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Assigned Role</label>
              <Select
                value={roleKey}
                onChange={(e) => setRoleKey(e.target.value as RoleKey)}
              >
                <option value="team_member">Team Member</option>
                <option value="art_director">Art Director</option>
              </Select>
            </div>
            {roleKey === "team_member" && (
              <div>
                <label className="mb-1.5 block font-medium">Department Classification</label>
                <div className="flex flex-wrap gap-1.5">
                  {DEPARTMENTS.map((dk) => {
                    const active = departmentKeys.includes(dk);
                    return (
                      <button
                        key={dk}
                        type="button"
                        onClick={() => toggleDept(dk, departmentKeys, setDepartmentKeys)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${active
                            ? "border-[#3E346F] bg-[#3E346F] text-white"
                            : "border-border bg-muted/40 text-muted-foreground"
                          }`}
                      >
                        {DEPARTMENT_META[dk].label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between rounded-2xl border border-border bg-muted/30 px-3 py-2.5">
              <div>
                <p className="font-medium text-foreground">Set initial password now</p>
                <p className="text-[11px] text-muted-foreground">
                  Turn off to issue a password setup link instead.
                </p>
              </div>
              <Switch checked={provisionNow} onCheckedChange={setProvisionNow} />
            </div>

            {provisionNow && (
              <div>
                <label className="mb-1 block font-medium">Initial Password *</label>
                <div className="relative">
                  <Input
                    type={showPw ? "text" : "password"}
                    value={initialPassword}
                    onChange={(e) => setInitialPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-2 text-muted-foreground"
                  >
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : provisionNow ? "Create Account" : "Create Invite"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Shared-Layout Animated Member Edit Overlay */}
      <AnimatePresence>
        {editingUser && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
            onClick={() => setEditingUserId(null)}
          >
            <motion.div
              layoutId={`member-tile-${editingUser.id}`}
              transition={LIVING_SPRING}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-border bg-surface p-6 shadow-2xl"
            >
              <div className="mb-5 flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <Avatar name={editingUser.fullName} src={editingUser.avatarUrl} size="md" />
                    <span
                      className={cn(
                        "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface",
                        editingUser.isActive && editingUser.isApproved
                          ? "bg-emerald-500"
                          : "bg-rose-500"
                      )}
                    />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="font-heading text-lg font-bold text-foreground">
                        {editingUser.fullName}
                      </h2>
                      <Badge variant={editingUser.isActive && editingUser.isApproved ? "lime" : "danger"}>
                        {editingUser.isActive
                          ? editingUser.isApproved
                            ? "Active"
                            : "Unapproved"
                          : "Inactive"}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{editingUser.email}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {editingUser.lastLoginAt
                        ? `Last sign-in ${formatRelativeTime(editingUser.lastLoginAt)} (${formatDateTime(editingUser.lastLoginAt)})`
                        : `Joined ${formatRelativeTime(editingUser.createdAt)} · Never signed in`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingUserId(null)}
                  className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Member Active Status & Assigned Responsibilities Summary inside Profile */}
              {(() => {
                const owned = projects.filter(
                  (p) =>
                    p.ownerId === editingUser.id ||
                    (!p.ownerId && p.ownerNameFallback === editingUser.fullName)
                );
                const collab = projects.filter(
                  (p) => p.ownerId !== editingUser.id && p.collaboratorIds.includes(editingUser.id)
                );
                return (
                  <div className="mb-5 space-y-2 rounded-2xl border border-border/80 bg-muted/30 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Assigned Responsibilities ({owned.length} owned
                        {collab.length > 0 ? ` · ${collab.length} collaborating` : ""})
                      </p>
                    </div>
                    {owned.length === 0 && collab.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground">
                        No projects currently claimed or assigned to this member.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {owned.map((p) => {
                          const assigner =
                            p.responsibleArtDirector ??
                            (p.createdBy ? profiles.find((u) => u.id === p.createdBy) ?? null : null);
                          const isDone =
                            p.status === "completed" || p.status === "internally_approved";
                          const dl = getDeadlineMeta(p.deadline ?? p.client?.deadline, isDone);
                          const st = PROJECT_STATUS_META[p.status];
                          return (
                            <Link
                              key={p.id}
                              href={`/projects/${p.id}`}
                              onClick={() => setEditingUserId(null)}
                              className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface/85 px-3 py-2 transition-colors hover:border-[#592CE5]/45"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-foreground truncate">
                                    {p.client?.businessName || p.title}
                                  </span>
                                  <Badge variant={st?.tone ?? "indigo"}>
                                    {st?.label ?? p.status}
                                  </Badge>
                                  <span className="text-[10px] font-semibold text-muted-foreground">
                                    {p.progress}%
                                  </span>
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] text-muted-foreground">
                                  <span>Assigned by: {assigner?.fullName ?? "Art Director"}</span>
                                  {p.claimedAt && (
                                    <span>· Claimed {formatRelativeTime(p.claimedAt)}</span>
                                  )}
                                  {dl && (
                                    <span className="inline-flex items-center gap-0.5 font-medium">
                                      · <CalendarClock className="h-2.5 w-2.5" /> {dl.shortLabel}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
                <div>
                  <label className="mb-1 block font-medium">Assigned Role</label>
                  <Select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as RoleKey)}
                  >
                    <option value="team_member">Team Member</option>
                    <option value="art_director">Art Director</option>
                  </Select>
                </div>

                {editRole === "team_member" && (
                  <div>
                    <label className="mb-1.5 block font-medium">Department</label>
                    <div className="flex flex-wrap gap-1.5">
                      {DEPARTMENTS.map((dk) => {
                        const active = editDepts.includes(dk);
                        return (
                          <button
                            key={dk}
                            type="button"
                            onClick={() => toggleDept(dk, editDepts, setEditDepts)}
                            className={`rounded-full border px-3 py-1 text-xs font-medium ${active
                                ? "border-[#3E346F] bg-[#3E346F] text-white"
                                : "border-border bg-muted/40 text-muted-foreground"
                              }`}
                          >
                            {DEPARTMENT_META[dk].label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block font-medium">Reset Password (Optional)</label>
                  <Input
                    type="password"
                    value={editNewPassword}
                    onChange={(e) => setEditNewPassword(e.target.value)}
                    placeholder="Leave blank to keep existing password"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                  {editingUser.id !== currentUser.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={editingUser.isActive ? "outline" : "secondary"}
                        onClick={() => void toggleActive(editingUser.id, !editingUser.isActive)}
                      >
                        {editingUser.isActive ? (
                          <>
                            <Ban className="mr-1.5 h-3.5 w-3.5 text-rose-500" />
                            Deactivate Account
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                            Activate Account
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setMemberToDelete(editingUser)}
                        className="hover:border-rose-400/50 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                        Delete
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">Current signed-in Art Director</span>
                  )}

                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setEditingUserId(null)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" disabled={submitting}>
                      {submitting ? "Updating..." : "Save Changes"}
                    </Button>
                  </div>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <DeleteMemberDialog
        member={memberToDelete}
        onClose={() => setMemberToDelete(null)}
        onDeleted={async () => {
          setEditingUserId(null);
          await refresh();
        }}
      />
    </div>
  );
}

export function RoleAssignmentClient({ initial }: { initial: WorkspaceSnapshot }) {
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, profiles, invitations, projects, activityLogs, notifications } = snapshot;

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refresh}
      backHref="/art-director"
      backLabel="Projects"
    >
      <RoleAssignmentGallery
        currentUser={currentUser}
        profiles={profiles}
        invitations={invitations}
        projects={projects}
        activityLogs={activityLogs}
        refresh={refresh}
      />
    </AppShell>
  );
}
