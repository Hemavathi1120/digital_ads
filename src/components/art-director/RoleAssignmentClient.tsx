"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Activity,
  ArrowRight,
  UserPlus,
  Ban,
  CalendarClock,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  FolderKanban,
  Loader2,
  Mail,
  Trash2,
  Eye,
  EyeOff,
  MailCheck,
  Settings2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { DeleteMemberDialog, TileDeleteButton } from "@/components/projects/DeleteProjectDialog";
import { VerticalTile } from "@/components/tiles/VerticalTile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { EditorialPortraitIllustration } from "@/components/ui/EditorialPortraitIllustration";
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
import { uploadWorkspaceFile } from "@/lib/upload-client";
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
  const [inviteAvatarUrl, setInviteAvatarUrl] = useState<string | null>(null);
  const [inviteAvatarPreview, setInviteAvatarPreview] = useState<string | null>(null);
  const [uploadingInviteAvatar, setUploadingInviteAvatar] = useState(false);
  const [uploadingMemberAvatarId, setUploadingMemberAvatarId] = useState<string | null>(null);
  const [pendingMemberAvatarPreview, setPendingMemberAvatarPreview] = useState<string | null>(null);

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [memberModalTab, setMemberModalTab] = useState<"report" | "settings">("report");
  const [memberToDelete, setMemberToDelete] = useState<Profile | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dialRotation, setDialRotation] = useState(0);
  const stageRef = useRef<HTMLElement>(null);
  const dialDragStartX = useRef<number | null>(null);
  const dialDragAccum = useRef(0);
  const didDragRef = useRef(false);
  const wheelAccumRef = useRef(0);
  const lastWheelStepAtRef = useRef(0);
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
    setMemberModalTab("report");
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

  async function handleInviteAvatarSelect(file: File) {
    const objectUrl = URL.createObjectURL(file);
    setInviteAvatarPreview(objectUrl);
    setUploadingInviteAvatar(true);
    try {
      const uploaded = await uploadWorkspaceFile(file, "brand-assets");
      setInviteAvatarUrl(uploaded.url);
    } catch (err) {
      toast({
        title: "Photo upload failed",
        description: err instanceof Error ? err.message : "Could not upload profile picture",
        variant: "error",
      });
    } finally {
      setUploadingInviteAvatar(false);
      URL.revokeObjectURL(objectUrl);
      setInviteAvatarPreview(null);
    }
  }

  async function updateMemberAvatar(userId: string, file: File | null) {
    let previewUrl: string | null = null;
    if (file) {
      previewUrl = URL.createObjectURL(file);
      setPendingMemberAvatarPreview(previewUrl);
    }
    setUploadingMemberAvatarId(userId);
    try {
      let nextUrl: string | null = null;
      if (file) {
        const uploaded = await uploadWorkspaceFile(file, "brand-assets");
        nextUrl = uploaded.url;
      }
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, avatarUrl: nextUrl }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Unable to update profile picture");
      }
      toast({
        title: nextUrl ? "Profile picture updated" : "Profile picture removed",
        variant: "success",
      });
      await refresh();
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Could not update photo",
        variant: "error",
      });
    } finally {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPendingMemberAvatarPreview(null);
      setUploadingMemberAvatarId(null);
    }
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
          avatarUrl: inviteAvatarUrl,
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
      setInviteAvatarUrl(null);
      setInviteAvatarPreview(null);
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
  const memberCount = profiles.length;
  const safeActiveIndex = memberCount > 0 ? ((activeIndex % memberCount) + memberCount) % memberCount : 0;
  const focusedProfile = memberCount > 0 ? profiles[safeActiveIndex] : null;
  const anyModalOpen = Boolean(editingUserId || inviteOpen || memberToDelete);

  const stepCarousel = useCallback(
    (delta: number) => {
      if (memberCount <= 1) return;
      setActiveIndex((prev) => prev + delta);
      setDialRotation((prev) => prev - delta * 26);
    },
    [memberCount]
  );

  // Manual mouse-wheel scrolling across the entire desktop showcase
  useEffect(() => {
    const el = stageRef.current;
    if (!el || memberCount <= 1 || anyModalOpen) return;

    function onWheel(e: WheelEvent) {
      const rawDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(rawDelta) < 2) return;
      e.preventDefault();

      // Smooth continuous visual rotation while scrolling
      setDialRotation((prev) => prev - rawDelta * 0.22);

      // Reset accumulator if direction flips
      if (
        wheelAccumRef.current !== 0 &&
        Math.sign(rawDelta) !== Math.sign(wheelAccumRef.current)
      ) {
        wheelAccumRef.current = 0;
      }
      wheelAccumRef.current += rawDelta;

      const now = Date.now();
      if (
        Math.abs(wheelAccumRef.current) >= 28 &&
        now - lastWheelStepAtRef.current >= 70
      ) {
        const dir = wheelAccumRef.current > 0 ? 1 : -1;
        wheelAccumRef.current = 0;
        lastWheelStepAtRef.current = now;
        stepCarousel(dir);
      }
    }

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [anyModalOpen, memberCount, stepCarousel]);

  // Keyboard arrow navigation when showcase is active
  useEffect(() => {
    if (memberCount <= 1 || anyModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        stepCarousel(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepCarousel(-1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [anyModalOpen, memberCount, stepCarousel]);

  function handleStagePointerDown(e: React.PointerEvent<HTMLElement>) {
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    dialDragStartX.current = e.clientX;
    dialDragAccum.current = 0;
    didDragRef.current = false;
  }

  function handleStagePointerMove(e: React.PointerEvent<HTMLElement>) {
    if (dialDragStartX.current === null || memberCount <= 1) return;
    const dx = e.clientX - dialDragStartX.current;
    dialDragStartX.current = e.clientX;
    dialDragAccum.current += dx;
    if (Math.abs(dialDragAccum.current) > 8) {
      didDragRef.current = true;
    }
    setDialRotation((prev) => prev + dx * 0.35);
    if (Math.abs(dialDragAccum.current) >= 52) {
      const steps = dialDragAccum.current > 0 ? -1 : 1;
      dialDragAccum.current = 0;
      setActiveIndex((prev) => prev + steps);
    }
  }

  function handleStagePointerUp() {
    dialDragStartX.current = null;
    dialDragAccum.current = 0;
    if (didDragRef.current) {
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 40);
    }
  }

  return (
    <div className="relative">
      {/* Full-Desktop Edge-to-Edge Orbital Member Showcase */}
      <section
        ref={stageRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        className="relative -mt-7 -mb-7 sm:-mt-8 sm:-mb-8 ml-[calc(50%-50vw)] flex w-screen min-h-[calc(100vh-66px)] flex-col justify-between overflow-hidden bg-gradient-to-b from-[#FAF9FC] via-[#F3F0FA] to-[#E9E4F5] select-none dark:from-[#161224] dark:via-[#130F1F] dark:to-[#0F0C19]"
      >
        {/* Subtle Architectural Dot Backdrop */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 studio-dot-grid opacity-35 dark:opacity-20"
        />

        {/* Top Minimal Utility Bar Across Full Desktop */}
        <div className="relative z-20 mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-6 pt-5 sm:px-10 lg:px-14 lg:pt-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-white/90 px-3.5 py-1.5 text-[11px] font-semibold text-[#3E346F] shadow-2xs backdrop-blur-md dark:border-white/12 dark:bg-white/8 dark:text-[#EADFFF]">
            <span>Team Directory</span>
            <span>·</span>
            <span>{memberCount} Members</span>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={() => setInviteOpen(true)}
            className="h-9 rounded-full px-5 text-xs shadow-sm shadow-[#3E346F]/20"
          >
            <UserPlus className="mr-1.5 h-3.5 w-3.5" />
            Add Member
          </Button>
        </div>

        {/* Center Full-Desktop Radial Arc + Right Display Title */}
        <div className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col items-center justify-center gap-6 px-6 py-4 sm:px-10 lg:flex-row lg:items-center lg:justify-between lg:gap-12 lg:px-16">
          {/* Left/Center Radial Card Fan */}
          <div className="relative flex w-full flex-1 flex-col items-center justify-center">
            {focusedProfile ? (
              <>
                {/* Highlighted Active Member Email Pill Above Center Card */}
                <div className="mb-3 flex flex-col items-center text-center">
                  <button
                    type="button"
                    onClick={() => openEdit(focusedProfile.id)}
                    className="group/email inline-flex max-w-[290px] cursor-pointer items-center gap-2 rounded-full border border-[#592CE5]/35 bg-gradient-to-r from-[#592CE5]/12 via-white/95 to-[#592CE5]/12 px-4 py-1.5 shadow-[0_10px_28px_-8px_rgba(89,44,229,0.32)] ring-1 ring-inset ring-white/90 backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-[#592CE5]/60 hover:shadow-[0_14px_32px_-8px_rgba(89,44,229,0.42)] dark:border-[#EADFFF]/25 dark:from-[#592CE5]/30 dark:via-[#1E1930]/95 dark:to-[#592CE5]/30 dark:ring-white/10"
                  >
                    <span
                      className={cn(
                        "h-2 w-2 shrink-0 rounded-full",
                        focusedProfile.isActive
                          ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.75)]"
                          : "bg-rose-500"
                      )}
                    />
                    <Mail className="h-3.5 w-3.5 shrink-0 text-[#592CE5] dark:text-[#D5FA73]" />
                    <span className="truncate text-xs font-semibold tracking-tight text-[#251D42] dark:text-white">
                      {focusedProfile.email}
                    </span>
                  </button>
                </div>

                {/* Radial Fan Viewport */}
                <div className="relative flex h-[372px] w-full max-w-[780px] items-center justify-center sm:h-[404px]">
                  {[-2, -1, 0, 1, 2].map((offset) => {
                    if (memberCount === 1 && offset !== 0) return null;
                    if (memberCount === 2 && (offset < 0 || offset > 1)) return null;
                    if (memberCount === 3 && Math.abs(offset) === 2) return null;

                    const idx = ((safeActiveIndex + offset) % memberCount + memberCount) % memberCount;
                    const u = profiles[idx];
                    const isCenter = offset === 0;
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

                    const translateX = offset * 172;
                    const translateY = Math.abs(offset) === 0 ? 0 : Math.abs(offset) === 1 ? 32 : 80;
                    const rotateDeg = offset * 11;
                    const scale = isCenter ? 1 : Math.abs(offset) === 1 ? 0.87 : 0.74;
                    const opacity = isCenter ? 1 : Math.abs(offset) === 1 ? 0.56 : 0.22;

                    return (
                      <motion.div
                        key={`${u.id}-${offset}`}
                        initial={false}
                        animate={{
                          x: translateX,
                          y: translateY,
                          rotate: rotateDeg,
                          scale,
                          opacity,
                        }}
                        transition={{ type: "spring", stiffness: 260, damping: 26 }}
                        style={{ zIndex: 20 - Math.abs(offset) }}
                        onClick={() => {
                          if (didDragRef.current) return;
                          if (isCenter) {
                            openEdit(u.id);
                          } else {
                            stepCarousel(offset);
                          }
                        }}
                        className={cn(
                          "group absolute w-[208px] cursor-pointer select-none overflow-hidden rounded-2xl border bg-white p-3 shadow-[0_24px_50px_-18px_rgba(24,20,42,0.24)] transition-shadow sm:w-[222px] dark:bg-[#1D182E] dark:shadow-black/65",
                          isCenter
                            ? "border-slate-200/90 hover:shadow-[0_30px_60px_-16px_rgba(89,44,229,0.3)] dark:border-white/15"
                            : "border-slate-200/60 dark:border-white/10",
                          Math.abs(offset) === 2 && "hidden md:block"
                        )}
                      >
                        {/* Top-left Delete Button on Center Card */}
                        {isCenter && u.id !== currentUser.id && (
                          <div className="absolute left-4.5 top-4.5 z-20">
                            <TileDeleteButton
                              ariaLabel={`Delete ${u.fullName}`}
                              onClick={() => setMemberToDelete(u)}
                            />
                          </div>
                        )}

                        {/* Subtle Top-Right Dog-Ear Accent matching reference */}
                        <div
                          aria-hidden
                          className="pointer-events-none absolute right-3 top-3 z-10 h-6 w-6 bg-white/90 dark:bg-[#1D182E]/90"
                          style={{ clipPath: "polygon(0 0, 100% 0, 100% 100%)" }}
                        />

                        {/* Portrait Image Frame */}
                        <div className="relative flex h-[224px] w-full items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-[#EFEBF9] via-[#E5DFF5] to-[#D9D1EF] sm:h-[252px] dark:from-[#2A2242] dark:to-[#1B162C]">
                          {u.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={u.avatarUrl}
                              alt={u.fullName}
                              className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <EditorialPortraitIllustration
                              name={u.fullName}
                              email={u.email}
                              roleLabel={ROLE_META[u.roleKey].label}
                            />
                          )}
                          {isCenter && (
                            <label
                              onClick={(e) => e.stopPropagation()}
                              title={u.avatarUrl ? "Change profile picture" : "Upload profile picture"}
                              className="absolute bottom-2 left-2.5 z-20 inline-flex cursor-pointer items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[10px] font-medium text-white opacity-0 backdrop-blur-md transition-opacity duration-200 group-hover:opacity-100 hover:bg-black/75"
                            >
                              {uploadingMemberAvatarId === u.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Camera className="h-3 w-3" />
                              )}
                              <span>Photo</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={uploadingMemberAvatarId === u.id}
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) void updateMemberAvatar(u.id, f);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                          )}
                          <span
                            title={u.isActive ? "Active" : "Inactive"}
                            className={cn(
                              "absolute bottom-2.5 right-2.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-[#1D182E]",
                              u.isActive ? "bg-emerald-500" : "bg-rose-500"
                            )}
                          />
                        </div>

                        {/* Minimal Polaroid Footer */}
                        <div className="px-1.5 pb-2 pt-3.5 text-left">
                          <div className="mb-1.5 h-[1.5px] w-4 rounded-full bg-slate-800/75 dark:bg-white/65" />
                          <p className="truncate font-heading text-xs font-extrabold uppercase tracking-wide text-slate-900 dark:text-white sm:text-[13px]">
                            {u.fullName}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] italic text-slate-500 dark:text-slate-400">
                            {ROLE_META[u.roleKey].label} · {deptLabel}
                          </p>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <p className="font-heading text-base font-semibold text-foreground">No team members yet</p>
                <Button type="button" size="sm" onClick={() => setInviteOpen(true)} className="mt-3 rounded-full">
                  <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Add First Member
                </Button>
              </div>
            )}
          </div>

          {/* Right Editorial Display Title Stack */}
          <div className="z-20 flex flex-col items-center text-center lg:w-[320px] lg:shrink-0 lg:items-start lg:text-left xl:w-[350px]">
            <span className="mb-3 h-[2.5px] w-7 rounded-full bg-slate-900 dark:bg-white" />
            <h1 className="font-heading text-4xl font-black uppercase leading-[0.94] tracking-wider text-slate-900 dark:text-white sm:text-5xl">
              TEAM &amp;
              <br />
              ROLES
            </h1>
          </div>
        </div>

        {/* Full-Width Bottom Precision Studio Dial */}
        <div className="relative z-10 mt-auto flex h-[104px] w-full cursor-grab items-end justify-center overflow-hidden active:cursor-grabbing sm:h-[118px]">
          <div
            style={{ transform: `rotate(${dialRotation}deg)` }}
            className="pointer-events-none absolute -bottom-[344px] h-[440px] w-[440px] rounded-full border-[18px] border-slate-900/92 shadow-[0_-14px_38px_rgba(24,20,42,0.22),inset_0_0_0_2px_rgba(255,255,255,0.22)] transition-transform duration-300 ease-out sm:-bottom-[378px] sm:h-[490px] sm:w-[490px] dark:border-[#2C2446]"
          >
            {/* Inner Concentric Metallic Track */}
            <div className="absolute inset-4 rounded-full border border-slate-300/75 dark:border-white/20" />
            {/* Radial Tick Spokes */}
            {Array.from({ length: 36 }).map((_, i) => (
              <span
                key={i}
                style={{ transform: `rotate(${i * 10}deg)` }}
                className="absolute inset-x-1/2 top-0 h-1/2 w-[1.5px] origin-bottom -translate-x-1/2"
              >
                <span className="block h-4 w-full rounded-full bg-white/80 dark:bg-[#EADFFF]/70" />
              </span>
            ))}
          </div>

          <p className="relative z-10 pb-3.5 text-center font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
            Scroll mouse wheel or drag to navigate
          </p>
        </div>
      </section>

      {/* Pending Invitations (rendered neatly below when any exist) */}
      {pendingInvites.length > 0 && (
        <div className="mt-14 space-y-3">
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
            <div className="flex items-center gap-3.5 rounded-2xl border border-border/80 bg-muted/25 p-3">
              <div className="relative h-12 w-12 shrink-0">
                {inviteAvatarPreview || inviteAvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={inviteAvatarPreview || inviteAvatarUrl || ""}
                    alt={fullName || "Member preview"}
                    className="h-12 w-12 rounded-full border border-border object-cover"
                  />
                ) : (
                  <Avatar name={fullName || "Member"} size="md" className="h-12 w-12" />
                )}
                {uploadingInviteAvatar && (
                  <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45">
                    <Loader2 className="h-4 w-4 animate-spin text-white" />
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-semibold text-foreground">Profile Picture (Optional)</p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-border bg-surface px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-[#592CE5]/45 hover:bg-muted">
                    <Upload className="h-3 w-3 text-[#592CE5] dark:text-[#EADFFF]" />
                    <span>
                      {uploadingInviteAvatar
                        ? "Uploading..."
                        : inviteAvatarUrl
                          ? "Change Photo"
                          : "Upload Photo"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploadingInviteAvatar}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleInviteAvatarSelect(f);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {inviteAvatarUrl && !uploadingInviteAvatar && (
                    <button
                      type="button"
                      onClick={() => {
                        setInviteAvatarUrl(null);
                        setInviteAvatarPreview(null);
                      }}
                      className="cursor-pointer text-[11px] font-medium text-rose-500 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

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
              <Button type="submit" disabled={submitting || uploadingInviteAvatar}>
                {submitting ? "Saving..." : uploadingInviteAvatar ? "Uploading photo..." : provisionNow ? "Create Account" : "Create Invite"}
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
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-border bg-surface p-6 shadow-2xl"
            >
              <div className="mb-5 flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <label
                    title={editingUser.avatarUrl ? "Change profile picture" : "Upload profile picture"}
                    className="group/modal-avatar relative cursor-pointer"
                  >
                    {(uploadingMemberAvatarId === editingUser.id && pendingMemberAvatarPreview) || editingUser.avatarUrl ? (
                      <Avatar
                        name={editingUser.fullName}
                        src={
                          uploadingMemberAvatarId === editingUser.id && pendingMemberAvatarPreview
                            ? pendingMemberAvatarPreview
                            : editingUser.avatarUrl
                        }
                        size="md"
                      />
                    ) : (
                      <div className="h-8 w-8 overflow-hidden rounded-full border border-border shrink-0">
                        <EditorialPortraitIllustration
                          compact
                          name={editingUser.fullName}
                          email={editingUser.email}
                        />
                      </div>
                    )}
                    <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 transition-opacity group-hover/modal-avatar:opacity-100">
                      {uploadingMemberAvatarId === editingUser.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                      ) : (
                        <Camera className="h-3.5 w-3.5 text-white" />
                      )}
                    </span>
                    <span
                      className={cn(
                        "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface",
                        editingUser.isActive && editingUser.isApproved
                          ? "bg-emerald-500"
                          : "bg-rose-500"
                      )}
                    />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploadingMemberAvatarId === editingUser.id}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void updateMemberAvatar(editingUser.id, f);
                        e.target.value = "";
                      }}
                    />
                  </label>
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

              {/* Per-Member Tab Switcher (Work Report vs Role & Settings) */}
              <div className="mb-4 flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/45 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setMemberModalTab("report")}
                  className={cn(
                    "inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-semibold transition-all cursor-pointer",
                    memberModalTab === "report"
                      ? "bg-[#3E346F] text-white shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  <span>Work Report</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMemberModalTab("settings")}
                  className={cn(
                    "inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-semibold transition-all cursor-pointer",
                    memberModalTab === "settings"
                      ? "bg-[#3E346F] text-white shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  <span>Role &amp; Settings</span>
                </button>
              </div>

              {memberModalTab === "report" ? (
                /* INDIVIDUAL REPORT (Only displayed when this person's tile is clicked) */
                (() => {
                  const memberLogs = activityLogs.filter(
                    (log) =>
                      log.actorId === editingUser.id ||
                      log.actorName.toLowerCase() === editingUser.fullName.toLowerCase()
                  );

                  if (editingUser.roleKey === "art_director") {
                    const givenProjects = projects.filter(
                      (p) =>
                        p.createdBy === editingUser.id ||
                        p.responsibleArtDirectorId === editingUser.id ||
                        p.client?.responsibleArtDirectorId === editingUser.id
                    );
                    const acceptedProjects = givenProjects.filter((p) => {
                      const ownerProfile =
                        p.owner ?? (p.ownerId ? profiles.find((u) => u.id === p.ownerId) ?? null : null);
                      return Boolean(ownerProfile || p.ownerNameFallback || p.status !== "available");
                    });
                    const awaitingProjects = givenProjects.filter((p) => {
                      const ownerProfile =
                        p.owner ?? (p.ownerId ? profiles.find((u) => u.id === p.ownerId) ?? null : null);
                      return !ownerProfile && !p.ownerNameFallback && p.status === "available";
                    });
                    const completedGivenCount = givenProjects.filter(
                      (p) =>
                        p.status === "completed" ||
                        p.status === "internally_approved" ||
                        p.status === "client_approved"
                    ).length;

                    return (
                      <div className="space-y-4 text-xs">
                        {/* Art Director Summary Stats */}
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                          <div className="rounded-2xl border border-[#592CE5]/30 bg-[#592CE5]/8 p-3">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Projects Given
                            </p>
                            <p className="mt-1 font-heading text-xl font-bold text-foreground">
                              {givenProjects.length}
                            </p>
                          </div>
                          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Accepted by Team
                            </p>
                            <p className="mt-1 font-heading text-xl font-bold text-foreground">
                              {acceptedProjects.length}
                            </p>
                          </div>
                          <div className="rounded-2xl border border-[#95C91A]/40 bg-[#D5FA73]/15 p-3">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Completed
                            </p>
                            <p className="mt-1 font-heading text-xl font-bold text-foreground">
                              {completedGivenCount}
                            </p>
                          </div>
                          <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Awaiting Claim
                            </p>
                            <p className="mt-1 font-heading text-xl font-bold text-foreground">
                              {awaitingProjects.length}
                            </p>
                          </div>
                        </div>

                        {/* Projects Given & Who Accepted Them */}
                        <div className="space-y-2">
                          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-foreground">
                            <UserCheck className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#EADFFF]" />
                            <span>Projects Given &amp; Accepted By ({acceptedProjects.length})</span>
                          </p>

                          {acceptedProjects.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20 p-4 text-center text-[11px] text-muted-foreground">
                              No projects given by {editingUser.fullName} have been accepted by team members yet.
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {acceptedProjects.map((p) => {
                                const acceptor =
                                  p.owner ??
                                  (p.ownerId
                                    ? profiles.find((u) => u.id === p.ownerId) ?? null
                                    : null);
                                const acceptorName =
                                  acceptor?.fullName ?? p.ownerNameFallback ?? "Team Member";
                                const isDone =
                                  p.status === "completed" ||
                                  p.status === "internally_approved" ||
                                  p.status === "client_approved";
                                const st = PROJECT_STATUS_META[p.status];
                                const dl = getDeadlineMeta(
                                  p.deadline ?? p.client?.deadline,
                                  isDone
                                );

                                return (
                                  <div
                                    key={p.id}
                                    className="rounded-2xl border border-border/85 bg-muted/25 p-3.5 space-y-2"
                                  >
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                      <div className="min-w-0 space-y-1">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="font-heading text-sm font-bold text-foreground">
                                            {p.client?.businessName || p.title}
                                          </span>
                                          {p.client?.businessName &&
                                            p.title !== p.client.businessName && (
                                              <span className="text-[11px] text-muted-foreground">
                                                · {p.title}
                                              </span>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <Badge variant={isDone ? "lime" : st?.tone ?? "indigo"}>
                                            {st?.label ?? p.status}
                                          </Badge>
                                          <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
                                            {p.progress}%
                                          </span>
                                        </div>
                                      </div>

                                      <Link
                                        href={`/projects/${p.id}`}
                                        onClick={() => setEditingUserId(null)}
                                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 text-[11px] font-semibold text-foreground transition-colors hover:border-[#592CE5]/45 hover:bg-muted"
                                      >
                                        <span>Open</span>
                                        <ArrowRight className="h-3 w-3" />
                                      </Link>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-surface/85 px-3 py-2">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <Avatar
                                          name={acceptorName}
                                          src={acceptor?.avatarUrl}
                                          size="sm"
                                          className="h-6 w-6 text-[10px]"
                                        />
                                        <div className="min-w-0">
                                          <p className="text-[11px] font-semibold text-foreground truncate">
                                            Accepted by {acceptorName}
                                          </p>
                                          {p.collaborators.length > 0 && (
                                            <p className="text-[10px] text-muted-foreground truncate">
                                              Collaborators:{" "}
                                              {p.collaborators.map((c) => c.fullName).join(", ")}
                                            </p>
                                          )}
                                        </div>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-x-2 text-[10px] text-muted-foreground">
                                        {p.claimedAt && (
                                          <span>Accepted {formatDateTime(p.claimedAt)}</span>
                                        )}
                                        {dl && (
                                          <span className="inline-flex items-center gap-1 font-medium">
                                            · <CalendarClock className="h-3 w-3" /> {dl.shortLabel}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Unclaimed / Draft Projects Given by this Art Director */}
                        {awaitingProjects.length > 0 && (
                          <div className="space-y-2">
                            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-foreground">
                              <FolderKanban className="h-3.5 w-3.5 text-amber-500" />
                              <span>Given Projects Awaiting Acceptance ({awaitingProjects.length})</span>
                            </p>
                            <div className="space-y-1.5">
                              {awaitingProjects.map((p) => (
                                <Link
                                  key={p.id}
                                  href={`/projects/${p.id}`}
                                  onClick={() => setEditingUserId(null)}
                                  className="flex items-center justify-between gap-2 rounded-xl border border-border/75 bg-surface/90 px-3 py-2 transition-colors hover:border-[#592CE5]/45"
                                >
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-semibold text-foreground truncate">
                                        {p.client?.businessName || p.title}
                                      </span>
                                      <Badge
                                        variant={
                                          p.publicationStatus === "draft" ? "neutral" : "amber"
                                        }
                                      >
                                        {p.publicationStatus === "draft"
                                          ? "Draft"
                                          : "Available · Unclaimed"}
                                      </Badge>
                                    </div>
                                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                                      {p.publishedAt
                                        ? `Published ${formatRelativeTime(p.publishedAt)}`
                                        : `Created ${formatRelativeTime(p.createdAt)}`}
                                    </p>
                                  </div>
                                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                </Link>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Recent Art Director Activity */}
                        {memberLogs.length > 0 && (
                          <div className="space-y-2 border-t border-border/60 pt-3">
                            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              <Activity className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#EADFFF]" />
                              <span>Recent Activity by {editingUser.fullName}</span>
                            </p>
                            <div className="space-y-1.5">
                              {memberLogs.slice(0, 6).map((log) => (
                                <div
                                  key={log.id}
                                  className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-muted/25 px-3 py-2 text-[11px]"
                                >
                                  <span className="truncate text-foreground">
                                    <strong className="font-medium">
                                      {log.action.replace(/_/g, " ")}
                                    </strong>
                                    {log.details ? ` — ${log.details}` : ""}
                                  </span>
                                  <span className="shrink-0 text-[10px] text-muted-foreground">
                                    {formatRelativeTime(log.createdAt)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  }

                  const owned = projects.filter(
                    (p) =>
                      p.ownerId === editingUser.id ||
                      (!p.ownerId && p.ownerNameFallback === editingUser.fullName)
                  );
                  const collab = projects.filter(
                    (p) =>
                      p.ownerId !== editingUser.id &&
                      p.collaboratorIds.includes(editingUser.id)
                  );
                  const memberProjects = [
                    ...owned.map((p) => ({ project: p, roleTag: "Lead Owner" as const })),
                    ...collab.map((p) => ({ project: p, roleTag: "Collaborator" as const })),
                  ];
                  const completedWork = memberProjects.filter(
                    ({ project: p }) =>
                      p.status === "completed" ||
                      p.status === "internally_approved" ||
                      p.status === "client_approved" ||
                      p.status === "sent_to_client"
                  );
                  const activeOrReviewWork = memberProjects.filter(
                    ({ project: p }) =>
                      p.status !== "completed" &&
                      p.status !== "internally_approved" &&
                      p.status !== "client_approved" &&
                      p.status !== "sent_to_client"
                  );
                  const reviewCount = activeOrReviewWork.filter(
                    ({ project: p }) =>
                      p.status === "submitted" ||
                      p.status === "art_director_review" ||
                      p.status === "revision_required"
                  ).length;

                  return (
                    <div className="space-y-4 text-xs">
                      {/* Compact Individual Summary Stats */}
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        <div className="rounded-2xl border border-[#95C91A]/40 bg-[#D5FA73]/15 p-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Completed
                          </p>
                          <p className="mt-1 font-heading text-xl font-bold text-foreground">
                            {completedWork.length}
                          </p>
                        </div>
                        <div className="rounded-2xl border border-[#592CE5]/30 bg-[#592CE5]/8 p-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            In Progress
                          </p>
                          <p className="mt-1 font-heading text-xl font-bold text-foreground">
                            {activeOrReviewWork.length - reviewCount}
                          </p>
                        </div>
                        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Under Review
                          </p>
                          <p className="mt-1 font-heading text-xl font-bold text-foreground">
                            {reviewCount}
                          </p>
                        </div>
                        <div className="rounded-2xl border border-border/80 bg-muted/35 p-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Actions Logged
                          </p>
                          <p className="mt-1 font-heading text-xl font-bold text-foreground">
                            {memberLogs.length}
                          </p>
                        </div>
                      </div>

                      {/* Work Completed Details */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-foreground">
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#95C91A] dark:text-[#D5FA73]" />
                            <span>Work Completed ({completedWork.length})</span>
                          </p>
                        </div>

                        {completedWork.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20 p-4 text-center text-[11px] text-muted-foreground">
                            No completed projects recorded for {editingUser.fullName} yet.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {completedWork.map(({ project: p, roleTag }) => {
                              const assigner =
                                p.responsibleArtDirector ??
                                (p.createdBy
                                  ? profiles.find((u) => u.id === p.createdBy) ?? null
                                  : null);
                              const dl = getDeadlineMeta(
                                p.deadline ?? p.client?.deadline,
                                true
                              );
                              const st = PROJECT_STATUS_META[p.status];
                              const projLogs = memberLogs
                                .filter((l) => l.projectId === p.id)
                                .slice(0, 4);

                              return (
                                <div
                                  key={p.id}
                                  className="rounded-2xl border border-border/85 bg-muted/25 p-3.5 space-y-2"
                                >
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="min-w-0 space-y-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-heading text-sm font-bold text-foreground">
                                          {p.client?.businessName || p.title}
                                        </span>
                                        {p.client?.businessName &&
                                          p.title !== p.client.businessName && (
                                            <span className="text-[11px] text-muted-foreground">
                                              · {p.title}
                                            </span>
                                          )}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <Badge variant="lime">{st?.label ?? p.status}</Badge>
                                        <Badge variant="neutral">{roleTag}</Badge>
                                        <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
                                          {p.progress}% Complete
                                        </span>
                                      </div>
                                    </div>
                                    <Link
                                      href={`/projects/${p.id}`}
                                      onClick={() => setEditingUserId(null)}
                                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 text-[11px] font-semibold text-foreground transition-colors hover:border-[#592CE5]/45 hover:bg-muted"
                                    >
                                      <span>Open</span>
                                      <ArrowRight className="h-3 w-3" />
                                    </Link>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                                    <span>Assigned by: {assigner?.fullName ?? "Art Director"}</span>
                                    {p.claimedAt && (
                                      <span>· Claimed {formatDateTime(p.claimedAt)}</span>
                                    )}
                                    <span>· Updated {formatRelativeTime(p.lastActivityAt)}</span>
                                    {dl && (
                                      <span className="inline-flex items-center gap-1">
                                        · <CalendarClock className="h-3 w-3" /> {dl.shortLabel}
                                      </span>
                                    )}
                                  </div>

                                  {projLogs.length > 0 && (
                                    <div className="space-y-1 border-t border-border/50 pt-2">
                                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                        Member Work Trail
                                      </p>
                                      {projLogs.map((log) => (
                                        <div
                                          key={log.id}
                                          className="flex items-center justify-between gap-2 text-[11px]"
                                        >
                                          <span className="truncate text-foreground/90">
                                            • {log.details || log.action.replace(/_/g, " ")}
                                          </span>
                                          <span className="shrink-0 text-[10px] text-muted-foreground">
                                            {formatRelativeTime(log.createdAt)}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Ongoing & In-Review Work */}
                      <div className="space-y-2">
                        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-foreground">
                          <Clock className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#EADFFF]" />
                          <span>Active &amp; In-Review Work ({activeOrReviewWork.length})</span>
                        </p>
                        {activeOrReviewWork.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20 p-3.5 text-center text-[11px] text-muted-foreground">
                            No active tasks currently assigned to {editingUser.fullName}.
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {activeOrReviewWork.map(({ project: p, roleTag }) => {
                              const st = PROJECT_STATUS_META[p.status];
                              const dl = getDeadlineMeta(
                                p.deadline ?? p.client?.deadline,
                                false
                              );
                              return (
                                <Link
                                  key={p.id}
                                  href={`/projects/${p.id}`}
                                  onClick={() => setEditingUserId(null)}
                                  className="flex items-center justify-between gap-2 rounded-xl border border-border/75 bg-surface/90 px-3 py-2.5 transition-colors hover:border-[#592CE5]/45"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-semibold text-foreground truncate">
                                        {p.client?.businessName || p.title}
                                      </span>
                                      <Badge variant={st?.tone ?? "indigo"}>
                                        {st?.label ?? p.status}
                                      </Badge>
                                      <Badge variant="neutral">{roleTag}</Badge>
                                      <span className="text-[10px] font-semibold text-muted-foreground tabular-nums">
                                        {p.progress}%
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-2 text-[10px] text-muted-foreground">
                                      {p.claimedAt && (
                                        <span>Claimed {formatRelativeTime(p.claimedAt)}</span>
                                      )}
                                      {dl && (
                                        <span className="inline-flex items-center gap-0.5 font-medium">
                                          · <CalendarClock className="h-2.5 w-2.5" />{" "}
                                          {dl.shortLabel}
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

                      {/* Member Activity Timeline */}
                      {memberLogs.length > 0 && (
                        <div className="space-y-2 border-t border-border/60 pt-3">
                          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            <Activity className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#EADFFF]" />
                            <span>Recent Activity by {editingUser.fullName}</span>
                          </p>
                          <div className="space-y-1.5">
                            {memberLogs.slice(0, 6).map((log) => (
                              <div
                                key={log.id}
                                className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-muted/25 px-3 py-2 text-[11px]"
                              >
                                <span className="truncate text-foreground">
                                  <strong className="font-medium">
                                    {log.action.replace(/_/g, " ")}
                                  </strong>
                                  {log.details ? ` — ${log.details}` : ""}
                                </span>
                                <span className="shrink-0 text-[10px] text-muted-foreground">
                                  {formatRelativeTime(log.createdAt)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-muted/25 p-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {(uploadingMemberAvatarId === editingUser.id && pendingMemberAvatarPreview) || editingUser.avatarUrl ? (
                        <Avatar
                          name={editingUser.fullName}
                          src={
                            uploadingMemberAvatarId === editingUser.id && pendingMemberAvatarPreview
                              ? pendingMemberAvatarPreview
                              : editingUser.avatarUrl
                          }
                          size="md"
                        />
                      ) : (
                        <div className="h-8 w-8 overflow-hidden rounded-full border border-border shrink-0">
                          <EditorialPortraitIllustration
                            compact
                            name={editingUser.fullName}
                            email={editingUser.email}
                          />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">Profile Picture</p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          Displayed across member cards, tiles &amp; project ownership badges
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-[11px] font-medium text-foreground shadow-2xs transition-colors hover:border-[#592CE5]/45 hover:bg-muted">
                        {uploadingMemberAvatarId === editingUser.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#592CE5]" />
                        ) : (
                          <Upload className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#EADFFF]" />
                        )}
                        <span>
                          {uploadingMemberAvatarId === editingUser.id
                            ? "Uploading..."
                            : editingUser.avatarUrl
                              ? "Change"
                              : "Upload"}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={uploadingMemberAvatarId === editingUser.id}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void updateMemberAvatar(editingUser.id, f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      {editingUser.avatarUrl && uploadingMemberAvatarId !== editingUser.id && (
                        <button
                          type="button"
                          onClick={() => void updateMemberAvatar(editingUser.id, null)}
                          className="cursor-pointer rounded-full border border-border/80 px-2.5 py-1 text-[11px] font-medium text-rose-600 transition-colors hover:border-rose-400/50 hover:bg-rose-500/10 dark:text-rose-400"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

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
              )}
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
