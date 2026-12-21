"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Copy,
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
  Plus,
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
import { cn, formatDateTime, formatRelativeTime, getDeadlineMeta, toDateInputValue } from "@/lib/utils";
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

interface PromptVersionGroup {
  key: string;
  title: string;
  versions: PromptRecord[];
  latest: PromptRecord;
}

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

  const fromTabParam = searchParams.get("from");
  const homeProjectsHref = isAD
    ? `/art-director?view=projects&client=${encodeURIComponent(project.clientId)}`
    : fromTabParam === "my"
    ? "/team?tab=my"
    : "/team";

  const tileParam = searchParams.get("tile");
  const activeTile: WorkspaceTileKey | null =
    tileParam === "brand" || tileParam === "production" || tileParam === "review"
      ? tileParam
      : null;

  const pushedTileRef = useRef(false);

  const setTileParam = useCallback(
    (nextTile: WorkspaceTileKey | null) => {
      if (nextTile === activeTile) return;
      if (nextTile !== null) {
        pushedTileRef.current = true;
        const suffix = !isAD && fromTabParam === "my" ? "&from=my" : "";
        router.push(`/projects/${project.id}?tile=${nextTile}${suffix}`, { scroll: false });
        return;
      }
      if (pushedTileRef.current) {
        pushedTileRef.current = false;
        router.back();
        return;
      }
      const fallbackUrl =
        !isAD && fromTabParam === "my"
          ? `/projects/${project.id}?from=my`
          : `/projects/${project.id}`;
      router.replace(fallbackUrl, { scroll: false });
    },
    [activeTile, fromTabParam, isAD, project.id, router]
  );

  const uploadModeParam = searchParams.get("upload");
  const uploadPanelOpen = uploadModeParam === "1" || uploadModeParam === "prompt";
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
      router.replace(qs ? `/projects/${project.id}?${qs}` : `/projects/${project.id}`, {
        scroll: false,
      });
    },
    [project.id, router, searchParams]
  );

  const handleBackToProjectsList = useCallback(() => {
    try {
      const markedId = window.sessionStorage.getItem("datai2i:projectReturnProjectId");
      if (markedId === project.id) {
        window.sessionStorage.removeItem("datai2i:projectReturnProjectId");
        router.back();
        return;
      }
    } catch {
      // Ignore storage restriction
    }
    router.push(homeProjectsHref);
  }, [homeProjectsHref, project.id, router]);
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
  const [uploadingBrandLogo, setUploadingBrandLogo] = useState(false);
  const [brandPreviewFile, setBrandPreviewFile] = useState<ClientFileRef | null>(null);
  const [brandForm, setBrandForm] = useState({
    businessName: client?.businessName ?? "",
    contactPerson: client?.contactPerson ?? "",
    phone: client?.phone ?? "",
    email: client?.email ?? "",
    address: client?.address ?? "",
    website: client?.website ?? "",
    logoUrl: client?.logoUrl ?? (null as string | null),
    requirements: client?.requirements ?? project.requirements ?? "",
    additionalInstructions:
      client?.additionalInstructions ?? project.additionalInstructions ?? "",
    deadline: toDateInputValue(project.deadline ?? client?.deadline),
  });
  const [brandPreferredDepts, setBrandPreferredDepts] = useState<DepartmentKey[]>(
    () => project.departments.map((d) => d.departmentKey)
  );

  async function handleBrandLogoSelect(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setUploadingBrandLogo(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("bucket", "brand-assets");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        toast({
          title: "Upload failed",
          description: data.error ?? "Unable to upload profile picture",
          variant: "error",
        });
        return;
      }
      setBrandForm((prev) => ({ ...prev, logoUrl: data.url ?? null }));
      toast({ title: "Client profile picture ready", variant: "success" });
    } finally {
      setUploadingBrandLogo(false);
    }
  }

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
            logoUrl: brandForm.logoUrl || null,
          }),
        }),
        fetch(`/api/projects/${project.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            requirements: brandForm.requirements,
            additionalInstructions: brandForm.additionalInstructions,
            deadline: brandForm.deadline || null,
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
  const [uploadFileName, setUploadFileName] = useState("");
  const [uploadStoragePath, setUploadStoragePath] = useState<string | null>(null);
  const [uploadMime, setUploadMime] = useState<string | null>(null);
  const [uploadSize, setUploadSize] = useState<number | null>(null);
  const [uploadExternalUrl, setUploadExternalUrl] = useState("");
  const [promptTool, setPromptTool] = useState("ChatGPT");
  const [promptModel, setPromptModel] = useState("");
  const [promptText, setPromptText] = useState("");
  const [uploadingFile, setUploadingFile] = useState(false);

  // Prompt version creation inside expanded prompt tile
  const [creatingPromptVersion, setCreatingPromptVersion] = useState(false);
  const [newVerTool, setNewVerTool] = useState("ChatGPT");
  const [newVerModel, setNewVerModel] = useState("");
  const [newVerPrompt, setNewVerPrompt] = useState("");
  const [newVerFileUrl, setNewVerFileUrl] = useState("");
  const [newVerFileName, setNewVerFileName] = useState("");
  const [uploadingVerFile, setUploadingVerFile] = useState(false);

  const promptGroups = useMemo<PromptVersionGroup[]>(() => {
    const map = new Map<string, PromptRecord[]>();
    for (const p of detail.prompts) {
      const key = p.title.trim().toLowerCase();
      const list = map.get(key) ?? [];
      list.push(p);
      map.set(key, list);
    }
    const groups: PromptVersionGroup[] = [];
    for (const [key, list] of map.entries()) {
      const sorted = [...list].sort(
        (a, b) => a.version - b.version || a.createdAt.localeCompare(b.createdAt)
      );
      const latest = sorted[sorted.length - 1];
      groups.push({
        key,
        title: latest.title,
        versions: sorted,
        latest,
      });
    }
    return groups.sort((a, b) => b.latest.createdAt.localeCompare(a.latest.createdAt));
  }, [detail.prompts]);

  const previewAsset: AssetItem | null =
    detail.assets.find((a) => a.id === previewAssetId) ?? null;
  const previewPromptGroup: PromptVersionGroup | null =
    promptGroups.find((g) => g.versions.some((v) => v.id === previewPromptId)) ?? null;
  const selectedPromptVersion: PromptRecord | null = previewPromptGroup
    ? previewPromptGroup.versions.find((v) => v.id === previewPromptId) ??
      previewPromptGroup.latest
    : null;

  const matchingUploadPromptGroup = useMemo(() => {
    const q = uploadTitle.trim().toLowerCase();
    if (!q) return null;
    return promptGroups.find((g) => g.key === q) ?? null;
  }, [promptGroups, uploadTitle]);

  async function handleFileSelect(
    files: FileList | null,
    target: "asset" | "deliverable" | "prompt_version"
  ) {
    const file = files?.[0];
    if (!file) return;
    if (target === "prompt_version") {
      setUploadingVerFile(true);
    } else {
      setUploadingFile(true);
    }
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
      } else if (target === "prompt_version") {
        setNewVerFileUrl(data.url);
        setNewVerFileName(file.name);
      } else {
        setUploadFileUrl(data.url);
        setUploadFileName(file.name);
        setUploadStoragePath(data.storagePath ?? null);
        setUploadMime(data.mimeType ?? file.type);
        setUploadSize(data.size ?? file.size);
        if (!uploadTitle) setUploadTitle(file.name);
      }
      toast({ title: "File ready", description: `${file.name} uploaded.`, variant: "success" });
    } finally {
      if (target === "prompt_version") {
        setUploadingVerFile(false);
      } else {
        setUploadingFile(false);
      }
    }
  }

  function openNewVersionForm(base: PromptRecord) {
    setNewVerTool(base.aiTool);
    setNewVerModel(base.model);
    setNewVerPrompt(base.promptText);
    setNewVerFileUrl("");
    setNewVerFileName("");
    setCreatingPromptVersion(true);
  }

  async function handleSavePromptVersion(e: React.FormEvent) {
    e.preventDefault();
    if (!previewPromptGroup) return;
    if (!newVerPrompt.trim()) {
      toast({ title: "Prompt text required", variant: "warning" });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/prompts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: previewPromptGroup.title,
          promptText: newVerPrompt,
          aiTool: newVerTool,
          model: newVerModel,
          settings: newVerFileName ? { fileName: newVerFileName } : {},
          outputSummary: "",
          outputUrl: newVerFileUrl || null,
        }),
      });
      const data = (await res.json()) as { prompt?: PromptRecord; error?: string };
      if (!res.ok) {
        toast({ title: "Save failed", description: data.error, variant: "error" });
        return;
      }
      setCreatingPromptVersion(false);
      setNewVerFileUrl("");
      setNewVerFileName("");
      await refreshDetail();
      if (data.prompt?.id) {
        setOverlayParam({ prompt: data.prompt.id });
      }
      toast({
        title: `Version ${data.prompt?.version ?? previewPromptGroup.latest.version + 1} saved`,
        variant: "success",
      });
    } finally {
      setBusy(false);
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
            settings: uploadFileName ? { fileName: uploadFileName } : {},
            outputSummary: "",
            outputUrl: uploadFileUrl || null,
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
      setUploadFileName("");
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
  const deadlineMeta = getDeadlineMeta(
    project.deadline ?? client?.deadline,
    isCompleted || project.status === "internally_approved"
  );
  const hasClaimRecord = Boolean(project.ownerId || project.ownerNameFallback);
  const completedFallbackWorker =
    !hasClaimRecord && (isCompleted || project.status === "internally_approved")
      ? project.collaborators[0] ?? project.responsibleArtDirector ?? null
      : null;
  const effectiveWorker = project.owner ?? completedFallbackWorker;
  const effectiveWorkerId = project.ownerId ?? completedFallbackWorker?.id ?? null;
  const effectiveWorkerName = effectiveWorker?.fullName || project.ownerNameFallback || "";
  const isWorkedByMe = Boolean(effectiveWorkerId && effectiveWorkerId === currentUser.id);
  const claimedDisplayLabel = hasClaimRecord
    ? isWorkedByMe
      ? "Claimed by you"
      : effectiveWorkerName
      ? `Claimed by ${effectiveWorkerName}`
      : "Claimed"
    : completedFallbackWorker
    ? isWorkedByMe
      ? "Claimed by you"
      : `Claimed by ${completedFallbackWorker.fullName}`
    : !isDraft && project.status !== "available"
    ? isCompleted
      ? "Completed"
      : "Claimed"
    : "Unassigned";
  const tunnelOwnerName = isWorkedByMe
    ? "You"
    : effectiveWorkerName || (!isDraft && project.status !== "available" ? "Claimed" : null);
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
      onBack={activeTile ? () => setTileParam(null) : handleBackToProjectsList}
      backLabel={activeTile ? "Project Tiles" : "Projects"}
    >
      {/* Immediately Visible Project Header + Live Progress Tunnel */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="relative mb-7 overflow-hidden rounded-[28px] border border-border/80 bg-surface/90 p-5 shadow-[0_14px_38px_-14px_rgba(62,52,111,0.14)] ring-1 ring-inset ring-white/50 backdrop-blur-2xl sm:p-6 dark:bg-[#171324]/90 dark:ring-white/8 dark:shadow-black/45"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-10 top-0 z-10 h-px bg-gradient-to-r from-transparent via-white/80 to-transparent dark:via-white/25"
        />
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
                project.status === "available" &&
                !project.ownerId &&
                !project.ownerNameFallback && (
                  <Button size="sm" disabled={busy} onClick={() => void handleClaimProject()}>
                    <UserCheck className="mr-1.5 h-4 w-4" />
                    Take Responsibility
                  </Button>
                )}
              {(effectiveWorkerId || effectiveWorkerName || (!isDraft && project.status !== "available")) && (
                <div
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold shadow-2xs backdrop-blur-md",
                    isWorkedByMe
                      ? "border-[#95C91A]/55 bg-[#D5FA73]/25 text-foreground dark:border-[#D5FA73]/45 dark:bg-[#D5FA73]/15 dark:text-[#D5FA73]"
                      : "border-[#592CE5]/30 bg-surface/80 text-foreground dark:border-[#EADFFF]/20 dark:bg-[#15121F]/80"
                  )}
                >
                  <Avatar
                    name={effectiveWorkerName || claimedDisplayLabel}
                    src={effectiveWorker?.avatarUrl}
                    size="sm"
                    className="h-5 w-5 text-[9px]"
                  />
                  <span>{claimedDisplayLabel}</span>
                </div>
              )}
              {deadlineMeta && (
                <div
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold shadow-2xs backdrop-blur-md",
                    deadlineMeta.tone === "danger"
                      ? "border-rose-500/60 bg-rose-500/18 text-rose-700 dark:border-rose-400/55 dark:bg-rose-950/80 dark:text-rose-200"
                      : deadlineMeta.tone === "amber"
                      ? "border-amber-500/60 bg-amber-500/18 text-amber-800 dark:border-amber-400/55 dark:bg-amber-950/80 dark:text-amber-200"
                      : deadlineMeta.tone === "lime"
                      ? "border-[#95C91A]/50 bg-[#D5FA73]/25 text-[#15121F] dark:border-[#D5FA73]/40 dark:bg-[#15121F]/80 dark:text-[#D5FA73]"
                      : "border-[#592CE5]/45 bg-[#EADFFF]/85 text-[#3E346F] dark:border-[#EADFFF]/30 dark:bg-[#3E346F]/70 dark:text-[#EADFFF]"
                  )}
                >
                  {deadlineMeta.isUrgent && (
                    <span
                      className={cn(
                        "h-1.5 w-1.5 shrink-0 rounded-full animate-pulse",
                        deadlineMeta.tone === "danger" ? "bg-rose-500" : "bg-amber-500"
                      )}
                    />
                  )}
                  <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                  <span>{deadlineMeta.label}</span>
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
            ownerName={tunnelOwnerName}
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
                    {detail.assets.length + promptGroups.length} Items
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
                      {claimedDisplayLabel}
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
            className="rounded-[28px] border border-border/85 bg-surface/92 p-6 shadow-xl ring-1 ring-inset ring-white/45 backdrop-blur-xl sm:p-8 space-y-6 text-xs dark:bg-[#171324]/92 dark:ring-white/8"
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
                      setBrandForm({
                        businessName: client?.businessName ?? "",
                        contactPerson: client?.contactPerson ?? "",
                        phone: client?.phone ?? "",
                        email: client?.email ?? "",
                        address: client?.address ?? "",
                        website: client?.website ?? "",
                        logoUrl: client?.logoUrl ?? null,
                        requirements: project.requirements ?? client?.requirements ?? "",
                        additionalInstructions:
                          project.additionalInstructions ?? client?.additionalInstructions ?? "",
                        deadline: toDateInputValue(project.deadline ?? client?.deadline),
                      });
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
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-surface/75 p-3">
                      <div className="flex items-center gap-3">
                        {brandForm.logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={brandForm.logoUrl}
                            alt={brandForm.businessName || "Client Profile"}
                            className="h-12 w-12 rounded-2xl border border-border object-cover"
                          />
                        ) : (
                          <Avatar name={brandForm.businessName || project.title} size="md" />
                        )}
                        <div>
                          <p className="font-medium text-foreground">Client Profile Picture</p>
                          <p className="text-[11px] text-muted-foreground">
                            Displayed on client &amp; project tiles
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:border-[#592CE5]/40 hover:bg-muted">
                          <Upload className="h-3.5 w-3.5" />
                          <span>
                            {uploadingBrandLogo
                              ? "Uploading..."
                              : brandForm.logoUrl
                              ? "Change Photo"
                              : "Upload Photo"}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={uploadingBrandLogo}
                            onChange={(e) => {
                              void handleBrandLogoSelect(e.target.files);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        {brandForm.logoUrl && (
                          <button
                            type="button"
                            onClick={() => setBrandForm((prev) => ({ ...prev, logoUrl: null }))}
                            className="text-xs font-medium text-rose-500 hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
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
                      <label className="mb-1 block font-medium">Deadline</label>
                      <Input
                        type="date"
                        value={brandForm.deadline}
                        onChange={(e) => setBrandForm({ ...brandForm, deadline: e.target.value })}
                      />
                    </div>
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
                      {deadlineMeta && (
                        <Badge
                          variant={
                            deadlineMeta.tone === "danger"
                              ? "danger"
                              : deadlineMeta.tone === "amber"
                              ? "amber"
                              : deadlineMeta.tone === "lime"
                              ? "lime"
                              : "indigo"
                          }
                        >
                          <CalendarClock className="h-3 w-3" />
                          {deadlineMeta.label}
                        </Badge>
                      )}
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
            className="space-y-6 rounded-[28px] border border-border/85 bg-surface/92 p-6 shadow-xl ring-1 ring-inset ring-white/45 backdrop-blur-xl sm:p-8 dark:bg-[#171324]/92 dark:ring-white/8"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <h2 className="font-heading text-xl font-bold text-foreground">
                  Production Workspace
                </h2>
                <p className="text-xs text-muted-foreground">
                  {canEditProduction
                    ? "Create separate prompts (starting as Version 1) and open any tile to inspect or add new versions."
                    : "Read-only gallery view. Only the project owner can upload or modify production content."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canEditProduction && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setUploadCategory("prompt");
                      setOverlayParam({ upload: "prompt" });
                    }}
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                    New Prompt (Version 1)
                  </Button>
                )}
                <Badge variant="indigo">
                  {detail.assets.length + promptGroups.length} Saved Items
                </Badge>
              </div>
            </div>

            {/* Vertical Tile Gallery (Prompt Version Tiles + Media Tiles) */}
            <motion.div
              variants={TILE_STAGGER_CONTAINER}
              initial="hidden"
              animate="show"
              className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            >
              {/* Saved Prompt Vertical Tiles (One tile per separate prompt, titled Version 1 on initial save) */}
              {promptGroups.map((group) => {
                const pr = group.latest;
                const fileUrl = pr.outputUrl;
                const fileName =
                  typeof pr.settings?.fileName === "string" ? pr.settings.fileName : null;
                const hasImageBg = Boolean(fileUrl && isImageUrl(fileUrl));
                return (
                  <motion.div key={`prompt-group-${group.key}`} variants={TILE_STAGGER_ITEM}>
                    <VerticalTile
                      layoutId={`media-prompt-${group.key}`}
                      onClick={() => {
                        setCreatingPromptVersion(false);
                        setOverlayParam({ prompt: pr.id });
                      }}
                      accent="indigo"
                      backgroundImage={hasImageBg ? fileUrl : "/images/tile-production.jpg"}
                      ariaLabel={`Open prompt ${group.title} Version ${pr.version}`}
                      topLeft={
                        <span className="inline-flex max-w-[125px] items-center gap-1.5 rounded-full border border-[#592CE5]/30 bg-surface/85 px-2.5 py-1 text-[11px] font-semibold text-[#592CE5] shadow-2xs backdrop-blur-md dark:border-[#EADFFF]/20 dark:bg-[#15121F]/80 dark:text-[#EADFFF]">
                          <Sparkles className="h-3 w-3 shrink-0" />
                          <span className="truncate">{pr.aiTool}</span>
                        </span>
                      }
                      topRight={
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#3E346F]/25 bg-[#3E346F] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs dark:border-[#D5FA73]/30 dark:bg-[#592CE5]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#D5FA73]" />
                          Version {pr.version}
                        </span>
                      }
                      visual={
                        <div className="flex w-full flex-col gap-2.5 rounded-2xl border border-border/80 bg-surface/85 p-3.5 text-left shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-[#15121F]/80">
                          {/* Model row */}
                          <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2 text-[11px]">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Model
                            </span>
                            <span className="truncate font-medium text-foreground">
                              {pr.model || "Default"}
                            </span>
                          </div>

                          {/* Prompt snippet */}
                          <p className="line-clamp-3 font-mono text-[11px] leading-relaxed text-foreground/90">
                            {pr.promptText}
                          </p>

                          {/* Attached File preview pill */}
                          <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/45 px-2.5 py-1.5">
                            {fileUrl ? (
                              <>
                                {isImageUrl(fileUrl) ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={fileUrl}
                                    alt={group.title}
                                    className="h-6 w-6 shrink-0 rounded-md object-cover"
                                  />
                                ) : isVideoUrl(fileUrl) ? (
                                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#15121F] text-[#D5FA73]">
                                    <Film className="h-3.5 w-3.5" />
                                  </div>
                                ) : (
                                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface text-foreground">
                                    <FileText className="h-3.5 w-3.5" />
                                  </div>
                                )}
                                <span className="truncate text-[11px] font-medium text-foreground">
                                  {fileName || "Attached file"}
                                </span>
                              </>
                            ) : (
                              <span className="text-[10px] text-muted-foreground">
                                No file attached
                              </span>
                            )}
                          </div>
                        </div>
                      }
                      footer={
                        <div className="space-y-1">
                          <h3 className="font-heading text-base font-bold text-foreground line-clamp-1">
                            {group.title}
                          </h3>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[#592CE5] dark:text-[#D5FA73]">
                              Version {pr.version}
                              {group.versions.length > 1
                                ? ` · ${group.versions.length} versions`
                                : ""}
                            </span>
                            <span className="truncate text-[10px] text-muted-foreground">
                              {pr.createdBy
                                ? profileMap.get(pr.createdBy)?.fullName ?? "Member"
                                : "Member"}{" "}
                              · {formatRelativeTime(pr.createdAt)}
                            </span>
                          </div>
                        </div>
                      }
                    />
                  </motion.div>
                );
              })}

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

            {detail.assets.length === 0 && promptGroups.length === 0 && (
              <div className="rounded-3xl border border-dashed border-border bg-muted/20 p-10 text-center text-xs text-muted-foreground">
                {canEditProduction
                  ? "No prompts saved yet. Click New Prompt (Version 1) above to create one."
                  : "No production assets or prompts have been uploaded yet."}
              </div>
            )}
          </motion.div>
        ) : (
          /* ── EXPANDED 4: SIMPLE REVIEW SUBMISSIONS & TEAM CHAT ── */
          <motion.div
            key="ws-review"
            layoutId="ws-tile-review"
            transition={LIVING_SPRING}
            className="space-y-6 rounded-[28px] border border-border/85 bg-surface/92 p-6 shadow-xl ring-1 ring-inset ring-white/45 backdrop-blur-xl sm:p-8 text-xs dark:bg-[#171324]/92 dark:ring-white/8"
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
                    Owner: {tunnelOwnerName || "Unassigned"}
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
                  <Avatar name={effectiveWorkerName || "Unassigned"} size="sm" />
                  <span className="font-medium text-foreground">
                    {tunnelOwnerName || "Unassigned"}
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

      {/* ── CREATE PROMPT / UPLOAD MEDIA ANIMATED PANEL ── */}
      <Dialog
        open={uploadPanelOpen}
        onOpenChange={(open) =>
          setOverlayParam({ upload: open ? (uploadCategory === "prompt" ? "prompt" : "1") : null })
        }
      >
        <DialogContent className="max-w-lg rounded-3xl">
          <DialogHeader>
            <DialogTitle>
              {uploadModeParam === "prompt" || uploadCategory === "prompt"
                ? `New Prompt (Version ${matchingUploadPromptGroup ? matchingUploadPromptGroup.latest.version + 1 : 1})`
                : "Upload File / Link"}
            </DialogTitle>
            <DialogDescription>
              {uploadModeParam === "prompt" || uploadCategory === "prompt"
                ? "Save a prompt record with Title, Tool, Model, Prompt, and File."
                : "Add creative assets, videos, documents, code repositories, or marketing links."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveUploadContent} className="space-y-4 text-xs">
            {uploadModeParam !== "prompt" && (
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
            )}

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="font-medium">Title *</label>
                {uploadCategory === "prompt" && (
                  <Badge variant="indigo">
                    Version {matchingUploadPromptGroup ? matchingUploadPromptGroup.latest.version + 1 : 1}
                  </Badge>
                )}
              </div>
              <Input
                required
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder={
                  uploadCategory === "prompt"
                    ? "e.g. Hero Video Prompt, Ad Copy Hook"
                    : "e.g. Hero Ad v2, Staging Build, Scene 1 Prompt"
                }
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
                    <label className="mb-1 block font-medium">Model</label>
                    <Input
                      value={promptModel}
                      onChange={(e) => setPromptModel(e.target.value)}
                      placeholder="e.g. Veo 3 · 16:9, GPT-4o"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Prompt *</label>
                  <Textarea
                    required
                    rows={4}
                    value={promptText}
                    onChange={(e) => setPromptText(e.target.value)}
                    placeholder="Enter full prompt text..."
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">File</label>
                  <label
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleFileSelect(e.dataTransfer.files, "asset");
                    }}
                    className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-muted/20 p-4 text-center hover:border-[#592CE5]/50"
                  >
                    <Upload className="mb-1 h-4 w-4 text-muted-foreground" />
                    <span className="font-medium text-foreground">
                      {uploadingFile
                        ? "Uploading..."
                        : uploadFileUrl
                        ? `Attached: ${uploadFileName || "File ready"}`
                        : "Drag & drop or click to attach file"}
                    </span>
                    <input
                      type="file"
                      className="hidden"
                      disabled={uploadingFile}
                      onChange={(e) => void handleFileSelect(e.target.files, "asset")}
                    />
                  </label>
                  {uploadFileUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setUploadFileUrl("");
                        setUploadFileName("");
                        setUploadStoragePath(null);
                      }}
                      className="mt-1.5 text-[11px] font-medium text-rose-500 hover:underline cursor-pointer"
                    >
                      Remove file
                    </button>
                  )}
                </div>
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
                      ? `Ready: ${uploadFileName || uploadTitle}`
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

            {uploadCategory !== "prompt" && (
              <div>
                <label className="mb-1 block font-medium">Comments / Description</label>
                <Textarea
                  rows={2}
                  value={uploadComments}
                  onChange={(e) => setUploadComments(e.target.value)}
                  placeholder="Context, creative notes, or instructions..."
                />
              </div>
            )}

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
        {(previewAsset || (previewPromptGroup && selectedPromptVersion)) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            onClick={() => {
              setCreatingPromptVersion(false);
              setOverlayParam({ asset: null, prompt: null });
            }}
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

            {previewPromptGroup && selectedPromptVersion && (
              <motion.div
                layoutId={`media-prompt-${previewPromptGroup.key}`}
                transition={LIVING_SPRING}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-border bg-surface p-6 shadow-2xl space-y-5 text-xs"
              >
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="indigo">Version {selectedPromptVersion.version}</Badge>
                      <Badge variant="neutral">
                        {previewPromptGroup.versions.length}{" "}
                        {previewPromptGroup.versions.length === 1 ? "Version" : "Versions"}
                      </Badge>
                    </div>
                    <h3 className="font-heading text-lg font-bold text-foreground">
                      {previewPromptGroup.title}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {canEditProduction && (
                      <Button
                        type="button"
                        size="sm"
                        variant={creatingPromptVersion ? "outline" : "default"}
                        onClick={() => {
                          if (creatingPromptVersion) {
                            setCreatingPromptVersion(false);
                          } else {
                            openNewVersionForm(selectedPromptVersion);
                          }
                        }}
                      >
                        {creatingPromptVersion ? (
                          "Back to Versions"
                        ) : (
                          <>
                            <Plus className="mr-1.5 h-3.5 w-3.5" />
                            New Version (Version {previewPromptGroup.latest.version + 1})
                          </>
                        )}
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingPromptVersion(false);
                        setOverlayParam({ prompt: null });
                      }}
                      className="rounded-full p-1.5 text-muted-foreground hover:bg-muted cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Version Switcher Pills */}
                <div className="flex flex-wrap items-center gap-1.5 border-b border-border/70 pb-3">
                  {previewPromptGroup.versions.map((ver) => {
                    const isVerActive = !creatingPromptVersion && ver.id === selectedPromptVersion.id;
                    return (
                      <button
                        key={ver.id}
                        type="button"
                        onClick={() => {
                          setCreatingPromptVersion(false);
                          setOverlayParam({ prompt: ver.id });
                        }}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                          isVerActive
                            ? "border-[#3E346F] bg-[#3E346F] text-white"
                            : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                        )}
                      >
                        Version {ver.version}
                      </button>
                    );
                  })}
                </div>

                {creatingPromptVersion ? (
                  /* Create Next Version Form (Strictly 5 fields: Title, Tool, Model, Prompt, File) */
                  <form onSubmit={handleSavePromptVersion} className="space-y-4">
                    <div className="rounded-2xl border border-[#592CE5]/30 bg-[#592CE5]/5 p-3 dark:bg-[#3E346F]/20">
                      <p className="font-semibold text-foreground">
                        Creating Version {previewPromptGroup.latest.version + 1}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Previous versions stay preserved. Update tool, model, prompt, or file below.
                      </p>
                    </div>

                    <div>
                      <label className="mb-1 block font-medium">Title</label>
                      <Input value={previewPromptGroup.title} disabled />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-medium">Tool</label>
                        <Select value={newVerTool} onChange={(e) => setNewVerTool(e.target.value)}>
                          {TOOL_OPTIONS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div>
                        <label className="mb-1 block font-medium">Model</label>
                        <Input
                          value={newVerModel}
                          onChange={(e) => setNewVerModel(e.target.value)}
                          placeholder="e.g. Veo 3 · 16:9, GPT-4o"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block font-medium">Prompt *</label>
                      <Textarea
                        required
                        rows={4}
                        value={newVerPrompt}
                        onChange={(e) => setNewVerPrompt(e.target.value)}
                        placeholder="Enter updated prompt..."
                      />
                    </div>

                    <div>
                      <label className="mb-1 block font-medium">File</label>
                      <label
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          void handleFileSelect(e.dataTransfer.files, "prompt_version");
                        }}
                        className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-muted/20 p-4 text-center hover:border-[#592CE5]/50"
                      >
                        <Upload className="mb-1 h-4 w-4 text-muted-foreground" />
                        <span className="font-medium text-foreground">
                          {uploadingVerFile
                            ? "Uploading..."
                            : newVerFileUrl
                            ? `Attached: ${newVerFileName || "File ready"}`
                            : "Drag & drop or click to attach file"}
                        </span>
                        <input
                          type="file"
                          className="hidden"
                          disabled={uploadingVerFile}
                          onChange={(e) => void handleFileSelect(e.target.files, "prompt_version")}
                        />
                      </label>
                      {newVerFileUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setNewVerFileUrl("");
                            setNewVerFileName("");
                          }}
                          className="mt-1.5 text-[11px] font-medium text-rose-500 hover:underline cursor-pointer"
                        >
                          Remove file
                        </button>
                      )}
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setCreatingPromptVersion(false)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" disabled={busy || uploadingVerFile}>
                        {busy
                          ? "Saving..."
                          : `Save Version ${previewPromptGroup.latest.version + 1}`}
                      </Button>
                    </div>
                  </form>
                ) : (
                  /* Structured 5-Option Readout for Selected Version */
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="rounded-2xl border border-border bg-muted/30 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Title
                        </p>
                        <p className="mt-1 font-semibold text-foreground">
                          {selectedPromptVersion.title}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-border bg-muted/30 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Tool
                        </p>
                        <p className="mt-1 font-semibold text-[#592CE5] dark:text-[#EADFFF]">
                          {selectedPromptVersion.aiTool}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-border bg-muted/30 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Model
                        </p>
                        <p className="mt-1 font-semibold text-foreground">
                          {selectedPromptVersion.model || "Not specified"}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Prompt
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(selectedPromptVersion.promptText);
                            toast({ title: "Prompt copied", variant: "success" });
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                        >
                          <Copy className="h-3 w-3" />
                          Copy
                        </button>
                      </div>
                      <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-2xl border border-border bg-muted/40 p-4 font-mono text-xs text-foreground">
                        {selectedPromptVersion.promptText}
                      </pre>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        File
                      </p>
                      {selectedPromptVersion.outputUrl ? (
                        <div className="space-y-3 rounded-2xl border border-border bg-muted/25 p-3.5">
                          {isVideoUrl(selectedPromptVersion.outputUrl) ? (
                            <video
                              src={selectedPromptVersion.outputUrl}
                              controls
                              className="max-h-64 w-full rounded-xl border border-border bg-black"
                            />
                          ) : isImageUrl(selectedPromptVersion.outputUrl) ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={selectedPromptVersion.outputUrl}
                              alt={selectedPromptVersion.title}
                              className="max-h-64 w-full rounded-xl border border-border object-contain bg-black/5"
                            />
                          ) : (
                            <div className="flex items-center gap-2 text-foreground">
                              <FileText className="h-4 w-4 text-muted-foreground" />
                              <span className="truncate font-medium">
                                {typeof selectedPromptVersion.settings?.fileName === "string"
                                  ? selectedPromptVersion.settings.fileName
                                  : "Attached file"}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                            <span>
                              Saved{" "}
                              {selectedPromptVersion.createdBy
                                ? `by ${
                                    profileMap.get(selectedPromptVersion.createdBy)?.fullName ??
                                    "Member"
                                  } · `
                                : ""}
                              {formatDateTime(selectedPromptVersion.createdAt)}
                            </span>
                            <a
                              href={selectedPromptVersion.outputUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-full bg-[#3E346F] px-3 py-1 font-medium text-white hover:opacity-90"
                            >
                              <Download className="h-3 w-3" /> Open / Download
                            </a>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-dashed border-border p-4 text-center text-muted-foreground">
                          No file attached to Version {selectedPromptVersion.version}.
                        </div>
                      )}
                    </div>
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
