"use client";

import React, { useState } from "react";
import { UserPlus, ShieldCheck, Copy, Trash2, CheckCircle2, Ban } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Avatar } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useAppContext } from "@/components/providers/AppProviders";
import { useWorkspaceSnapshot } from "@/lib/hooks/useWorkspaceSnapshot";
import { formatRelativeTime } from "@/lib/utils";
import {
  DEPARTMENT_META,
  DepartmentKey,
  ROLE_META,
  RoleKey,
  WorkspaceSnapshot,
} from "@/types/domain";

export function SmeUsersClient({ initial }: { initial: WorkspaceSnapshot }) {
  const { toast } = useAppContext();
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, profiles, invitations, clients, notifications } = snapshot;

  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [roleKey, setRoleKey] = useState<RoleKey>("team_member");
  const [departmentKey, setDepartmentKey] = useState<DepartmentKey>("content_creator");
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [provisionNow, setProvisionNow] = useState(true);
  const [initialPassword, setInitialPassword] = useState("DataI2I@2026");
  const [submitting, setSubmitting] = useState(false);

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const editingUser = profiles.find((p) => p.id === editingUserId) ?? null;
  const [editRole, setEditRole] = useState<RoleKey>("team_member");
  const [editDept, setEditDept] = useState<DepartmentKey | "">("");
  const [editClientIds, setEditClientIds] = useState<string[]>([]);

  function openEditModal(userId: string) {
    const u = profiles.find((p) => p.id === userId);
    if (!u) return;
    setEditingUserId(userId);
    setEditRole(u.roleKey);
    setEditDept(u.departmentKey ?? "");
    const assigned = clients
      .filter((c) => c.assignedMemberIds.includes(userId))
      .map((c) => c.id);
    setEditClientIds(assigned);
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/sme/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          fullName,
          roleKey,
          departmentKey: roleKey === "team_member" ? departmentKey : null,
          clientId: roleKey === "client" ? selectedClientIds[0] ?? null : null,
          clientIds: selectedClientIds,
          provisionImmediately: provisionNow,
          initialPassword,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Invite failed", description: data.error, variant: "error" });
        setSubmitting(false);
        return;
      }
      toast({
        title: provisionNow ? "Account Provisioned" : "Invitation Created",
        description: `${fullName} (${email}) has been authorized.`,
        variant: "success",
      });
      setEmail("");
      setFullName("");
      setSelectedClientIds([]);
      setInviteOpen(false);
      await refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleUser(userId: string, patch: Record<string, unknown>) {
    const res = await fetch("/api/sme/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, ...patch }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast({ title: "Update failed", description: data.error, variant: "error" });
      return;
    }
    toast({ title: "Access Updated", variant: "success" });
    await refresh();
  }

  async function saveEditAccess(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUserId) return;
    await handleToggleUser(editingUserId, {
      roleKey: editRole,
      departmentKey: editRole === "team_member" ? editDept || "content_creator" : null,
      clientIds: editClientIds,
    });
    setEditingUserId(null);
  }

  async function revokeInvitation(id: string) {
    const res = await fetch(`/api/sme/users?invitationId=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast({ title: "Invitation revoked", variant: "warning" });
      await refresh();
    }
  }

  function toggleClientSelection(id: string, list: string[], setter: (v: string[]) => void) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refresh}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              User &amp; Role Management
            </h1>
            <p className="text-xs text-muted-foreground">
              Approve emails, invite or provision accounts, assign roles, departments, and client access.
            </p>
          </div>

          <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
            <DialogTrigger asChild>
              <Button>
                <UserPlus className="h-4 w-4" />
                Add / Invite User
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Authorize &amp; Provision User</DialogTitle>
                <DialogDescription>
                  Users cannot self-register. Only SME-approved emails can access DATAI2I.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleInvite} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Full Name</label>
                    <Input
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Ananya Sharma"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Approved Email</label>
                    <Input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Assigned Role</label>
                    <Select
                      value={roleKey}
                      onChange={(e) => setRoleKey(e.target.value as RoleKey)}
                    >
                      <option value="team_member">Team Member</option>
                      <option value="art_director">Art Director</option>
                      <option value="client">Client</option>
                      <option value="sme">SME Administrator</option>
                    </Select>
                  </div>
                  {roleKey === "team_member" && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Department</label>
                      <Select
                        value={departmentKey}
                        onChange={(e) => setDepartmentKey(e.target.value as DepartmentKey)}
                      >
                        <option value="content_creator">Content Creator</option>
                        <option value="web_developer">Web Developer</option>
                        <option value="marketing">Marketing</option>
                      </Select>
                    </div>
                  )}
                </div>

                {(roleKey === "team_member" || roleKey === "client") && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">
                      Authorized Clients ({selectedClientIds.length} selected)
                    </label>
                    <div className="grid max-h-36 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-border p-2 sm:grid-cols-2">
                      {clients.map((c) => {
                        const checked = selectedClientIds.includes(c.id);
                        return (
                          <button
                            type="button"
                            key={c.id}
                            onClick={() =>
                              toggleClientSelection(c.id, selectedClientIds, setSelectedClientIds)
                            }
                            className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs ${
                              checked
                                ? "border-[#3E346F] bg-[#EADFFF]/50 font-semibold dark:bg-[#3E346F]/40"
                                : "border-border hover:bg-muted"
                            }`}
                          >
                            <span className="truncate">{c.businessName}</span>
                            {checked && <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {mode === "preview" && (
                  <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium">Provision active password now</span>
                      <Switch checked={provisionNow} onCheckedChange={setProvisionNow} />
                    </div>
                    {provisionNow ? (
                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground">
                          Temporary Password
                        </label>
                        <Input
                          value={initialPassword}
                          onChange={(e) => setInitialPassword(e.target.value)}
                          required
                        />
                      </div>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        Generates an invitation token link for the user to set their own password.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={submitting}>
                    {submitting ? "Saving..." : "Authorize User"}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {/* Provisioned Accounts Table */}
        <Card>
          <CardHeader>
            <CardTitle>Authorized Accounts ({profiles.length})</CardTitle>
            <CardDescription>
              Change roles, departmental access, client assignments, or revoke access immediately.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="pb-2.5 pr-3">User</th>
                  <th className="pb-2.5 pr-3">Role</th>
                  <th className="pb-2.5 pr-3">Department</th>
                  <th className="pb-2.5 pr-3">Clients</th>
                  <th className="pb-2.5 pr-3">Status</th>
                  <th className="pb-2.5 pr-3">Last Login</th>
                  <th className="pb-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {profiles.map((u) => {
                  const assignedClients = clients.filter((c) =>
                    c.assignedMemberIds.includes(u.id)
                  );
                  return (
                    <tr key={u.id} className="hover:bg-muted/35">
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={u.fullName} size="sm" />
                          <div>
                            <p className="font-semibold text-foreground">{u.fullName}</p>
                            <p className="text-[11px] text-muted-foreground">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <Badge variant={u.roleKey === "sme" ? "lime" : "indigo"}>
                          {ROLE_META[u.roleKey].label}
                        </Badge>
                      </td>
                      <td className="py-3 pr-3">
                        {u.departmentKey ? (
                          <span>{DEPARTMENT_META[u.departmentKey].label}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        {u.roleKey === "sme" || u.roleKey === "art_director" ? (
                          <span className="text-muted-foreground">All clients</span>
                        ) : (
                          <span>{assignedClients.length} assigned</span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        {u.isActive && u.isApproved ? (
                          <Badge variant="lime">Active</Badge>
                        ) : (
                          <Badge variant="danger">Deactivated</Badge>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-muted-foreground">
                        {formatRelativeTime(u.lastLoginAt)}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEditModal(u.id)}
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Edit Access
                          </Button>
                          {u.id !== currentUser.id && (
                            <Button
                              size="sm"
                              variant={u.isActive ? "destructive" : "lime"}
                              onClick={() =>
                                handleToggleUser(u.id, { isActive: !u.isActive })
                              }
                            >
                              <Ban className="h-3.5 w-3.5" />
                              {u.isActive ? "Deactivate" : "Reactivate"}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>

        {/* Pending Invitations */}
        <Card>
          <CardHeader>
            <CardTitle>Invitations ({invitations.length})</CardTitle>
            <CardDescription>
              Invited users complete password setup securely before portal entry.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {invitations.length === 0 ? (
              <p className="text-xs text-muted-foreground">No pending invitations.</p>
            ) : (
              invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      {inv.fullName} <span className="text-muted-foreground">({inv.email})</span>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Role: {ROLE_META[inv.roleKey].label} · Status: {inv.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {inv.status === "pending" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const url = `${window.location.origin}/auth/setup-password?token=${inv.inviteToken}`;
                            navigator.clipboard?.writeText(url);
                            toast({
                              title: "Setup Link Copied",
                              description: "Share this secure activation link with the user.",
                              variant: "success",
                            });
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Copy Setup Link
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => revokeInvitation(inv.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Revoke
                        </Button>
                      </>
                    )}
                    {inv.status !== "pending" && <Badge variant="neutral">{inv.status}</Badge>}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Edit User Access Modal */}
        <Dialog open={Boolean(editingUser)} onOpenChange={(o) => !o && setEditingUserId(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Access — {editingUser?.fullName}</DialogTitle>
              <DialogDescription>{editingUser?.email}</DialogDescription>
            </DialogHeader>
            <form onSubmit={saveEditAccess} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Role</label>
                  <Select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as RoleKey)}
                  >
                    <option value="team_member">Team Member</option>
                    <option value="art_director">Art Director</option>
                    <option value="client">Client</option>
                    <option value="sme">SME Administrator</option>
                  </Select>
                </div>
                {editRole === "team_member" && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Department</label>
                    <Select
                      value={editDept || "content_creator"}
                      onChange={(e) => setEditDept(e.target.value as DepartmentKey)}
                    >
                      <option value="content_creator">Content Creator</option>
                      <option value="web_developer">Web Developer</option>
                      <option value="marketing">Marketing</option>
                    </Select>
                  </div>
                )}
              </div>

              {(editRole === "team_member" || editRole === "client") && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Authorized Clients</label>
                  <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-border p-2 sm:grid-cols-2">
                    {clients.map((c) => {
                      const checked = editClientIds.includes(c.id);
                      return (
                        <button
                          type="button"
                          key={c.id}
                          onClick={() =>
                            toggleClientSelection(c.id, editClientIds, setEditClientIds)
                          }
                          className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs ${
                            checked
                              ? "border-[#3E346F] bg-[#EADFFF]/50 font-semibold dark:bg-[#3E346F]/40"
                              : "border-border hover:bg-muted"
                          }`}
                        >
                          <span className="truncate">{c.businessName}</span>
                          {checked && <CheckCircle2 className="h-3.5 w-3.5 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditingUserId(null)}>
                  Cancel
                </Button>
                <Button type="submit">Save Changes</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </AppShell>
  );
}

