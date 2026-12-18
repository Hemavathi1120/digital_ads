"use client";

import React, { useCallback, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Briefcase,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Film,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Link2,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { DeleteProjectDialog } from "@/components/projects/DeleteProjectDialog";
import { PreferredTrackPicker } from "@/components/projects/PreferredTrackPicker";
import { ProjectTunnel } from "@/components/tunnel/ProjectTunnel";
import {
  VerticalTile,
  TILE_STAGGER_CONTAINER,
  TILE_STAGGER_ITEM,
  LIVING_SPRING,
} from "@/components/tiles/VerticalTile";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAppContext } from "@/components/providers/AppProviders";
import { cn, formatDateTime, formatRelativeTime } from "@/lib/utils";
import {
  AssetCategory,
  AssetItem,
  ClientFileRef,
  Deliverable,
  DepartmentKey,
  NotificationItem,
  PROJECT_STATUS_META,
  Profile,
  ProjectDetailSnapshot,
  PromptRecord,
  ServiceItem,
  getPreferredTrackLabel,
} from "@/types/domain";

interface ProjectWorkspaceClientProps {
  initialDetail: ProjectDetailSnapshot;
  currentUser: Profile;
  profiles: Profile[];
  services?: ServiceItem[];
  notifications: NotificationItem[];
  mode: "supabase" | "preview";
  initialTab?: string;
  initialWorkItemId?: string;
}

type WorkspaceTileKey = "brand" | "production" | "review";
type UploadKind = AssetCategory | "prompt";

const TOOL_OPTIONS = [
  "ChatGPT",
  "Gemini",
  "Claude",
  "Grok",
  "Google Flow",
  "Antigravity",
  "Figma",
  "GitHub",
  "Vercel",
  "Meta Ads Manager",
];

function isImageUrl(url: string | null | undefined, mime?: string | null) {
  if (mime?.startsWith("image/")) return true;
  return Boolean(url && /\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(url));
}

function isVideoUrl(url: string | null | undefined, mime?: string | null) {
  if (mime?.startsWith("video/")) return true;
  return Boolean(url && /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url));
}

