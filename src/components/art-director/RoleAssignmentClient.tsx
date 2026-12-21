"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  UserPlus,
  Ban,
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
import { formatRelativeTime } from "@/lib/utils";
import {
  DEPARTMENT_META,
  DepartmentKey,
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
  refresh: () => Promise<void>;
}

export function RoleAssignmentGallery({
  currentUser,
  profiles,
  invitations,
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

      {/* Portrait 3:5 Gallery Grid */}
      <motion.div
        variants={TILE_STAGGER_CONTAINER}
        initial="hidden"
        animate="show"
        className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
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
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#592CE5]/40 bg-surface/85 text-[#592CE5] shadow-md backdrop-blur-md dark:bg-[#15121F]/75 dark:text-[#EADFFF]">
                <UserPlus className="h-8 w-8" />
              </div>
            }
            footer={
              <div>
                <h3 className="font-heading text-base font-semibold text-foreground">
                  Add Member
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Approve &amp; assign portal access
                </p>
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
                backgroundImage="/images/tile-roles.jpg"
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
                  <Badge variant={u.isActive ? "lime" : "danger"}>
                    {u.isActive ? "Active" : "Inactive"}
                  </Badge>
                }
                visual={
                  <div className="flex flex-col items-center gap-3">
                    <Avatar name={u.fullName} src={u.avatarUrl} size="lg" />
                    <Badge variant={u.roleKey === "art_director" ? "indigo" : "neutral"}>
                      {ROLE_META[u.roleKey].label}
                    </Badge>
                  </div>
                }
                footer={
                  <div className="space-y-1">
                    <h3 className="font-heading text-base font-semibold text-foreground truncate">
                      {u.fullName}
                    </h3>
                    <p className="text-xs text-muted-foreground truncate">{deptLabel}</p>
                    <p className="text-[11px] text-muted-foreground/80 truncate">{u.email}</p>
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {pendingInvites.map((inv) => (
              <VerticalTile
                key={inv.id}
                interactive={false}
                accent="neutral"
                topRight={<Badge variant="amber">Pending</Badge>}
                visual={
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-muted/60 text-muted-foreground">
                    <MailCheck className="h-7 w-7" />
                  </div>
                }
                footer={
                  <div className="space-y-2">
                    <div>
                      <p className="font-heading text-sm font-semibold text-foreground truncate">
                        {inv.fullName}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">{inv.email}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {ROLE_META[inv.roleKey]?.label} · {formatRelativeTime(inv.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1 text-[11px]"
                        onClick={() => {
                          const url = `${window.location.origin}/auth/setup-password?token=${inv.inviteToken}`;
                          void navigator.clipboard.writeText(url);
                          toast({ title: "Invite link copied", variant: "success" });
                        }}
                      >
                        <Copy className="mr-1 h-3 w-3" />
                        Copy Link
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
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
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                          active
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
              className="w-full max-w-lg rounded-3xl border border-border bg-surface p-6 shadow-2xl"
            >
              <div className="mb-5 flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Avatar name={editingUser.fullName} src={editingUser.avatarUrl} size="md" />
                  <div>
                    <h2 className="font-heading text-lg font-bold text-foreground">
                      {editingUser.fullName}
                    </h2>
                    <p className="text-xs text-muted-foreground">{editingUser.email}</p>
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
                            className={`rounded-full border px-3 py-1 text-xs font-medium ${
                              active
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
  const { currentUser, mode, profiles, invitations, notifications } = snapshot;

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
        refresh={refresh}
      />
    </AppShell>
  );
}