export function ProjectWorkspaceClient({
  initialDetail,
  currentUser,
  profiles,
  notifications,
  mode,
}: ProjectWorkspaceClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useAppContext();
  const [detail, setDetail] = useState<ProjectDetailSnapshot>(initialDetail);
  const [busy, setBusy] = useState(false);
  const [claimConfirmed, setClaimConfirmed] = useState(false);
  const [approvalSuccessId, setApprovalSuccessId] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const project = detail.project;
  const client = project.client;
  const isAD = currentUser.roleKey === "art_director";
  const isOwner = project.ownerId === currentUser.id;
  const isCollab = project.collaboratorIds.includes(currentUser.id);
  const canEditProduction = isAD || isOwner || isCollab;

  const homeProjectsHref = isAD
    ? `/art-director?view=projects&client=${encodeURIComponent(project.clientId)}`
    : "/team";

  const tileParam = searchParams.get("tile");
  const activeTile: WorkspaceTileKey | null =
    tileParam === "brand" || tileParam === "production" || tileParam === "review"
      ? tileParam
      : null;

  const setTileParam = useCallback(
    (nextTile: WorkspaceTileKey | null) => {
      const url = nextTile
        ? `/projects/${project.id}?tile=${nextTile}`
        : `/projects/${project.id}`;
      router.push(url, { scroll: false });
    },
    [project.id, router]
  );

  const uploadPanelOpen = searchParams.get("upload") === "1";
  const previewAssetId = searchParams.get("asset");
  const previewPromptId = searchParams.get("prompt");
  const selectedDeliverableId = searchParams.get("submission");

  const setOverlayParam = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) next.delete(k);
        else next.set(k, v);
      }
      const qs = next.toString();
      router.push(qs ? `/projects/${project.id}?${qs}` : `/projects/${project.id}`, {
        scroll: false,
      });
    },
    [project.id, router, searchParams]
  );
  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const teamMembers = useMemo(
    () => profiles.filter((p) => p.roleKey === "team_member" && p.isActive && p.isApproved),
    [profiles]
  );

  const refreshDetail = useCallback(async () => {
    const res = await fetch(`/api/projects/${project.id}`, { cache: "no-store" });
    if (res.ok) {
      const next = (await res.json()) as ProjectDetailSnapshot;
      setDetail(next);
    }
  }, [project.id]);

  // ── Block 2: Brand Details & Product Requirements ───────────────────
  const [editingBrand, setEditingBrand] = useState(false);
  const [brandPreviewFile, setBrandPreviewFile] = useState<ClientFileRef | null>(null);
  const [brandForm, setBrandForm] = useState({
    businessName: client?.businessName ?? "",
    contactPerson: client?.contactPerson ?? "",
    phone: client?.phone ?? "",
    email: client?.email ?? "",
    address: client?.address ?? "",
    website: client?.website ?? "",
    requirements: client?.requirements ?? project.requirements ?? "",
    additionalInstructions:
      client?.additionalInstructions ?? project.additionalInstructions ?? "",
  });
  const [brandPreferredDepts, setBrandPreferredDepts] = useState<DepartmentKey[]>(
    () => project.departments.map((d) => d.departmentKey)
  );

  async function saveBrandDetails(publishNow?: boolean) {
    if (!client) return;
    setBusy(true);
    try {
      const [clientRes, projRes] = await Promise.all([
        fetch("/api/clients", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: client.id,
            businessName: brandForm.businessName,
            contactPerson: brandForm.contactPerson,
            phone: brandForm.phone,
            email: brandForm.email,
            address: brandForm.address,
            website: brandForm.website || null,
          }),
        }),
        fetch(`/api/projects/${project.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            requirements: brandForm.requirements,
            additionalInstructions: brandForm.additionalInstructions,
            preferredDepartments: brandPreferredDepts,
            ...(publishNow ? { publicationStatus: "published" } : {}),
          }),
        }),
      ]);
      const clientData = (await clientRes.json()) as { error?: string };
      const projData = (await projRes.json()) as { error?: string };
      if (!clientRes.ok || !projRes.ok) {
        toast({
          title: "Save failed",
          description: projData.error || clientData.error,
          variant: "error",
        });
        return;
      }
      toast({
        title: publishNow ? "Project Published" : "Brief Updated",
        variant: "success",
      });
      setEditingBrand(false);
      await refreshDetail();
    } finally {
      setBusy(false);
    }
  }

  // ── Block 1: Take Responsibility ────────────────────────────────────
  async function handleClaimProject() {
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/claim`, { method: "POST" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Claim Failed", description: data.error, variant: "error" });
        await refreshDetail();
        return;
      }
      setClaimConfirmed(true);
      toast({
        title: "Ownership Confirmed",
        description: "You now own this project.",
        variant: "success",
      });
      await refreshDetail();
    } finally {
      setBusy(false);
    }
  }

  // ── Block 3: Production Workspace Upload & Preview ──────────────────
  const [uploadCategory, setUploadCategory] = useState<UploadKind>("image");
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadComments, setUploadComments] = useState("");
  const [uploadFileUrl, setUploadFileUrl] = useState("");
  const [uploadStoragePath, setUploadStoragePath] = useState<string | null>(null);
  const [uploadMime, setUploadMime] = useState<string | null>(null);
  const [uploadSize, setUploadSize] = useState<number | null>(null);
  const [uploadExternalUrl, setUploadExternalUrl] = useState("");
  const [promptTool, setPromptTool] = useState("ChatGPT");
  const [promptModel, setPromptModel] = useState("");
  const [promptText, setPromptText] = useState("");
  const [uploadingFile, setUploadingFile] = useState(false);

  const previewAsset: AssetItem | null =
    detail.assets.find((a) => a.id === previewAssetId) ?? null;
  const previewPrompt: PromptRecord | null =
    detail.prompts.find((p) => p.id === previewPromptId) ?? null;

  async function handleFileSelect(files: FileList | null, target: "asset" | "deliverable") {
    const file = files?.[0];
    if (!file) return;
    setUploadingFile(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("bucket", target === "deliverable" ? "deliverables" : "project-assets");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = (await res.json()) as {
        url?: string;
        storagePath?: string | null;
        mimeType?: string;
        size?: number;
        error?: string;
      };
      if (!res.ok || !data.url) {
        toast({ title: "Upload failed", description: data.error ?? "Upload error", variant: "error" });
        return;
      }
      if (target === "deliverable") {
        setDelivFileUrl(data.url);
        if (!delivTitle) setDelivTitle(file.name);
      } else {
        setUploadFileUrl(data.url);
        setUploadStoragePath(data.storagePath ?? null);
        setUploadMime(data.mimeType ?? file.type);
        setUploadSize(data.size ?? file.size);
        if (!uploadTitle) setUploadTitle(file.name);
      }
      toast({ title: "File ready", description: `${file.name} uploaded.`, variant: "success" });
    } finally {
      setUploadingFile(false);
    }
  }

  async function handleSaveUploadContent(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadTitle.trim()) {
      toast({ title: "Title required", variant: "warning" });
      return;
    }
    setBusy(true);
    try {
      if (uploadCategory === "prompt") {
        if (!promptText.trim()) {
          toast({ title: "Prompt text required", variant: "warning" });
          setBusy(false);
          return;
        }
        const res = await fetch(`/api/projects/${project.id}/prompts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: uploadTitle,
            promptText,
            aiTool: promptTool,
            model: promptModel,
            settings: uploadComments ? { comments: uploadComments } : {},
            outputSummary: uploadComments || "Production prompt record",
            outputUrl: uploadFileUrl || uploadExternalUrl || null,
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          toast({ title: "Save failed", description: data.error, variant: "error" });
          return;
        }
      } else {
        const res = await fetch(`/api/projects/${project.id}/assets`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: uploadTitle,
            category: uploadCategory,
            fileUrl: uploadFileUrl || null,
            storagePath: uploadStoragePath,
            externalUrl: uploadExternalUrl || null,
            toolName: uploadComments || null,
            mimeType: uploadMime,
            fileSize: uploadSize,
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          toast({ title: "Save failed", description: data.error, variant: "error" });
          return;
        }
      }

      setUploadTitle("");
      setUploadComments("");
      setUploadFileUrl("");
      setUploadStoragePath(null);
      setUploadMime(null);
      setUploadSize(null);
      setUploadExternalUrl("");
      setPromptModel("");
      setPromptText("");
      setOverlayParam({ upload: null });
      toast({ title: "Saved to Production Workspace", variant: "success" });
      await refreshDetail();
    } finally {
      setBusy(false);
    }
  }

  // ── Block 4: Assignment, Review & Approval ──────────────────────────
  const [reassignOwnerId, setReassignOwnerId] = useState(project.ownerId ?? "");
  const [manageOwnerOpen, setManageOwnerOpen] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<Record<string, string>>({});
  const [commentBody, setCommentBody] = useState("");

  const [delivTitle, setDelivTitle] = useState("");
  const [delivFileUrl, setDelivFileUrl] = useState("");
  const [delivExternalUrl, setDelivExternalUrl] = useState("");
  const [delivNotes, setDelivNotes] = useState("");
  const [targetDeliverableId, setTargetDeliverableId] = useState<string>("");

  const selectedDeliverable: Deliverable | null =
    detail.deliverables.find((d) => d.id === selectedDeliverableId) ?? null;

  async function handleDeliverableAction(isDraft: boolean) {
    if (!delivTitle.trim() && !targetDeliverableId) {
      toast({ title: "Deliverable title required", variant: "warning" });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/deliverables`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliverableId: targetDeliverableId || null,
          title: delivTitle,
          description: delivNotes,
          fileUrl: delivFileUrl || null,
          externalUrl: delivExternalUrl || null,
          notes: delivNotes,
          isDraft,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Action failed", description: data.error, variant: "error" });
        return;
      }
      setDelivTitle("");
      setDelivFileUrl("");
      setDelivExternalUrl("");
      setDelivNotes("");
      setTargetDeliverableId("");
      toast({
        title: isDraft ? "Draft Saved" : "Submitted for Review",
        description: isDraft
          ? "Saved securely inside version history."
          : "Art Director notified for review.",
        variant: "success",
      });
      await refreshDetail();
    } finally {
      setBusy(false);
    }
  }

  async function handleReassign(nextOwnerId: string | null) {
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerId: nextOwnerId }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Failed", description: data.error, variant: "error" });
        return;
      }
      setReassignOwnerId(nextOwnerId ?? "");
      toast({
        title: nextOwnerId ? "Ownership Reassigned" : "Ownership Released",
        variant: "success",
      });
      await refreshDetail();
    } finally {
      setBusy(false);
    }
  }

  async function handleReview(deliverableId: string, decision: "approved" | "revision_required") {
    const feedback = reviewFeedback[deliverableId]?.trim() || "";
    if (decision === "revision_required" && !feedback) {
      toast({
        title: "Feedback required",
        description: "Please enter revision instructions before requesting changes.",
        variant: "warning",
      });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deliverableId, decision, feedback }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Review failed", description: data.error, variant: "error" });
        return;
      }
      if (decision === "approved") {
        setApprovalSuccessId(deliverableId);
      }
      toast({
        title: decision === "approved" ? "Deliverable Approved" : "Changes Requested",
        variant: decision === "approved" ? "success" : "warning",
      });
      await refreshDetail();
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkCompleted() {
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "completed",
          progress: 100,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Failed", description: data.error, variant: "error" });
        return;
      }
      toast({ title: "Project Marked Completed", variant: "success" });
      await refreshDetail();
    } finally {
      setBusy(false);
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: commentBody, isInternal: true }),
      });
      if (res.ok) {
        setCommentBody("");
        await refreshDetail();
      }
    } finally {
      setBusy(false);
    }
  }

  const latestRevision = detail.reviews.find((r) => r.decision === "revision_required");
  const isCompleted = project.status === "completed";
  const isRevision = project.status === "revision_required";
  const isDraft = project.publicationStatus === "draft";
  const statusLabel = isDraft
    ? "Draft"
    : !project.ownerId && project.status === "available"
    ? "Available"
    : PROJECT_STATUS_META[project.status]?.label ?? project.status;

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refreshDetail}
      onBack={activeTile ? () => setTileParam(null) : undefined}
      backHref={activeTile ? undefined : homeProjectsHref}
      backLabel={activeTile ? "Project Tiles" : "Projects"}
    >
      {/* Immediately Visible Project Header + Live Progress Tunnel */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="relative mb-7 overflow-hidden rounded-3xl border border-border/80 bg-surface/85 p-5 shadow-xl shadow-[#3E346F]/5 backdrop-blur-2xl sm:p-6 dark:bg-[#1A1529]/85 dark:shadow-black/35"
      >
        {/* Subtle top ambient optical glow */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/tile-tunnel.jpg"
          alt=""
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-12 dark:opacity-22"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-surface/95 via-surface/85 to-surface/90 dark:from-[#15121F]/92 dark:via-[#1B162C]/85 dark:to-[#15121F]/95"
        />

        <div className="relative z-10 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              {client?.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={client.logoUrl}
                  alt={client.businessName}
                  className="h-11 w-11 rounded-2xl border border-border object-cover shadow-xs"
                />
              ) : (
                <Avatar name={client?.businessName || project.title} size="md" />
              )}
              <div>
                <h1 className="font-heading text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  {client?.businessName || project.title}
                </h1>
                <p className="text-xs text-muted-foreground">
                  {project.title}
                  {project.isRepeatCampaign ? ` · Campaign #${project.campaignNumber ?? 2}` : ""}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isAD && isDraft && (
                <Button size="sm" disabled={busy} onClick={() => void saveBrandDetails(true)}>
                  Publish Project
                </Button>
              )}
              {isAD && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setDeleteDialogOpen(true)}
                  className="hover:border-rose-400/50 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                  title="Delete Project"
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  Delete
                </Button>
              )}
              {currentUser.roleKey === "team_member" &&
                project.publicationStatus === "published" &&
                !project.ownerId && (
                  <Button size="sm" disabled={busy} onClick={() => void handleClaimProject()}>
                    <UserCheck className="mr-1.5 h-4 w-4" />
                    Take Responsibility
                  </Button>
                )}
              {project.ownerId && (
                <div className="inline-flex items-center gap-2 rounded-full border border-[#592CE5]/30 bg-surface/80 px-3 py-1 text-xs font-semibold text-foreground shadow-2xs backdrop-blur-md dark:border-[#EADFFF]/20 dark:bg-[#15121F]/80">
                  <Avatar
                    name={project.owner?.fullName || "Team Member"}
                    src={project.owner?.avatarUrl}
                    size="sm"
                    className="h-5 w-5 text-[9px]"
                  />
                  <span>Claimed by {project.owner?.fullName || "Team Member"}</span>
                </div>
              )}
              <Badge
                variant={
                  isDraft
                    ? "neutral"
                    : isCompleted || project.status === "internally_approved"
                    ? "lime"
                    : isRevision
                    ? "amber"
                    : "indigo"
                }
              >
                {statusLabel}
              </Badge>
            </div>
          </div>

          {claimConfirmed && (
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex items-center gap-2 rounded-2xl border border-[#D5FA73] bg-[#D5FA73]/25 px-4 py-2.5 text-xs font-semibold text-[#15121F] dark:text-[#D5FA73]"
            >
              <CheckCircle2 className="h-4 w-4" />
              Ownership confirmed! Production Workspace and Submission controls are now unlocked for you.
            </motion.div>
          )}

          <ProjectTunnel
            status={project.status}
            publicationStatus={project.publicationStatus}
            progress={project.progress}
            ownerName={project.owner?.fullName ?? null}
            artDirectorName={project.responsibleArtDirector?.fullName ?? null}
            publishedAt={project.publishedAt}
            claimedAt={project.claimedAt}
            lastActivityAt={project.lastActivityAt}
          />
        </div>
      </motion.section>

      <AnimatePresence mode="wait">
        {activeTile === null ? (
          /* ── THREE VERTICAL INTERACTIVE WORKSPACE TILES ── */
          <motion.div
            key="ws-gallery"
            variants={TILE_STAGGER_CONTAINER}
            initial="hidden"
            animate="show"
            exit={{ opacity: 0, scale: 0.98 }}
            className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-6 sm:grid-cols-3"
          >
            {/* Tile 1: Brand Details */}
            <motion.div variants={TILE_STAGGER_ITEM}>
              <VerticalTile
                layoutId="ws-tile-brand"
                onClick={() => setTileParam("brand")}
                accent="indigo"
                backgroundImage="/images/tile-brand.jpg"
                ariaLabel="Open Brand Details"
                topRight={
                  <Badge variant="neutral">
                    {(client?.brandAssets.length ?? 0) + (client?.referenceFiles.length ?? 0)} Files
                  </Badge>
                }
                visual={
                  client?.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={client.logoUrl}
                      alt={client.businessName}
                      className="h-20 w-20 rounded-2xl border border-border bg-surface/90 object-cover shadow-md"
                    />
                  ) : (
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-surface/85 text-foreground shadow-md backdrop-blur-md dark:bg-[#15121F]/75">
                      <Briefcase className="h-8 w-8" />
                    </div>
                  )
                }
                footer={
                  <div>
                    <h2 className="font-heading text-base font-bold text-foreground">
                      Brand &amp; Product Brief
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground truncate">
                      {client?.businessName || project.title}
                    </p>
                  </div>
                }
              />
            </motion.div>

            {/* Tile 2: Production Workspace */}
            <motion.div variants={TILE_STAGGER_ITEM}>
              <VerticalTile
                layoutId="ws-tile-production"
                onClick={() => setTileParam("production")}
                accent="indigo"
                backgroundImage="/images/tile-production.jpg"
                ariaLabel="Open Production Workspace"
                topRight={
                  <Badge variant="indigo">
                    {detail.assets.length + detail.prompts.length} Items
                  </Badge>
                }
                visual={
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#592CE5]/40 bg-surface/85 text-[#592CE5] shadow-md backdrop-blur-md dark:bg-[#15121F]/75 dark:text-[#EADFFF]">
                    <Layers className="h-8 w-8" />
                  </div>
                }
                footer={
                  <div>
                    <h2 className="font-heading text-base font-bold text-foreground">
                      Production Workspace
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Media, prompts &amp; links
                    </p>
                  </div>
                }
              />
            </motion.div>

            {/* Tile 3: Assignment, Review & Approval */}
            <motion.div variants={TILE_STAGGER_ITEM}>
              <VerticalTile
                layoutId="ws-tile-review"
                onClick={() => setTileParam("review")}
                accent={isCompleted ? "lime" : isRevision ? "amber" : "indigo"}
                backgroundImage="/images/tile-review.jpg"
                ariaLabel="Open Assignment, Review & Approval"
                topRight={
                  <Badge variant={detail.deliverables.length > 0 ? "indigo" : "neutral"}>
                    {detail.deliverables.length} Submissions
                  </Badge>
                }
                visual={
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#D5FA73]/60 bg-surface/85 text-[#15121F] shadow-md backdrop-blur-md dark:bg-[#15121F]/75 dark:text-[#D5FA73]">
                    <ShieldCheck className="h-8 w-8" />
                  </div>
                }
                footer={
                  <div>
                    <h2 className="font-heading text-base font-bold text-foreground">
                      Assignment, Review &amp; Approval
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground truncate">
                      {project.owner?.fullName || "Unassigned"}
                    </p>
                  </div>
                }
              />
            </motion.div>
          </motion.div>
        ) : activeTile === "brand" ? (
          /* ── EXPANDED 2: BRAND DETAILS & PRODUCT REQUIREMENTS (SIDE BY SIDE) ── */
          <motion.div
            key="ws-brand"
            layoutId="ws-tile-brand"
            transition={LIVING_SPRING}
            className="rounded-3xl border border-border bg-surface/90 p-6 shadow-xl backdrop-blur-xl sm:p-8 space-y-6 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <h2 className="font-heading text-xl font-bold text-foreground">
                  Brand &amp; Product Brief
                </h2>
                <p className="text-muted-foreground">
                  Brand details and product requirements displayed side by side.
                </p>
              </div>
              {isAD && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (!editingBrand) {
                      setBrandPreferredDepts(project.departments.map((d) => d.departmentKey));
                    }
                    setEditingBrand((v) => !v);
                  }}
                >
                  <Pencil className="mr-1.5 h-3.5 w-3.5" />
                  {editingBrand ? "Cancel" : "Edit Brief"}
                </Button>
              )}
            </div>

            {editingBrand ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  {/* Edit Left: Brand Details */}
                  <div className="space-y-3 rounded-2xl border border-border bg-muted/20 p-4">
                    <p className="font-heading text-sm font-semibold text-foreground">
                      Brand Details
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-medium">Brand / Business Name</label>
                        <Input
                          value={brandForm.businessName}
                          onChange={(e) => setBrandForm({ ...brandForm, businessName: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium">Contact Person</label>
                        <Input
                          value={brandForm.contactPerson}
                          onChange={(e) => setBrandForm({ ...brandForm, contactPerson: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium">Phone Number</label>
                        <Input
                          value={brandForm.phone}
                          onChange={(e) => setBrandForm({ ...brandForm, phone: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium">Email</label>
                        <Input
                          value={brandForm.email}
                          onChange={(e) => setBrandForm({ ...brandForm, email: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium">Business Address</label>
                        <Input
                          value={brandForm.address}
                          onChange={(e) => setBrandForm({ ...brandForm, address: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium">Website</label>
                        <Input
                          value={brandForm.website}
                          onChange={(e) => setBrandForm({ ...brandForm, website: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Edit Right: Product Requirements */}
                  <div className="space-y-3 rounded-2xl border border-border bg-muted/20 p-4">
                    <p className="font-heading text-sm font-semibold text-foreground">
                      Product Requirements
                    </p>
                    <div>
                      <label className="mb-1 block font-medium">Product Requirements</label>
                      <Textarea
                        rows={4}
                        value={brandForm.requirements}
                        onChange={(e) => setBrandForm({ ...brandForm, requirements: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Additional Instructions</label>
                      <Textarea
                        rows={3}
                        value={brandForm.additionalInstructions}
                        onChange={(e) =>
                          setBrandForm({ ...brandForm, additionalInstructions: e.target.value })
                        }
                      />
                    </div>
                    <PreferredTrackPicker
                      selected={brandPreferredDepts}
                      onChange={setBrandPreferredDepts}
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Button size="sm" disabled={busy} onClick={() => void saveBrandDetails(false)}>
                    Save Changes
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                {/* Left Side: Brand Details */}
                <div className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5">
                  <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
                    <h3 className="font-heading text-sm font-bold text-foreground">
                      Brand Details
                    </h3>
                    <Badge variant="neutral">Client Profile</Badge>
                  </div>

                  <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface/70 p-3.5">
                    {client?.logoUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setBrandPreviewFile({
                            id: "logo",
                            name: `${client.businessName} Logo`,
                            url: client.logoUrl!,
                            type: "image/png",
                          })
                        }
                        className="shrink-0 focus:outline-none"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={client.logoUrl}
                          alt={client.businessName}
                          className="h-14 w-14 rounded-2xl border border-border object-cover hover:opacity-90"
                        />
                      </button>
                    ) : (
                      <Avatar name={client?.businessName || project.title} size="lg" />
                    )}
                    <div className="min-w-0 space-y-1">
                      <p className="font-heading text-sm font-bold text-foreground">
                        {client?.businessName || project.title}
                      </p>
                      <p className="text-muted-foreground">{client?.contactPerson}</p>
                      {client?.website && (
                        <a
                          href={client.website}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#592CE5] hover:underline dark:text-[#EADFFF]"
                        >
                          <Globe className="h-3 w-3" />
                          Visit Website
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-surface/70 p-3.5 sm:grid-cols-3">
                    <div>
                      <p className="text-[11px] font-medium text-muted-foreground">Email</p>
                      <p className="mt-1 flex items-center gap-1.5 font-medium text-foreground">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{client?.email || "—"}</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-muted-foreground">Phone</p>
                      <p className="mt-1 flex items-center gap-1.5 font-medium text-foreground">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{client?.phone || "—"}</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-muted-foreground">Address</p>
                      <p className="mt-1 flex items-center gap-1.5 font-medium text-foreground">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{client?.address || "—"}</span>
                      </p>
                    </div>
                  </div>

                  {client && client.brandAssets.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="font-semibold text-foreground">
                        Brand Assets ({client.brandAssets.length})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {client.brandAssets.map((f, idx) => (
                          <button
                            key={`${f.url}-${idx}`}
                            type="button"
                            onClick={() => setBrandPreviewFile(f)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 hover:border-[#592CE5]/50"
                          >
                            <ImageIcon className="h-3.5 w-3.5" />
                            <span className="max-w-44 truncate">{f.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Side: Product Requirements */}
                <div className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
                    <h3 className="font-heading text-sm font-bold text-foreground">
                      Product Requirements
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {project.departments.map((d) => (
                        <Badge key={d.id} variant="indigo">
                          {getPreferredTrackLabel(d.departmentKey)}
                        </Badge>
                      ))}
                      <Badge variant="indigo">Priority: {project.priority}</Badge>
                    </div>
                  </div>

                  <div className="space-y-3 rounded-2xl border border-border bg-surface/70 p-4">
                    <p className="whitespace-pre-wrap leading-relaxed text-foreground/90">
                      {project.requirements || client?.requirements || "—"}
                    </p>
                    {(project.additionalInstructions || client?.additionalInstructions) && (
                      <div className="border-t border-border/60 pt-3">
                        <p className="font-semibold text-foreground">Additional Instructions</p>
                        <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
                          {project.additionalInstructions || client?.additionalInstructions}
                        </p>
                      </div>
                    )}
                  </div>

                  {project.isRepeatCampaign && project.reusedContext?.sourceCampaignTitle && (
                    <div className="rounded-2xl border border-[#592CE5]/35 bg-[#592CE5]/8 p-3.5">
                      <p className="flex items-center gap-1.5 font-semibold text-foreground">
                        <History className="h-4 w-4 text-[#592CE5]" />
                        Previous Campaign: {project.reusedContext.sourceCampaignTitle}
                      </p>
                      {project.reusedContext.reusedFeedbackSummary && (
                        <p className="mt-1 text-muted-foreground">
                          {project.reusedContext.reusedFeedbackSummary}
                        </p>
                      )}
                    </div>
                  )}

                  {client && client.referenceFiles.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="font-semibold text-foreground">
                        Reference Files ({client.referenceFiles.length})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {client.referenceFiles.map((f, idx) => (
                          <button
                            key={`${f.url}-${idx}`}
                            type="button"
                            onClick={() => setBrandPreviewFile(f)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 hover:border-[#592CE5]/50"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span className="max-w-44 truncate">{f.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        ) : activeTile === "production" ? (
          /* ── EXPANDED 3: PRODUCTION WORKSPACE ── */
          <motion.div
            key="ws-production"
            layoutId="ws-tile-production"
            transition={LIVING_SPRING}
            className="space-y-6 rounded-3xl border border-border bg-surface/90 p-6 shadow-xl backdrop-blur-xl sm:p-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <h2 className="font-heading text-xl font-bold text-foreground">
                  Production Workspace
                </h2>
                <p className="text-xs text-muted-foreground">
                  {canEditProduction
                    ? "Use the Upload Content vertical tile to add files, prompts, and links, or select any media tile to preview."
                    : "Read-only gallery view. Only the project owner can upload or modify production content."}
                </p>
              </div>
              <Badge variant="indigo">
                {detail.assets.length + detail.prompts.length} Saved Items
              </Badge>
            </div>

            {/* Vertical Tile Gallery (Upload Content tile + Media Tiles + Prompt Tiles) */}
            <motion.div
              variants={TILE_STAGGER_CONTAINER}
              initial="hidden"
              animate="show"
              className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            >
              {canEditProduction && (
                <motion.div variants={TILE_STAGGER_ITEM}>
                  <VerticalTile
                    onClick={() => setOverlayParam({ upload: "1" })}
                    accent="indigo"
                    backgroundImage="/images/tile-production.jpg"
                    ariaLabel="Upload Content"
                    className="border-dashed border-[#592CE5]/45 bg-[#592CE5]/5 dark:bg-[#3E346F]/20"
                    topRight={<Badge variant="indigo">Upload</Badge>}
                    visual={
                      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#592CE5]/40 bg-surface/85 text-[#592CE5] shadow-md backdrop-blur-md dark:bg-[#15121F]/75 dark:text-[#EADFFF]">
                        <Upload className="h-8 w-8" />
                      </div>
                    }
                    footer={
                      <div>
                        <h3 className="font-heading text-base font-semibold text-foreground">
                          Upload Content
                        </h3>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Images, videos, prompts &amp; links
                        </p>
                      </div>
                    }
                  />
                </motion.div>
              )}

              {/* Saved Prompt Vertical Tiles */}
              {detail.prompts.map((pr) => (
                <motion.div key={`prompt-${pr.id}`} variants={TILE_STAGGER_ITEM}>
                  <VerticalTile
                    layoutId={`media-prompt-${pr.id}`}
                    onClick={() => setOverlayParam({ prompt: pr.id })}
                    accent="indigo"
                    ariaLabel={`Preview prompt ${pr.title}`}
                    topRight={<Badge variant="indigo">Prompt · v{pr.version}</Badge>}
                    visual={
                      <div className="w-full space-y-2 rounded-2xl border border-border bg-muted/45 p-3 text-left">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#592CE5] dark:text-[#EADFFF]">
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>{pr.aiTool}</span>
                        </div>
                        <p className="line-clamp-3 font-mono text-[11px] leading-relaxed text-foreground/90">
                          {pr.promptText}
                        </p>
                      </div>
                    }
                    footer={
                      <div className="space-y-1">
                        <h3 className="font-heading text-sm font-semibold text-foreground line-clamp-1">
                          {pr.title}
                        </h3>
                        <p className="text-[11px] text-muted-foreground line-clamp-1">
                          {pr.outputSummary || pr.model || "Saved prompt"}
                        </p>
                        <div className="flex items-center justify-between text-[10px] text-muted-foreground/80">
                          <span>{pr.createdBy ? profileMap.get(pr.createdBy)?.fullName ?? "Member" : "Member"}</span>
                          <span>v{pr.version}</span>
                        </div>
                      </div>
                    }
                  />
                </motion.div>
              ))}

              {/* Saved Media & Link Vertical Tiles */}
              {detail.assets.map((asset) => {
                const url = asset.fileUrl || asset.externalUrl;
                const img = isImageUrl(url, asset.mimeType);
                const vid = isVideoUrl(url, asset.mimeType);
                const uploader = asset.uploadedBy
                  ? profileMap.get(asset.uploadedBy)?.fullName ?? "Member"
                  : "Member";

                return (
                  <motion.div key={`asset-${asset.id}`} variants={TILE_STAGGER_ITEM}>
                    <VerticalTile
                      layoutId={`media-asset-${asset.id}`}
                      onClick={() => setOverlayParam({ asset: asset.id })}
                      accent="neutral"
                      ariaLabel={`Preview ${asset.title}`}
                      topRight={<Badge variant="neutral">{asset.category}</Badge>}
                      visual={
                        img && url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={url}
                            alt={asset.title}
                            className="h-28 w-full rounded-2xl border border-border object-cover shadow-xs"
                          />
                        ) : vid && url ? (
                          <div className="relative flex h-28 w-full flex-col items-center justify-center rounded-2xl border border-border bg-[#15121F] text-white">
                            <Film className="h-9 w-9 text-[#D5FA73]" />
                            <span className="mt-1 text-[11px] text-white/80">Play Video</span>
                          </div>
                        ) : (
                          <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-border bg-muted/60 text-foreground">
                            {asset.externalUrl ? (
                              <Link2 className="h-9 w-9" />
                            ) : (
                              <FileText className="h-9 w-9" />
                            )}
                          </div>
                        )
                      }
                      footer={
                        <div className="space-y-1">
                          <h3 className="font-heading text-sm font-semibold text-foreground line-clamp-1">
                            {asset.title}
                          </h3>
                          {asset.toolName && (
                            <p className="text-[11px] text-muted-foreground line-clamp-1">
                              {asset.toolName}
                            </p>
                          )}
                          <div className="flex items-center justify-between text-[10px] text-muted-foreground/80">
                            <span>{uploader}</span>
                            <span>{formatRelativeTime(asset.createdAt)}</span>
                          </div>
                        </div>
                      }
                    />
                  </motion.div>
                );
              })}
            </motion.div>

            {detail.assets.length === 0 && detail.prompts.length === 0 && !canEditProduction && (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No production assets or prompts have been uploaded yet.
              </p>
            )}
          </motion.div>
        ) : (
          /* ── EXPANDED 4: SIMPLE REVIEW SUBMISSIONS & TEAM CHAT ── */
          <motion.div
            key="ws-review"
            layoutId="ws-tile-review"
            transition={LIVING_SPRING}
            className="space-y-6 rounded-3xl border border-border bg-surface/90 p-6 shadow-xl backdrop-blur-xl sm:p-8 text-xs"
          >
            {/* Compact Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <h2 className="font-heading text-xl font-bold text-foreground">
                  Review &amp; Chat
                </h2>
                <p className="text-muted-foreground">
                  {isAD
                    ? "Inspect team submissions and chat directly with the project owner."
                    : isOwner || isCollab
                    ? "Submit your work for review and chat directly with the Art Director."
                    : "View project submissions and review conversation."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isAD && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setManageOwnerOpen((v) => !v)}
                  >
                    Owner: {project.owner?.fullName || "Unassigned"}
                  </Button>
                )}
                {isAD && !isCompleted && (
                  <Button size="sm" disabled={busy} onClick={() => void handleMarkCompleted()}>
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                    Mark Completed
                  </Button>
                )}
              </div>
            </div>

            {/* Optional Compact Reassign Drawer for AD */}
            {isAD && manageOwnerOpen && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-muted/30 p-3.5">
                <div className="flex items-center gap-2.5">
                  <Avatar name={project.owner?.fullName || "Unassigned"} size="sm" />
                  <span className="font-medium text-foreground">
                    {project.owner?.fullName || "Unassigned"}
                    {project.claimedAt ? ` · Claimed ${formatDateTime(project.claimedAt)}` : ""}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={reassignOwnerId}
                    onChange={(e) => setReassignOwnerId(e.target.value)}
                    className="h-8 w-44"
                  >
                    <option value="">Select Member...</option>
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName}
                      </option>
                    ))}
                  </Select>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !reassignOwnerId}
                    onClick={() => void handleReassign(reassignOwnerId)}
                  >
                    Assign
                  </Button>
                  {project.ownerId && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void handleReassign(null)}
                    >
                      <UserMinus className="mr-1 h-3.5 w-3.5" />
                      Release
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Feedback Banner */}
            {isRevision && latestRevision && (
              <div className="rounded-2xl border border-amber-400/60 bg-amber-50/80 p-3.5 text-amber-950 dark:border-amber-600/50 dark:bg-amber-950/35 dark:text-amber-100">
                <p className="flex items-center gap-1.5 font-semibold">
                  <RotateCcw className="h-4 w-4" />
                  Revision Requested: {latestRevision.feedback}
                </p>
              </div>
            )}

            {/* Clean Two-Column Review Workspace: Submissions (Left) + Live Chatbox (Right) */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left: Team Member Submissions */}
              <div className="space-y-5 lg:col-span-7">
                {/* Team Member Submit Form (only shown to Team Member owner/collaborator, never cluttering AD view) */}
                {!isAD && (isOwner || isCollab) && !isDraft && !isCompleted && (
                  <div className="space-y-3 rounded-2xl border border-border bg-muted/25 p-4">
                    <p className="font-semibold text-foreground">
                      {isRevision
                        ? "Resubmit Updated Deliverable"
                        : "Save Draft or Submit Deliverable for Review"}
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {detail.deliverables.length > 0 && (
                        <Select
                          value={targetDeliverableId}
                          onChange={(e) => {
                            setTargetDeliverableId(e.target.value);
                            const match = detail.deliverables.find((d) => d.id === e.target.value);
                            if (match) setDelivTitle(match.title);
                          }}
                        >
                          <option value="">Create New Deliverable</option>
                          {detail.deliverables.map((d) => (
                            <option key={d.id} value={d.id}>
                              New Version of: {d.title}
                            </option>
                          ))}
                        </Select>
                      )}
                      <Input
                        value={delivTitle}
                        onChange={(e) => setDelivTitle(e.target.value)}
                        placeholder="Deliverable title *"
                      />
                      <Input
                        value={delivExternalUrl}
                        onChange={(e) => setDelivExternalUrl(e.target.value)}
                        placeholder="External URL (deployment, Drive, Figma...)"
                      />
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface px-3 py-2 hover:border-[#592CE5]/50">
                        <Upload className="h-3.5 w-3.5" />
                        <span className="truncate">
                          {uploadingFile
                            ? "Uploading..."
                            : delivFileUrl
                            ? "Deliverable File Attached"
                            : "Upload Deliverable File"}
                        </span>
                        <input
                          type="file"
                          className="hidden"
                          disabled={uploadingFile}
                          onChange={(e) => void handleFileSelect(e.target.files, "deliverable")}
                        />
                      </label>
                    </div>
                    <Textarea
                      rows={2}
                      value={delivNotes}
                      onChange={(e) => setDelivNotes(e.target.value)}
                      placeholder="Summary of changes or submission notes..."
                    />
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy || uploadingFile}
                        onClick={() => void handleDeliverableAction(true)}
                      >
                        Save Draft
                      </Button>
                      <Button
                        type="button"
                        disabled={busy || uploadingFile}
                        onClick={() => void handleDeliverableAction(false)}
                      >
                        <Send className="mr-1.5 h-3.5 w-3.5" />
                        {isRevision ? "Resubmit Work" : "Submit for Review"}
                      </Button>
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="font-heading text-sm font-semibold text-foreground">
                      Submitted Deliverables
                    </p>
                    <Badge variant="neutral">{detail.deliverables.length}</Badge>
                  </div>

                  {detail.deliverables.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-10 text-center text-muted-foreground">
                      No submissions received from the team member yet.
                    </div>
                  ) : (
                    <motion.div
                      variants={TILE_STAGGER_CONTAINER}
                      initial="hidden"
                      animate="show"
                      className="grid grid-cols-1 gap-4 sm:grid-cols-2"
                    >
                      {detail.deliverables.map((d) => {
                        const latestVer = d.versions[d.versions.length - 1];
                        const dApproved = d.status === "internally_approved";
                        const dRev = d.status === "revision_required";
                        return (
                          <motion.div key={d.id} variants={TILE_STAGGER_ITEM}>
                            <VerticalTile
                              layoutId={`review-tile-${d.id}`}
                              onClick={() => setOverlayParam({ submission: d.id })}
                              accent={dApproved ? "lime" : dRev ? "amber" : "indigo"}
                              backgroundImage={
                                latestVer?.fileUrl && isImageUrl(latestVer.fileUrl)
                                  ? latestVer.fileUrl
                                  : "/images/tile-review.jpg"
                              }
                              ariaLabel={`Review ${d.title}`}
                              topRight={
                                <Badge variant={dApproved ? "lime" : dRev ? "amber" : "indigo"}>
                                  {d.status.replace(/_/g, " ")}
                                </Badge>
                              }
                              visual={
                                <div
                                  className={cn(
                                    "flex h-16 w-16 items-center justify-center rounded-2xl border bg-surface/85 shadow-md backdrop-blur-md dark:bg-[#15121F]/75",
                                    dApproved
                                      ? "border-[#D5FA73]/60 text-[#15121F] dark:text-[#D5FA73]"
                                      : dRev
                                      ? "border-amber-400/50 text-amber-600 dark:text-amber-300"
                                      : "border-[#592CE5]/35 text-[#592CE5] dark:text-[#EADFFF]"
                                  )}
                                >
                                  {dApproved ? (
                                    <CheckCircle2 className="h-8 w-8" />
                                  ) : dRev ? (
                                    <RotateCcw className="h-8 w-8" />
                                  ) : (
                                    <Send className="h-8 w-8" />
                                  )}
                                </div>
                              }
                              footer={
                                <div className="space-y-1">
                                  <h3 className="font-heading text-sm font-semibold text-foreground line-clamp-2">
                                    {d.title}
                                  </h3>
                                  <p className="text-[11px] text-muted-foreground">
                                    {latestVer ? `v${latestVer.versionNumber}` : "v1"} ·{" "}
                                    {formatRelativeTime(d.updatedAt)}
                                  </p>
                                </div>
                              }
                            />
                          </motion.div>
                        );
                      })}
                    </motion.div>
                  )}
                </div>
              </div>

              {/* Right: Live Art Director <-> Team Member Chatbox */}
              <div className="flex h-[500px] flex-col overflow-hidden rounded-3xl border border-border bg-muted/20 lg:col-span-5">
                <div className="flex items-center justify-between border-b border-border/70 bg-surface/60 px-4 py-3 backdrop-blur-md">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-4 w-4 text-[#592CE5] dark:text-[#EADFFF]" />
                    <span className="font-heading text-sm font-semibold text-foreground">
                      Studio Chat
                    </span>
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    Art Director &amp; Team Member
                  </span>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                  {detail.comments.length === 0 ? (
                    <div className="flex h-full items-center justify-center text-center text-muted-foreground">
                      <p className="max-w-[220px] text-xs">
                        Start chatting here to share quick review notes, edits, or questions.
                      </p>
                    </div>
                  ) : (
                    detail.comments.map((c) => {
                      const mine = c.authorId === currentUser.id;
                      const senderName = profileMap.get(c.authorId)?.fullName ?? "Member";
                      return (
                        <div
                          key={c.id}
                          className={cn(
                            "flex flex-col gap-1",
                            mine ? "items-end" : "items-start"
                          )}
                        >
                          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                            {!mine && <span className="font-semibold text-foreground">{senderName}</span>}
                            <span>{formatRelativeTime(c.createdAt)}</span>
                            {mine && <span className="font-semibold text-foreground">You</span>}
                          </div>
                          <div
                            className={cn(
                              "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs",
                              mine
                                ? "rounded-tr-xs bg-[#3E346F] text-white"
                                : "rounded-tl-xs border border-border bg-surface text-foreground"
                            )}
                          >
                            {c.body}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <form
                  onSubmit={handleAddComment}
                  className="flex items-center gap-2 border-t border-border/70 bg-surface/60 p-3 backdrop-blur-md"
                >
                  <Input
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="Write a message..."
                    className="h-9 rounded-full"
                  />
                  <Button type="submit" size="sm" disabled={busy || !commentBody.trim()} className="rounded-full px-4">
                    <Send className="h-3.5 w-3.5" />
                  </Button>
                </form>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── UPLOAD CONTENT ANIMATED PANEL (from Upload Content Tile) ── */}
      <Dialog
        open={uploadPanelOpen}
        onOpenChange={(open) => setOverlayParam({ upload: open ? "1" : null })}
      >
        <DialogContent className="max-w-lg rounded-3xl">
          <DialogHeader>
            <DialogTitle>Upload Content</DialogTitle>
            <DialogDescription>
              Add creative assets, prompts, videos, code repositories, or marketing links.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveUploadContent} className="space-y-4 text-xs">
            <div>
              <label className="mb-1 block font-medium">Upload Category</label>
              <Select
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value as UploadKind)}
              >
                <option value="image">Image / Creative</option>
                <option value="video">Video / Ad / Reel</option>
                <option value="prompt">Prompt &amp; AI Settings</option>
                <option value="design">Design File</option>
                <option value="document">Document</option>
                <option value="website">Website Preview Link</option>
                <option value="code">GitHub / Repository Link</option>
                <option value="deployment">Deployment Link</option>
                <option value="marketing">Marketing Report / Link</option>
              </Select>
            </div>

            <div>
              <label className="mb-1 block font-medium">Title *</label>
              <Input
                required
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="e.g. Hero Ad v2, Staging Build, Scene 1 Prompt"
              />
            </div>

            {uploadCategory === "prompt" ? (
              <>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-medium">Tool</label>
                    <Select value={promptTool} onChange={(e) => setPromptTool(e.target.value)}>
                      {TOOL_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Model / Settings</label>
                    <Input
                      value={promptModel}
                      onChange={(e) => setPromptModel(e.target.value)}
                      placeholder="e.g. Veo 3 · 16:9"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Prompt Input *</label>
                  <Textarea
                    required
                    rows={3}
                    value={promptText}
                    onChange={(e) => setPromptText(e.target.value)}
                    placeholder="Full prompt text, parameters, seed..."
                  />
                </div>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-border p-3 hover:bg-muted/40">
                  <Upload className="h-4 w-4 text-muted-foreground" />
                  <span>{uploadFileUrl ? "Output Media Attached" : "Attach Optional Output Media"}</span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    className="hidden"
                    disabled={uploadingFile}
                    onChange={(e) => void handleFileSelect(e.target.files, "asset")}
                  />
                </label>
              </>
            ) : ["website", "code", "deployment", "marketing"].includes(uploadCategory) ? (
              <div>
                <label className="mb-1 block font-medium">URL Link *</label>
                <Input
                  required
                  value={uploadExternalUrl}
                  onChange={(e) => setUploadExternalUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
            ) : (
              <div className="space-y-2">
                <label
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void handleFileSelect(e.dataTransfer.files, "asset");
                  }}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-muted/20 p-5 text-center hover:border-[#592CE5]/50"
                >
                  <Upload className="mb-1.5 h-5 w-5 text-muted-foreground" />
                  <p className="font-medium text-foreground">
                    {uploadingFile
                      ? "Uploading..."
                      : uploadFileUrl
                      ? `Ready: ${uploadTitle}`
                      : "Drag & drop or click to select file (max 20 MB)"}
                  </p>
                  <input
                    type="file"
                    className="hidden"
                    disabled={uploadingFile}
                    onChange={(e) => void handleFileSelect(e.target.files, "asset")}
                  />
                </label>
                <Input
                  value={uploadExternalUrl}
                  onChange={(e) => setUploadExternalUrl(e.target.value)}
                  placeholder="Or paste external link (Figma, Drive, Loom...)"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block font-medium">Comments / Description</label>
              <Textarea
                rows={2}
                value={uploadComments}
                onChange={(e) => setUploadComments(e.target.value)}
                placeholder="Context, creative notes, or instructions..."
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOverlayParam({ upload: null })}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy || uploadingFile}>
                {busy ? "Saving..." : "Save & Upload"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── FULL MEDIA / PROMPT PREVIEW OVERLAY ── */}
      <AnimatePresence>
        {(previewAsset || previewPrompt) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            onClick={() => setOverlayParam({ asset: null, prompt: null })}
          >
            {previewAsset && (
              <motion.div
                layoutId={`media-asset-${previewAsset.id}`}
                transition={LIVING_SPRING}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-2xl rounded-3xl border border-border bg-surface p-6 shadow-2xl space-y-4 text-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Badge variant="neutral">{previewAsset.category}</Badge>
                    <h3 className="mt-1 font-heading text-lg font-bold text-foreground">
                      {previewAsset.title}
                    </h3>
                    {previewAsset.toolName && (
                      <p className="text-muted-foreground">{previewAsset.toolName}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOverlayParam({ asset: null })}
                    className="rounded-full p-1.5 text-muted-foreground hover:bg-muted"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {(() => {
                  const u = previewAsset.fileUrl || previewAsset.externalUrl;
                  if (!u) return null;
                  if (isImageUrl(u, previewAsset.mimeType)) {
                    return (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={u}
                        alt={previewAsset.title}
                        className="max-h-[60vh] w-full rounded-2xl border border-border object-contain bg-black/5"
                      />
                    );
                  }
                  if (isVideoUrl(u, previewAsset.mimeType)) {
                    return (
                      <video
                        src={u}
                        controls
                        className="max-h-[60vh] w-full rounded-2xl border border-border bg-black"
                      />
                    );
                  }
                  return (
                    <div className="rounded-2xl border border-border bg-muted/40 p-5 text-center space-y-2">
                      <FileText className="mx-auto h-8 w-8 text-muted-foreground" />
                      <p className="break-all text-muted-foreground">{u}</p>
                    </div>
                  );
                })()}

                {(previewAsset.fileUrl || previewAsset.externalUrl) && (
                  <div className="flex justify-end">
                    <a
                      href={previewAsset.fileUrl || previewAsset.externalUrl || "#"}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#3E346F] px-4 py-2 font-medium text-white hover:opacity-90"
                    >
                      {previewAsset.fileUrl ? (
                        <>
                          <Download className="h-3.5 w-3.5" /> Open / Download File
                        </>
                      ) : (
                        <>
                          <ExternalLink className="h-3.5 w-3.5" /> Visit Link
                        </>
                      )}
                    </a>
                  </div>
                )}
              </motion.div>
            )}

            {previewPrompt && (
              <motion.div
                layoutId={`media-prompt-${previewPrompt.id}`}
                transition={LIVING_SPRING}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-2xl rounded-3xl border border-border bg-surface p-6 shadow-2xl space-y-4 text-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="indigo">{previewPrompt.aiTool}</Badge>
                      <Badge variant="neutral">v{previewPrompt.version}</Badge>
                      {previewPrompt.model && <Badge variant="neutral">{previewPrompt.model}</Badge>}
                    </div>
                    <h3 className="mt-1.5 font-heading text-lg font-bold text-foreground">
                      {previewPrompt.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOverlayParam({ prompt: null })}
                    className="rounded-full p-1.5 text-muted-foreground hover:bg-muted"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-2xl border border-border bg-muted/40 p-4 font-mono text-xs text-foreground">
                  {previewPrompt.promptText}
                </pre>

                {previewPrompt.outputSummary && (
                  <p className="text-muted-foreground">{previewPrompt.outputSummary}</p>
                )}

                {previewPrompt.outputUrl && (
                  <div>
                    {isVideoUrl(previewPrompt.outputUrl) ? (
                      <video
                        src={previewPrompt.outputUrl}
                        controls
                        className="max-h-60 w-full rounded-2xl border border-border bg-black"
                      />
                    ) : isImageUrl(previewPrompt.outputUrl) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={previewPrompt.outputUrl}
                        alt={previewPrompt.title}
                        className="max-h-60 rounded-2xl border border-border object-contain"
                      />
                    ) : (
                      <a
                        href={previewPrompt.outputUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#592CE5] hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> View Output
                      </a>
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── EXPANDED SUBMISSION REVIEW OVERLAY ── */}
      <AnimatePresence>
        {selectedDeliverable && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            onClick={() => setOverlayParam({ submission: null })}
          >
            <motion.div
              layoutId={`review-tile-${selectedDeliverable.id}`}
              transition={LIVING_SPRING}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-border bg-surface p-6 shadow-2xl space-y-5 text-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Badge
                    variant={
                      selectedDeliverable.status === "internally_approved"
                        ? "lime"
                        : selectedDeliverable.status === "revision_required"
                        ? "amber"
                        : "indigo"
                    }
                  >
                    {selectedDeliverable.status.replace(/_/g, " ")}
                  </Badge>
                  <h3 className="mt-1 font-heading text-lg font-bold text-foreground">
                    {selectedDeliverable.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setOverlayParam({ submission: null })}
                  className="rounded-full p-1.5 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {approvalSuccessId === selectedDeliverable.id && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="flex items-center gap-2 rounded-2xl border border-[#D5FA73] bg-[#D5FA73]/25 px-4 py-2.5 font-semibold text-[#15121F] dark:text-[#D5FA73]"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Deliverable approved!
                </motion.div>
              )}

              {/* Version History */}
              <div className="space-y-2">
                <p className="font-semibold text-foreground">
                  Version History ({selectedDeliverable.versions.length})
                </p>
                {selectedDeliverable.versions.map((v) => (
                  <div
                    key={v.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/70 bg-muted/30 px-3.5 py-2.5"
                  >
                    <div className="space-y-0.5">
                      <span className="font-semibold text-foreground">v{v.versionNumber}</span>
                      <span className="ml-2 text-muted-foreground">
                        by {v.submittedBy ? profileMap.get(v.submittedBy)?.fullName ?? "Member" : "Member"} ·{" "}
                        {formatDateTime(v.createdAt)}
                      </span>
                      {v.notes && <p className="text-muted-foreground">{v.notes}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      {v.fileUrl && (
                        <a
                          href={v.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 font-medium hover:bg-muted"
                        >
                          <Download className="h-3 w-3" /> File
                        </a>
                      )}
                      {v.externalUrl && (
                        <a
                          href={v.externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 font-medium hover:bg-muted"
                        >
                          <ExternalLink className="h-3 w-3" /> Link
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Reviews on this deliverable */}
              {detail.reviews.filter((r) => r.deliverableId === selectedDeliverable.id).length > 0 && (
                <div className="space-y-2">
                  <p className="font-semibold text-foreground">Feedback Log</p>
                  {detail.reviews
                    .filter((r) => r.deliverableId === selectedDeliverable.id)
                    .map((r) => (
                      <div key={r.id} className="rounded-2xl border border-border bg-muted/20 p-3">
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span className="font-semibold text-foreground">
                            {profileMap.get(r.reviewerId)?.fullName ?? "Art Director"} ·{" "}
                            {r.decision.replace(/_/g, " ")}
                          </span>
                          <span>{formatRelativeTime(r.createdAt)}</span>
                        </div>
                        {r.feedback && <p className="mt-1 text-foreground">{r.feedback}</p>}
                      </div>
                    ))}
                </div>
              )}

              {/* Art Director Controls */}
              {isAD && selectedDeliverable.status !== "draft" && (
                <div className="space-y-3 border-t border-border pt-4">
                  <Textarea
                    rows={2}
                    value={reviewFeedback[selectedDeliverable.id] ?? ""}
                    onChange={(e) =>
                      setReviewFeedback((prev) => ({
                        ...prev,
                        [selectedDeliverable.id]: e.target.value,
                      }))
                    }
                    placeholder="Enter approval note or revision instructions..."
                  />
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void handleReview(selectedDeliverable.id, "revision_required")
                      }
                    >
                      <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                      Request Changes
                    </Button>
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleReview(selectedDeliverable.id, "approved")}
                    >
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                      Approve Work
                    </Button>
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── BRAND ASSET / REFERENCE PREVIEW MODAL ── */}
      <Dialog open={Boolean(brandPreviewFile)} onOpenChange={(o) => !o && setBrandPreviewFile(null)}>
        <DialogContent className="max-w-xl rounded-3xl">
          <DialogHeader>
            <DialogTitle>{brandPreviewFile?.name}</DialogTitle>
            <DialogDescription>Client brand or reference file</DialogDescription>
          </DialogHeader>
          {brandPreviewFile && (
            <div className="space-y-4 text-xs">
              {isImageUrl(brandPreviewFile.url, brandPreviewFile.type) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={brandPreviewFile.url}
                  alt={brandPreviewFile.name}
                  className="max-h-[55vh] w-full rounded-2xl border border-border object-contain"
                />
              ) : isVideoUrl(brandPreviewFile.url, brandPreviewFile.type) ? (
                <video
                  src={brandPreviewFile.url}
                  controls
                  className="max-h-[55vh] w-full rounded-2xl border border-border bg-black"
                />
              ) : (
                <div className="rounded-2xl border border-border bg-muted/40 p-6 text-center">
                  <FileText className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                  <p className="text-muted-foreground">{brandPreviewFile.name}</p>
                </div>
              )}
              <div className="flex justify-end">
                <a
                  href={brandPreviewFile.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#3E346F] px-4 py-2 font-medium text-white"
                >
                  <Download className="h-3.5 w-3.5" /> Open / Download
                </a>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <DeleteProjectDialog
        project={deleteDialogOpen ? project : null}
        onClose={() => setDeleteDialogOpen(false)}
        onDeleted={() => {
          router.replace(homeProjectsHref);
          router.refresh();
        }}
      />
    </AppShell>
  );
}
