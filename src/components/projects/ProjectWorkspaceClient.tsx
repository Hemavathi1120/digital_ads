"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Briefcase,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Film,
  Globe,
  History,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Link2,
  Loader2,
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
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { broadcastLocalSync, useRealtimeSync } from "@/lib/hooks/useRealtimeSync";
import { EASE_CINEMATIC, notifyRouteHint } from "@/lib/navigation/routeTransitionStore";
import { ProductionPromptDraftPayload } from "@/components/ai/PromptAgentPanel";
import {
  DeleteDeliverableDialog,
  DeleteProjectDialog,
  TileDeleteButton,
} from "@/components/projects/DeleteProjectDialog";
import { PreferredTrackPicker } from "@/components/projects/PreferredTrackPicker";
import {
  ClientRequirementsFormFields,
  ClientRequirementsSummaryView,
} from "@/components/projects/ClientRequirementsFields";
import {
  formatClientRequirements,
  getMissingEssentialRequirements,
  parseClientRequirements,
} from "@/lib/brief-requirements";
import { ProjectCanvasBoard } from "@/components/projects/ProjectCanvasBoard";
import { ProjectTunnel } from "@/components/tunnel/ProjectTunnel";
import {
  VerticalTile,
  TILE_STAGGER_CONTAINER,
  TILE_STAGGER_ITEM,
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
import { uploadWorkspaceFile } from "@/lib/upload-client";
import { cn, copyToClipboard, formatDateTime, formatRelativeTime, getDeadlineMeta, isImageMediaUrl, toDateInputValue } from "@/lib/utils";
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
  "Veo",
  "Antigravity",
  "Figma",
  "GitHub",
  "Vercel",
  "Meta Ads Manager",
];

const WORKSPACE_SECTIONS: Array<{
  key: WorkspaceTileKey;
  step: number;
  title: string;
}> = [
  { key: "brand", step: 1, title: "Brand & Product Brief" },
  { key: "production", step: 2, title: "Production Workspace" },
  { key: "review", step: 3, title: "Review & Approval" },
];

function isVideoUrl(url: string | null | undefined, mime?: string | null) {
  if (mime?.startsWith("video/")) return true;
  if (!url) return false;
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    decoded = url;
  }
  return /\.(mp4|webm|mov|m4v)(\?|$|&)/i.test(decoded);
}

let sharedChatAudioCtx: AudioContext | null = null;

function ensureChatAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedChatAudioCtx) {
    sharedChatAudioCtx = new Ctx();
  }
  if (sharedChatAudioCtx.state === "suspended") {
    void sharedChatAudioCtx.resume().catch(() => {});
  }
  return sharedChatAudioCtx;
}

function playProjectChatTone() {
  const ctx = ensureChatAudioContext();
  if (!ctx || ctx.state !== "running") return;
  try {
    const now = ctx.currentTime;
    const notes = [1046.5, 1318.5]; // Warm crisp C6 -> E6 studio chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      const t0 = now + idx * 0.085;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.09, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    });
  } catch {
    // Ignore audio context restriction
  }
}

function computeDetailSignature(d: ProjectDetailSnapshot): string {
  const p = d.project;
  const cSig = d.comments.map((c) => `${c.id}:${c.createdAt}:${c.body}`).join(",");
  const delivSig = d.deliverables
    .map((x) => `${x.id}:${x.status}:${x.updatedAt}:${x.versions.length}`)
    .join(",");
  const promptSig = d.prompts.map((x) => `${x.id}:${x.version}`).join(",");
  const assetSig = d.assets.map((x) => x.id).join(",");
  const taskSig = d.tasks.map((t) => `${t.id}:${t.status}:${t.updatedAt}`).join(",");
  const revSig = d.reviews.map((r) => r.id).join(",");
  const appSig = d.approvals.map((a) => a.id).join(",");
  const repSig = d.reports.map((r) => r.id).join(",");
  return `${p.updatedAt}|${p.status}|${p.progress}|${p.ownerId ?? ""}|${p.publicationStatus}|${d.clientApprovalUrl ?? ""}|${cSig}|${delivSig}|${promptSig}|${assetSig}|${taskSig}|${revSig}|${appSig}|${repSig}`;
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
  const openedTile: WorkspaceTileKey | null =
    tileParam === "brand" || tileParam === "production" || tileParam === "review"
      ? tileParam
      : null;
  const activeTile: WorkspaceTileKey = openedTile ?? "production";

  const activeSectionIdx = WORKSPACE_SECTIONS.findIndex((s) => s.key === activeTile);
  const prevWorkspaceSection =
    activeSectionIdx > 0 ? WORKSPACE_SECTIONS[activeSectionIdx - 1] : null;
  const nextWorkspaceSection =
    activeSectionIdx >= 0 && activeSectionIdx < WORKSPACE_SECTIONS.length - 1
      ? WORKSPACE_SECTIONS[activeSectionIdx + 1]
      : null;

  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const swipeTouchRef = useRef<{ x: number; y: number } | null>(null);
  const swipePointerRef = useRef<{ x: number; y: number; pointerType: string } | null>(null);
  const swipeWheelRef = useRef<{ accX: number; lastTs: number }>({ accX: 0, lastTs: 0 });
  const swipeLockUntilRef = useRef<number>(0);

  const setTileParam = useCallback(
    (nextTile: WorkspaceTileKey) => {
      if (nextTile === openedTile) return;
      const curIdx = openedTile
        ? WORKSPACE_SECTIONS.findIndex((s) => s.key === openedTile)
        : 1;
      const nxtIdx = WORKSPACE_SECTIONS.findIndex((s) => s.key === nextTile);
      setSlideDir(nxtIdx >= curIdx ? 1 : -1);
      const suffix = !isAD && fromTabParam === "my" ? "from=my" : "";
      const qs = suffix ? `tile=${nextTile}&${suffix}` : `tile=${nextTile}`;
      router.replace(`/projects/${project.id}?${qs}`, { scroll: false });
    },
    [fromTabParam, isAD, openedTile, project.id, router]
  );

  const closeTileSection = useCallback(() => {
    const suffix = !isAD && fromTabParam === "my" ? `?from=my` : "";
    router.replace(`/projects/${project.id}${suffix}`, { scroll: false });
  }, [fromTabParam, isAD, project.id, router]);

  const triggerSlide = useCallback(
    (direction: "next" | "prev") => {
      if (Date.now() < swipeLockUntilRef.current) return;
      const target = direction === "next" ? nextWorkspaceSection : prevWorkspaceSection;
      if (!target) return;
      swipeLockUntilRef.current = Date.now() + 500;
      setTileParam(target.key);
    },
    [nextWorkspaceSection, prevWorkspaceSection, setTileParam]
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
    notifyRouteHint({ kind: "back" });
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

  const refreshInFlightRef = useRef(false);
  const refreshQueuedRef = useRef(false);
  const detailSigRef = useRef<string>(computeDetailSignature(initialDetail));

  const refreshDetail = useCallback(async () => {
    if (refreshInFlightRef.current) {
      refreshQueuedRef.current = true;
      return;
    }
    refreshInFlightRef.current = true;
    try {
      do {
        refreshQueuedRef.current = false;
        const res = await fetch(`/api/projects/${project.id}?_=${Date.now()}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const next = (await res.json()) as ProjectDetailSnapshot;
          const nextSig = computeDetailSignature(next);
          if (nextSig !== detailSigRef.current) {
            detailSigRef.current = nextSig;
            setDetail(next);
          }
        }
      } while (refreshQueuedRef.current);
    } catch {
      // Preserve current project detail on transient error
    } finally {
      refreshInFlightRef.current = false;
    }
  }, [project.id]);

  useRealtimeSync(mode, refreshDetail, {
    projectId: project.id,
    pollIntervalMs: 2000,
  });

  // ── Block 2: Brand Details & Product Requirements ───────────────────
  const [editingBrand, setEditingBrand] = useState(false);
  const [uploadingBrandLogo, setUploadingBrandLogo] = useState(false);
  const [brandLogoPreviewUrl, setBrandLogoPreviewUrl] = useState<string | null>(null);
  const [brandPreviewFile, setBrandPreviewFile] = useState<ClientFileRef | null>(null);
  const [brandForm, setBrandForm] = useState({
    businessName: client?.businessName ?? "",
    contactPerson: client?.contactPerson ?? "",
    phone: client?.phone ?? "",
    email: client?.email ?? "",
    address: client?.address ?? "",
    website: client?.website ?? "",
    logoUrl: client?.logoUrl ?? (null as string | null),
    structuredReq: parseClientRequirements(project.requirements ?? client?.requirements ?? ""),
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
    const isImg = isImageMediaUrl(null, file.type) || isImageMediaUrl(file.name);
    const localUrl = isImg ? URL.createObjectURL(file) : null;
    if (localUrl) setBrandLogoPreviewUrl(localUrl);
    setUploadingBrandLogo(true);
    try {
      const uploaded = await uploadWorkspaceFile(file, "brand-assets");
      setBrandForm((prev) => ({ ...prev, logoUrl: uploaded.url }));
      toast({ title: "Client profile picture ready", variant: "success" });
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Unable to upload profile picture",
        variant: "error",
      });
    } finally {
      setBrandLogoPreviewUrl(null);
      if (localUrl) URL.revokeObjectURL(localUrl);
      setUploadingBrandLogo(false);
    }
  }

  async function saveBrandDetails(publishNow?: boolean) {
    if (!client) return;
    if (publishNow || project.publicationStatus === "published") {
      const missingReq = getMissingEssentialRequirements(
        brandForm.structuredReq,
        brandForm.deadline
      );
      if (missingReq.length > 0) {
        toast({
          title: "Required client brief missing",
          description: `Please fill: ${missingReq.join(", ")}.`,
          variant: "warning",
        });
        return;
      }
    }
    const formattedRequirements = formatClientRequirements(brandForm.structuredReq);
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
            requirements: formattedRequirements,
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
  const [promptAccountEmail, setPromptAccountEmail] = useState("");
  const [promptAccountPassword, setPromptAccountPassword] = useState("");
  const [showPromptAccountPw, setShowPromptAccountPw] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState<string | null>(null);

  const handleSaveAgentPromptAsProduction = useCallback(
    (draft: ProductionPromptDraftPayload) => {
      setUploadCategory("prompt");
      setUploadTitle(draft.title || "AI Generated Prompt");
      setPromptTool(TOOL_OPTIONS.includes(draft.tool) ? draft.tool : "Gemini");
      setPromptModel(draft.model || "");
      setPromptText(draft.promptText || "");
      setUploadComments("");
      setUploadFileUrl("");
      setUploadFileName("");
      setUploadStoragePath(null);
      setUploadMime(null);
      setUploadSize(null);
      setUploadPreviewUrl(null);
      setPromptAccountEmail("");
      setPromptAccountPassword("");
      setOverlayParam({ upload: "prompt" });
    },
    [setOverlayParam]
  );

  // Prompt version creation inside expanded prompt tile
  const [creatingPromptVersion, setCreatingPromptVersion] = useState(false);
  const [newVerTool, setNewVerTool] = useState("ChatGPT");
  const [newVerModel, setNewVerModel] = useState("");
  const [newVerPrompt, setNewVerPrompt] = useState("");
  const [newVerAccountEmail, setNewVerAccountEmail] = useState("");
  const [newVerAccountPassword, setNewVerAccountPassword] = useState("");
  const [showNewVerAccountPw, setShowNewVerAccountPw] = useState(false);
  const [showSavedPromptPw, setShowSavedPromptPw] = useState(false);
  const [newVerFileUrl, setNewVerFileUrl] = useState("");
  const [newVerFileName, setNewVerFileName] = useState("");
  const [uploadingVerFile, setUploadingVerFile] = useState(false);
  const [newVerPreviewUrl, setNewVerPreviewUrl] = useState<string | null>(null);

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
    const isImg = isImageMediaUrl(null, file.type) || isImageMediaUrl(file.name);
    const localUrl = isImg ? URL.createObjectURL(file) : null;
    if (target === "prompt_version") {
      if (localUrl) setNewVerPreviewUrl(localUrl);
      setNewVerFileName(file.name);
      setUploadingVerFile(true);
    } else if (target === "deliverable") {
      if (localUrl) setDelivPreviewUrl(localUrl);
      setDelivFileName(file.name);
      setUploadingFile(true);
    } else {
      if (localUrl) setUploadPreviewUrl(localUrl);
      setUploadFileName(file.name);
      setUploadMime(file.type || null);
      setUploadingFile(true);
    }
    try {
      const bucket = target === "deliverable" ? "deliverables" : "project-assets";
      const data = await uploadWorkspaceFile(file, bucket);
      if (target === "deliverable") {
        setDelivFileUrl(data.url);
        setDelivFileName(file.name);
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
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Unable to upload file",
        variant: "error",
      });
    } finally {
      if (target === "prompt_version") {
        setNewVerPreviewUrl(null);
        setUploadingVerFile(false);
      } else if (target === "deliverable") {
        setDelivPreviewUrl(null);
        setUploadingFile(false);
      } else {
        setUploadPreviewUrl(null);
        setUploadingFile(false);
      }
      if (localUrl) URL.revokeObjectURL(localUrl);
    }
  }

  function openNewVersionForm(base: PromptRecord) {
    setNewVerTool(base.aiTool);
    setNewVerModel(base.model);
    setNewVerPrompt(base.promptText);
    setNewVerAccountEmail(
      typeof base.settings?.accountEmail === "string" ? base.settings.accountEmail : ""
    );
    setNewVerAccountPassword(
      typeof base.settings?.accountPassword === "string" ? base.settings.accountPassword : ""
    );
    setShowNewVerAccountPw(false);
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
      const verSettings: Record<string, string | number | boolean> = {};
      if (newVerFileName) verSettings.fileName = newVerFileName;
      if (newVerAccountEmail.trim()) verSettings.accountEmail = newVerAccountEmail.trim();
      if (newVerAccountPassword) verSettings.accountPassword = newVerAccountPassword;

      const res = await fetch(`/api/projects/${project.id}/prompts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: previewPromptGroup.title,
          promptText: newVerPrompt,
          aiTool: newVerTool,
          model: newVerModel,
          settings: verSettings,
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
      setNewVerAccountEmail("");
      setNewVerAccountPassword("");
      setShowNewVerAccountPw(false);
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
        const promptSettings: Record<string, string | number | boolean> = {};
        if (uploadFileName) promptSettings.fileName = uploadFileName;
        if (promptAccountEmail.trim()) promptSettings.accountEmail = promptAccountEmail.trim();
        if (promptAccountPassword) promptSettings.accountPassword = promptAccountPassword;

        const res = await fetch(`/api/projects/${project.id}/prompts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: uploadTitle,
            promptText,
            aiTool: promptTool,
            model: promptModel,
            settings: promptSettings,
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
      setPromptAccountEmail("");
      setPromptAccountPassword("");
      setShowPromptAccountPw(false);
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
  const [chatOpen, setChatOpen] = useState(false);
  const [chatSoundEnabled, setChatSoundEnabled] = useState(true);
  const [chatSending, setChatSending] = useState(false);
  const [chatSeenCount, setChatSeenCount] = useState(initialDetail.comments.length);
  const [copiedCommentId, setCopiedCommentId] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState("");
  const [busyCommentId, setBusyCommentId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const knownCommentIdsRef = useRef<Set<string>>(
    new Set(initialDetail.comments.map((c) => c.id))
  );
  const knownCommentProjectIdRef = useRef<string>(initialDetail.project.id);

  // Unlock Web Audio context smoothly on first user interaction so incoming chat tones play reliably
  useEffect(() => {
    const unlock = () => {
      ensureChatAudioContext();
    };
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Play a crisp notification chime when this open project receives a new chat message from someone else
  useEffect(() => {
    if (knownCommentProjectIdRef.current !== project.id) {
      knownCommentProjectIdRef.current = project.id;
      knownCommentIdsRef.current = new Set(detail.comments.map((c) => c.id));
      return;
    }

    const incoming = detail.comments.filter(
      (c) => !knownCommentIdsRef.current.has(c.id)
    );
    for (const c of detail.comments) {
      knownCommentIdsRef.current.add(c.id);
    }

    const fromOthers = incoming.filter((c) => c.authorId !== currentUser.id);
    if (fromOthers.length === 0) return;

    if (chatSoundEnabled) {
      playProjectChatTone();
    }

    const latest = fromOthers[fromOthers.length - 1];
    const senderName =
      profileMap.get(latest.authorId)?.fullName || "Teammate";
    if (!chatOpen) {
      toast({
        title: `New message · ${client?.businessName || project.title}`,
        description: `${senderName}: ${latest.body.slice(0, 75)}${latest.body.length > 75 ? "..." : ""}`,
        variant: "default",
      });
    }
  }, [
    chatOpen,
    chatSoundEnabled,
    client?.businessName,
    currentUser.id,
    detail.comments,
    profileMap,
    project.id,
    project.title,
    toast,
  ]);

  useEffect(() => {
    const onAgentOpened = () => {
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        setChatOpen(false);
      }
    };
    window.addEventListener("datastudio:agent-opened", onAgentOpened);
    return () => window.removeEventListener("datastudio:agent-opened", onAgentOpened);
  }, []);

  useEffect(() => {
    if (!chatOpen) return;
    const id = requestAnimationFrame(() => {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    });
    return () => cancelAnimationFrame(id);
  }, [chatOpen, detail.comments.length]);

  const unreadChatCount = chatOpen ? 0 : Math.max(0, detail.comments.length - chatSeenCount);

  const [delivTitle, setDelivTitle] = useState("");
  const [delivFileUrl, setDelivFileUrl] = useState("");
  const [delivFileName, setDelivFileName] = useState("");
  const [delivPreviewUrl, setDelivPreviewUrl] = useState<string | null>(null);
  const [delivExternalUrl, setDelivExternalUrl] = useState("");
  const [delivNotes, setDelivNotes] = useState("");
  const [targetDeliverableId, setTargetDeliverableId] = useState<string>("");
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [selectedDelivVersionId, setSelectedDelivVersionId] = useState<string | null>(null);
  const [deliverableToDelete, setDeliverableToDelete] = useState<Deliverable | null>(null);

  const selectedDeliverable: Deliverable | null =
    detail.deliverables.find((d) => d.id === selectedDeliverableId) ?? null;

  function openSubmitTileModal(preselectDeliverable?: Deliverable) {
    if (preselectDeliverable) {
      setTargetDeliverableId(preselectDeliverable.id);
      setDelivTitle(preselectDeliverable.title);
    } else {
      const revoked = detail.deliverables.find((d) => d.status === "revision_required");
      if (isRevision && revoked) {
        setTargetDeliverableId(revoked.id);
        setDelivTitle(revoked.title);
      } else {
        setTargetDeliverableId("");
        setDelivTitle("");
      }
    }
    setDelivFileUrl("");
    setDelivFileName("");
    setDelivExternalUrl("");
    setDelivNotes("");
    setSubmitModalOpen(true);
  }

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
      setDelivFileName("");
      setDelivExternalUrl("");
      setDelivNotes("");
      setTargetDeliverableId("");
      setSubmitModalOpen(false);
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
        title: "Comment required",
        description: "Please add a review comment explaining what to revise before revoking.",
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
      } else if (approvalSuccessId === deliverableId) {
        setApprovalSuccessId(null);
      }
      setReviewFeedback((prev) => ({ ...prev, [deliverableId]: "" }));
      toast({
        title: decision === "approved" ? "Deliverable Approved" : "Submission Revoked",
        description:
          decision === "revision_required"
            ? "Returned to the team member as a Resubmit tile."
            : undefined,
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
    if (!commentBody.trim() || chatSending) return;
    setChatSending(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: commentBody, isInternal: true }),
      });
      if (res.ok) {
        const created = (await res.json().catch(() => ({}))) as { comment?: { id?: string } };
        if (created.comment?.id) {
          knownCommentIdsRef.current.add(created.comment.id);
        }
        setCommentBody("");
        broadcastLocalSync("comment_created", project.id);
        await refreshDetail();
        setChatSeenCount((prev) => Math.max(prev + 1, detail.comments.length + 1));
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
      toast({ title: "Message failed", description: data.error ?? "Unable to send message", variant: "error" });
      }
    } finally {
      setChatSending(false);
    }
  }

  async function handleCopyComment(commentId: string, body: string) {
    const ok = await copyToClipboard(body);
    if (ok) {
      setCopiedCommentId(commentId);
      setTimeout(() => setCopiedCommentId((prev) => (prev === commentId ? null : prev)), 1800);
      toast({ title: "Copied message", variant: "success" });
    }
  }

  async function handleSaveEditComment(commentId: string) {
    const trimmed = editingCommentText.trim();
    if (!trimmed || busyCommentId) return;
    setBusyCommentId(commentId);
    try {
      const res = await fetch(`/api/projects/${project.id}/comments`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentId, body: trimmed }),
      });
      if (res.ok) {
        setEditingCommentId(null);
        setEditingCommentText("");
        await refreshDetail();
        toast({ title: "Message updated", variant: "success" });
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        toast({ title: "Update failed", description: data.error ?? "Unable to edit message", variant: "error" });
      }
    } finally {
      setBusyCommentId(null);
    }
  }

  async function handleDeleteComment(commentId: string) {
    if (busyCommentId) return;
    setBusyCommentId(commentId);
    try {
      const res = await fetch(`/api/projects/${project.id}/comments`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentId }),
      });
      if (res.ok) {
        if (editingCommentId === commentId) {
          setEditingCommentId(null);
          setEditingCommentText("");
        }
        await refreshDetail();
        toast({ title: "Message deleted", variant: "success" });
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        toast({ title: "Delete failed", description: data.error ?? "Unable to delete message", variant: "error" });
      }
    } finally {
      setBusyCommentId(null);
    }
  }

  const latestRevision = detail.reviews.find((r) => r.decision === "revision_required");
  const isCompleted = project.status === "completed";
  const hasClientApproved =
    project.status === "client_approved" ||
    detail.deliverables.some((d) => d.status === "client_approved") ||
    detail.approvals.some((a) => a.stage === "client" && a.decision === "approved");
  const isRevision = project.status === "revision_required";
  const isDraft = project.publicationStatus === "draft";
  const deadlineMeta = getDeadlineMeta(
    project.deadline ?? client?.deadline,
    isCompleted || project.status === "internally_approved" || project.status === "client_approved"
  );
  const hasClaimRecord = Boolean(project.ownerId || project.ownerNameFallback);
  const completedFallbackWorker =
    !hasClaimRecord &&
    (isCompleted || project.status === "internally_approved" || project.status === "client_approved")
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

  const isOverlayActive = Boolean(
    openedTile ||
    uploadPanelOpen ||
    previewAssetId ||
    previewPromptId ||
    selectedDeliverableId ||
    editingBrand ||
    brandPreviewFile ||
    submitModalOpen ||
    deleteDialogOpen ||
    chatOpen
  );
  const prefersReducedMotion = useReducedMotion();
  const isClientHydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [headerHover, setHeaderHover] = useState<
    "brand" | "owner" | "deadline" | "status" | null
  >(null);
  const accordionSpring = prefersReducedMotion
    ? { duration: 0.01 }
    : { type: "spring" as const, stiffness: 205, damping: 27, mass: 0.92 };

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refreshDetail}
      onBack={handleBackToProjectsList}
      backLabel="Projects"
    >
      {/* Royal Minimal Project Header + Live Progress Medallions */}
      <motion.section
        layoutId={`shared-project-tile-${project.id}`}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.38,
          ease: EASE_CINEMATIC,
          layout: { duration: 0.42, ease: EASE_CINEMATIC },
        }}
        className="relative z-30 mb-5 rounded-[26px] border border-[#3E346F]/14 bg-white/95 px-5 py-4.5 shadow-[0_18px_46px_-18px_rgba(38,24,78,0.16),0_2px_12px_-4px_rgba(38,24,78,0.06)] ring-1 ring-inset ring-white/85 backdrop-blur-2xl sm:px-7 sm:py-5.5 dark:border-[#EADFFF]/15 dark:bg-[#161224]/95 dark:ring-white/10 dark:shadow-black/55"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[26px]"
        >
          {/* Subtle Royal Violet & Champagne Top Specular Line */}
          <div className="pointer-events-none absolute inset-x-14 top-0 z-10 h-[1.5px] bg-gradient-to-r from-transparent via-[#592CE5]/45 to-transparent dark:via-[#EADFFF]/35" />
          {/* Ambient Soft Studio Tint */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(89,44,229,0.05),transparent_48%),radial-gradient(ellipse_at_bottom_right,rgba(234,223,255,0.14),transparent_45%)] dark:bg-[radial-gradient(ellipse_at_top_left,rgba(89,44,229,0.18),transparent_50%)]" />
        </div>

        <div className="relative z-10">
          <div className="relative z-40 flex flex-wrap items-center justify-between gap-3">
            <div
              className="relative flex min-w-0 cursor-default items-center gap-3.5"
              onMouseEnter={() => setHeaderHover("brand")}
              onMouseLeave={() => setHeaderHover((p) => (p === "brand" ? null : p))}
            >
              {client?.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={client.logoUrl}
                  alt={client.businessName}
                  className="h-10.5 w-10.5 shrink-0 rounded-2xl border border-[#3E346F]/14 bg-white object-cover p-0.5 shadow-xs dark:border-white/15 dark:bg-[#1E1930]"
                />
              ) : (
                <Avatar name={client?.businessName || project.title} size="sm" className="h-10.5 w-10.5 shrink-0 rounded-2xl ring-1 ring-[#3E346F]/15" />
              )}
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h1 className="truncate font-heading text-[18px] font-extrabold tracking-tight text-[#1E1930] sm:text-[20px] dark:text-white">
                  {client?.businessName || project.title}
                </h1>
                <span className="hidden h-3.5 w-px bg-[#3E346F]/15 sm:inline-block dark:bg-white/15" />
                <span className="truncate text-[12px] font-medium text-muted-foreground/90">
                  {project.title}
                  {project.isRepeatCampaign ? ` · Campaign #${project.campaignNumber ?? 2}` : ""}
                </span>
              </div>

              <AnimatePresence>
                {headerHover === "brand" && (
                  <motion.div
                    initial={{ opacity: 0, y: 5, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 5, scale: 0.96 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="pointer-events-none absolute left-0 top-full z-[70] mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-3 text-[11px] shadow-[0_20px_48px_-12px_rgba(21,18,31,0.3)] ring-1 ring-inset ring-white dark:border-[#EADFFF]/20 dark:bg-[#171324] dark:ring-white/10"
                  >
                    <div className="flex items-center justify-between border-b border-border/60 pb-1.5">
                      <span className="font-heading font-bold text-foreground">
                        {client?.businessName || project.title}
                      </span>
                      <Badge variant="indigo" className="px-2 py-0 text-[9.5px]">
                        {project.priority}
                      </Badge>
                    </div>
                    <div className="mt-2 space-y-1 text-muted-foreground">
                      {client?.contactPerson && (
                        <p className="flex justify-between gap-2">
                          <span>Client Contact</span>
                          <strong className="font-medium text-foreground">{client.contactPerson}</strong>
                        </p>
                      )}
                      {project.departments.length > 0 && (
                        <p className="flex justify-between gap-2">
                          <span>Track</span>
                          <strong className="truncate font-medium text-foreground">
                            {project.departments.map((d) => getPreferredTrackLabel(d.departmentKey)).join(", ")}
                          </strong>
                        </p>
                      )}
                      {project.responsibleArtDirector?.fullName && (
                        <p className="flex justify-between gap-2">
                          <span>Art Director</span>
                          <strong className="font-medium text-foreground">
                            {project.responsibleArtDirector.fullName}
                          </strong>
                        </p>
                      )}
                      <p className="flex justify-between gap-2">
                        <span>Updated</span>
                        <span className="text-foreground">{formatRelativeTime(project.lastActivityAt)}</span>
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="relative z-40 inline-flex flex-wrap items-center gap-0.5 rounded-full border border-border/75 bg-white p-1 shadow-[0_6px_20px_-10px_rgba(30,25,48,0.14)] ring-1 ring-inset ring-white/80 dark:border-white/12 dark:bg-[#19142A] dark:ring-white/8">
              {isAD && isDraft && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void saveBrandDetails(true)}
                  className="inline-flex h-6.5 cursor-pointer items-center rounded-full bg-[#592CE5] px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#4A22C6] disabled:opacity-50"
                >
                  Publish
                </button>
              )}
              {currentUser.roleKey === "team_member" &&
                project.publicationStatus === "published" &&
                project.status === "available" &&
                !project.ownerId &&
                !project.ownerNameFallback && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleClaimProject()}
                    className="inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-full bg-[#592CE5] px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#4A22C6] disabled:opacity-50"
                  >
                    <UserCheck className="h-3 w-3" />
                    <span>Take Responsibility</span>
                  </button>
                )}

              {(effectiveWorkerId || effectiveWorkerName || (!isDraft && project.status !== "available")) && (
                <div
                  className="relative"
                  onMouseEnter={() => setHeaderHover("owner")}
                  onMouseLeave={() => setHeaderHover((p) => (p === "owner" ? null : p))}
                >
                  <div
                    className={cn(
                      "inline-flex h-6.5 cursor-default items-center gap-1.5 rounded-full px-2 text-[11px] font-medium transition-colors hover:bg-muted/60",
                      isWorkedByMe
                        ? "text-emerald-800 dark:text-[#D5FA73]"
                        : "text-foreground/90"
                    )}
                  >
                    <Avatar
                      name={effectiveWorkerName || claimedDisplayLabel}
                      src={effectiveWorker?.avatarUrl}
                      size="sm"
                      className="h-4 w-4 text-[8px]"
                    />
                    <span className="max-w-[155px] truncate">{claimedDisplayLabel}</span>
                  </div>
                  <AnimatePresence>
                    {headerHover === "owner" && (
                      <motion.div
                        initial={{ opacity: 0, y: 5, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 5, scale: 0.96 }}
                        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                        className="pointer-events-none absolute right-0 top-full z-[70] mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-3 text-[11px] shadow-[0_20px_48px_-12px_rgba(21,18,31,0.3)] ring-1 ring-inset ring-white dark:border-[#EADFFF]/20 dark:bg-[#171324] dark:ring-white/10"
                      >
                        <p className="border-b border-border/60 pb-1.5 font-heading font-bold text-foreground">
                          Project Ownership
                        </p>
                        <div className="mt-2 space-y-1 text-muted-foreground">
                          <p className="flex justify-between gap-2">
                            <span>Responsible</span>
                            <strong className="font-medium text-foreground">
                              {effectiveWorkerName || "Unassigned"}
                            </strong>
                          </p>
                          {project.claimedAt && (
                            <p className="flex justify-between gap-2">
                              <span>Claimed At</span>
                              <span className="text-foreground">{formatDateTime(project.claimedAt)}</span>
                            </p>
                          )}
                          {project.responsibleArtDirector?.fullName && (
                            <p className="flex justify-between gap-2">
                              <span>Art Director</span>
                              <strong className="font-medium text-foreground">
                                {project.responsibleArtDirector.fullName}
                              </strong>
                            </p>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}

              {deadlineMeta && (
                <>
                  <span className="h-3.5 w-px bg-border/70" aria-hidden />
                  <div
                    className="relative"
                    onMouseEnter={() => setHeaderHover("deadline")}
                    onMouseLeave={() => setHeaderHover((p) => (p === "deadline" ? null : p))}
                  >
                    <div
                      className={cn(
                        "inline-flex h-6.5 cursor-default items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-colors hover:bg-muted/60",
                        deadlineMeta.tone === "danger"
                          ? "text-rose-600 dark:text-rose-300"
                          : deadlineMeta.tone === "amber"
                            ? "text-amber-700 dark:text-amber-300"
                            : deadlineMeta.tone === "lime"
                              ? "text-emerald-700 dark:text-[#D5FA73]"
                              : "text-muted-foreground"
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
                      <CalendarClock className="h-3 w-3 shrink-0" />
                      <span>{deadlineMeta.shortLabel}</span>
                    </div>
                    <AnimatePresence>
                      {headerHover === "deadline" && (
                        <motion.div
                          initial={{ opacity: 0, y: 5, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 5, scale: 0.96 }}
                          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                          className="pointer-events-none absolute right-0 top-full z-[70] mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-3 text-[11px] shadow-[0_20px_48px_-12px_rgba(21,18,31,0.3)] ring-1 ring-inset ring-white dark:border-[#EADFFF]/20 dark:bg-[#171324] dark:ring-white/10"
                        >
                          <p className="border-b border-border/60 pb-1.5 font-heading font-bold text-foreground">
                            Project Deadline
                          </p>
                          <div className="mt-2 space-y-1 text-muted-foreground">
                            <p className="flex justify-between gap-2">
                              <span>Due Date</span>
                              <strong className="font-medium text-foreground">{deadlineMeta.dateText}</strong>
                            </p>
                            <p className="flex justify-between gap-2">
                              <span>Priority</span>
                              <strong className="capitalize font-medium text-foreground">{project.priority}</strong>
                            </p>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </>
              )}

              <span className="h-3.5 w-px bg-border/70" aria-hidden />
              <div
                className="relative"
                onMouseEnter={() => setHeaderHover("status")}
                onMouseLeave={() => setHeaderHover((p) => (p === "status" ? null : p))}
              >
                <span
                  className={cn(
                    "inline-flex h-6.5 cursor-default items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold",
                    isDraft
                      ? "bg-muted text-muted-foreground"
                      : isCompleted || project.status === "internally_approved" || project.status === "client_approved"
                        ? "bg-[#D5FA73] text-[#15121F] shadow-2xs"
                        : isRevision
                          ? "bg-amber-400/25 text-amber-800 dark:text-amber-200"
                          : "bg-[#592CE5]/12 text-[#3E346F] dark:bg-[#592CE5]/30 dark:text-[#EADFFF]"
                  )}
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      isDraft
                        ? "bg-slate-400"
                        : isCompleted || project.status === "internally_approved" || project.status === "client_approved"
                          ? "bg-emerald-600"
                          : isRevision
                            ? "bg-amber-500"
                            : "bg-[#592CE5] dark:bg-[#D5FA73]"
                    )}
                  />
                  {statusLabel}
                </span>
                <AnimatePresence>
                  {headerHover === "status" && (
                    <motion.div
                      initial={{ opacity: 0, y: 5, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 5, scale: 0.96 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="pointer-events-none absolute right-0 top-full z-[70] mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-3 text-[11px] shadow-[0_20px_48px_-12px_rgba(21,18,31,0.3)] ring-1 ring-inset ring-white dark:border-[#EADFFF]/20 dark:bg-[#171324] dark:ring-white/10"
                    >
                      <p className="border-b border-border/60 pb-1.5 font-heading font-bold text-foreground">
                        {statusLabel} · {project.progress}%
                      </p>
                      <div className="mt-2 space-y-1 text-muted-foreground">
                        <p className="flex justify-between gap-2">
                          <span>Published</span>
                          <span className="text-foreground">
                            {project.publishedAt ? formatDateTime(project.publishedAt) : "Draft"}
                          </span>
                        </p>
                        <p className="flex justify-between gap-2">
                          <span>Last Updated</span>
                          <span className="text-foreground">{formatDateTime(project.lastActivityAt)}</span>
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {isAD && (
                <>
                  <span className="h-3.5 w-px bg-border/70" aria-hidden />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setDeleteDialogOpen(true)}
                    aria-label="Delete Project"
                    title="Delete Project"
                    className="flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full text-muted-foreground/75 transition-colors hover:bg-rose-500/12 hover:text-rose-600 disabled:opacity-50 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Hairline Breathing Divider Between Header & Milestone Tunnel */}
          <div
            aria-hidden
            className="my-4 h-px w-full bg-gradient-to-r from-[#592CE5]/12 via-border/75 to-transparent dark:from-[#EADFFF]/14 dark:via-white/10"
          />

          {claimConfirmed && (
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              className="mb-3 flex items-center gap-2 rounded-xl border border-[#D5FA73] bg-[#D5FA73]/25 px-3 py-1.5 text-[11px] font-semibold text-[#15121F] dark:text-[#D5FA73]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Ownership confirmed! Production Workspace and Submission controls are now unlocked for you.
            </motion.div>
          )}

          <div className="pt-1">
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
        </div>
      </motion.section>

      {/* Studio Canvas Board directly below the Project Hero Bar */}
      <ProjectCanvasBoard
        projectId={project.id}
        projectTitle={client?.businessName || project.title}
        canEdit={isAD || (currentUser.roleKey === "team_member" && project.publicationStatus === "published")}
        currentUserName={currentUser.fullName}
        brandAssets={client?.brandAssets ?? []}
        referenceFiles={client?.referenceFiles ?? []}
        productionAssets={detail.assets}
        collaboratorEmailOptions={profiles
          .filter((p) => p.isActive && p.email !== currentUser.email)
          .map((p) => ({ name: p.fullName, email: p.email }))}
        onSaveAsProductionPrompt={handleSaveAgentPromptAsProduction}
      />

      <div
        onTouchStart={(e) => {
          if (isOverlayActive) return;
          const t = e.touches[0];
          if (t) swipeTouchRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          if (isOverlayActive || !swipeTouchRef.current) return;
          const start = swipeTouchRef.current;
          swipeTouchRef.current = null;
          const t = e.changedTouches[0];
          if (!t) return;
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.25) {
            triggerSlide(dx < 0 ? "next" : "prev");
          }
        }}
        onPointerDown={(e) => {
          if (isOverlayActive || e.pointerType !== "mouse") return;
          const el = e.target as HTMLElement | null;
          if (el?.closest("input, textarea, select, button, a, label, video, pre")) return;
          swipePointerRef.current = { x: e.clientX, y: e.clientY, pointerType: e.pointerType };
        }}
        onPointerUp={(e) => {
          if (isOverlayActive || !swipePointerRef.current) return;
          const start = swipePointerRef.current;
          swipePointerRef.current = null;
          if (start.pointerType !== "mouse") return;
          if (typeof window !== "undefined" && window.getSelection()?.toString()) return;
          const dx = e.clientX - start.x;
          const dy = e.clientY - start.y;
          if (Math.abs(dx) >= 85 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            triggerSlide(dx < 0 ? "next" : "prev");
          }
        }}
        onWheel={(e) => {
          if (isOverlayActive) return;
          if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.6 || Math.abs(e.deltaX) < 12) {
            return;
          }
          const el = e.target as HTMLElement | null;
          if (el?.closest("input, textarea, pre, table")) return;
          const now = Date.now();
          if (now - swipeWheelRef.current.lastTs > 220) {
            swipeWheelRef.current.accX = 0;
          }
          swipeWheelRef.current.lastTs = now;
          swipeWheelRef.current.accX += e.deltaX;
          if (Math.abs(swipeWheelRef.current.accX) >= 75) {
            const dir = swipeWheelRef.current.accX > 0 ? "next" : "prev";
            swipeWheelRef.current.accX = 0;
            triggerSlide(dir);
          }
        }}
      >
        {/* ── 3-TILE PODIUM SHOWCASE WITH CLASSIC STUDIO ARTWORK TILE FACES ── */}
        <LayoutGroup id="project-accordion-deck">
          <motion.div
            key="ws-model-tiles-row"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto flex flex-col items-center justify-center gap-6 py-2 md:flex-row lg:gap-8"
          >
            {WORKSPACE_SECTIONS.map((tileSec) => {
              const isSelected = tileSec.key === openedTile;
              const isCenter = tileSec.key === "production";

              const bgSrc =
                tileSec.key === "brand"
                  ? client?.logoUrl || "/images/tile-brand.jpg"
                  : tileSec.key === "production"
                  ? "/images/tile-production.jpg"
                  : "/images/tile-review.jpg";

              const topBadge =
                tileSec.key === "brand"
                  ? `${(client?.brandAssets.length ?? 0) + (client?.referenceFiles.length ?? 0)} Files`
                  : tileSec.key === "production"
                  ? `${detail.assets.length + promptGroups.length} Items`
                  : `${detail.deliverables.length} Submissions`;

              const subtitleText =
                tileSec.key === "brand"
                  ? client?.businessName || project.title
                  : tileSec.key === "production"
                  ? "Media, prompts & links"
                  : isWorkedByMe
                  ? "Claimed by you"
                  : tunnelOwnerName
                  ? `Claimed by ${tunnelOwnerName}`
                  : "Awaiting claim";

              return (
                <motion.button
                  key={tileSec.key}
                  type="button"
                  onClick={() => setTileParam(tileSec.key)}
                  aria-pressed={isSelected}
                  whileHover={
                    prefersReducedMotion
                      ? undefined
                      : { y: -7, scale: 1.02 }
                  }
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                  transition={accordionSpring}
                  className={cn(
                    "group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[22px] border border-border/80 bg-surface text-left shadow-[0_14px_38px_-12px_rgba(21,18,31,0.14)] transition-all duration-300 hover:border-[#592CE5]/50 hover:shadow-[0_24px_54px_-12px_rgba(89,44,229,0.22)] focus:outline-none dark:border-white/14 dark:bg-[#171324] dark:shadow-black/65",
                    isCenter
                      ? "h-[354px] w-full max-w-[292px]"
                      : "h-[304px] w-full max-w-[254px]",
                    isSelected && "ring-2 ring-[#592CE5] ring-offset-2",
                    tileSec.key === "review" && isCompleted && !isSelected && "border-[#95C91A]/75",
                    tileSec.key === "review" && isRevision && !isSelected && "border-amber-400/80"
                  )}
                >
                  {/* Full-Bleed Studio Background Image + White Footer Gradient Fade */}
                  <div aria-hidden className="pointer-events-none absolute inset-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={bgSrc}
                      alt=""
                      className={cn(
                        "h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105",
                        tileSec.key === "brand" && client?.logoUrl
                          ? "object-contain p-7 opacity-40 dark:opacity-35"
                          : "opacity-85 dark:opacity-65"
                      )}
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-white/10 via-white/30 to-white dark:from-[#171324]/15 dark:via-[#171324]/45 dark:to-[#171324]" />
                  </div>

                  {/* Top-Right Metric Pill */}
                  <div className="relative z-10 flex w-full justify-end p-4">
                    <span
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold backdrop-blur-md shadow-2xs",
                        tileSec.key === "production"
                          ? "border-[#592CE5]/25 bg-[#EADFFF]/90 text-[#3E346F] dark:bg-[#592CE5]/35 dark:text-[#EADFFF]"
                          : tileSec.key === "review" && isCompleted
                          ? "border-[#95C91A]/50 bg-[#D5FA73]/85 text-[#15121F]"
                          : tileSec.key === "review" && isRevision
                          ? "border-amber-400/50 bg-amber-100/90 text-amber-900"
                          : "border-white/70 bg-white/85 text-muted-foreground dark:border-white/15 dark:bg-[#1E1930]/85 dark:text-white/80"
                      )}
                    >
                      {topBadge}
                    </span>
                  </div>

                  {/* Centered Icon Badge (Production & Review, or Brand when no logo) */}
                  <div className="relative z-10 flex flex-1 items-center justify-center">
                    {(tileSec.key !== "brand" || !client?.logoUrl) && (
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/80 bg-white/94 shadow-md backdrop-blur-md transition-transform duration-300 group-hover:scale-110 dark:border-white/15 dark:bg-[#1E1930]/92">
                        {tileSec.key === "brand" ? (
                          <Briefcase className="h-5 w-5 text-[#592CE5] dark:text-[#EADFFF]" />
                        ) : tileSec.key === "production" ? (
                          <Layers className="h-5 w-5 text-[#592CE5] dark:text-[#D5FA73]" />
                        ) : (
                          <ShieldCheck className="h-5 w-5 text-[#15121F] dark:text-[#EADFFF]" />
                        )}
                      </div>
                    )}
                  </div>

                  {/* Bottom Title + Subtitle + Arrow */}
                  <div className="relative z-10 flex items-end justify-between gap-2 px-5 pb-4 pt-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-heading text-[15px] font-bold tracking-tight text-foreground sm:text-[16px]">
                        {tileSec.title}
                      </h3>
                      <p className="mt-0.5 truncate text-[11.5px] font-medium text-muted-foreground">
                        {subtitleText}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-1 group-hover:text-foreground" />
                  </div>
                </motion.button>
              );
            })}
          </motion.div>
        </LayoutGroup>
      </div>

      {/* ── CLICK-TRIGGERED WORKSPACE SECTION DIALOG (Operated by clicking any of the 3 Model Tiles) ── */}
      <Dialog
        open={Boolean(openedTile)}
        onOpenChange={(open) => {
          if (!open) closeTileSection();
        }}
      >
        <DialogContent className="max-w-5xl rounded-[28px] p-5 text-xs sm:p-7">
          {(() => {
            const sec =
              WORKSPACE_SECTIONS.find((s) => s.key === openedTile) ?? WORKSPACE_SECTIONS[0];
            return (
              <>
                <DialogTitle className="sr-only">{sec.title}</DialogTitle>
                {/* Quick Section Switcher Bar inside the opened tile dialog */}
                <div className="mb-4 flex flex-wrap items-center gap-2 pr-8">
                  {WORKSPACE_SECTIONS.map((navSec) => {
                    const active = navSec.key === sec.key;
                    return (
                      <button
                        key={navSec.key}
                        type="button"
                        onClick={() => setTileParam(navSec.key)}
                        className={cn(
                          "cursor-pointer rounded-full px-3.5 py-1.5 text-[11px] font-semibold transition-all",
                          active
                            ? "bg-[#592CE5] text-white shadow-xs"
                            : "border border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                        )}
                      >
                        {navSec.title}
                      </button>
                    );
                  })}
                </div>

                <motion.div
                  key={`body-${sec.key}`}
                  initial={
                    prefersReducedMotion
                      ? false
                      : { opacity: 0, x: slideDir * 24, y: 6 }
                  }
                  animate={{ opacity: 1, x: 0, y: 0 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                >
                  {sec.key === "brand" ? (
                    <div className="space-y-6">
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
                                  structuredReq: parseClientRequirements(
                                    project.requirements ?? client?.requirements ?? ""
                                  ),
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
                                  {brandLogoPreviewUrl || brandForm.logoUrl ? (
                                    <div className="relative h-12 w-12 shrink-0">
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={brandLogoPreviewUrl || brandForm.logoUrl || ""}
                                        alt={brandForm.businessName || "Client Profile"}
                                        className="h-12 w-12 rounded-2xl border border-border object-cover"
                                      />
                                      {uploadingBrandLogo && (
                                        <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/45">
                                          <Loader2 className="h-4 w-4 animate-spin text-white" />
                                        </div>
                                      )}
                                    </div>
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

                            {/* Edit Right: Client Requirements */}
                            <div className="space-y-3 rounded-2xl border border-border bg-muted/20 p-4">
                              <p className="font-heading text-sm font-semibold text-foreground">
                                Client Requirements
                              </p>
                              <ClientRequirementsFormFields
                                value={brandForm.structuredReq}
                                onChange={(next) =>
                                  setBrandForm({ ...brandForm, structuredReq: next })
                                }
                                deadline={brandForm.deadline}
                                onDeadlineChange={(next) =>
                                  setBrandForm({ ...brandForm, deadline: next })
                                }
                                additionalInstructions={brandForm.additionalInstructions}
                                onAdditionalInstructionsChange={(next) =>
                                  setBrandForm({ ...brandForm, additionalInstructions: next })
                                }
                              />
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
                          <motion.div
                            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.34, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                            className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5"
                          >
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
                          </motion.div>

                          {/* Right Side: Product Requirements */}
                          <motion.div
                            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.34, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
                            className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5"
                          >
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

                            <ClientRequirementsSummaryView
                              parsed={parseClientRequirements(
                                project.requirements || client?.requirements || ""
                              )}
                              additionalInstructions={
                                project.additionalInstructions || client?.additionalInstructions
                              }
                            />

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
                          </motion.div>
                        </div>
                      )}
                    </div>
                  ) : sec.key === "production" ? (
                    <div className="space-y-6">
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
                        className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4"
                      >
                        {/* Saved Prompt Vertical Tiles (One tile per separate prompt, titled Version 1 on initial save) */}
                        {promptGroups.map((group) => {
                          const pr = group.latest;
                          const fileUrl = pr.outputUrl;
                          const fileName =
                            typeof pr.settings?.fileName === "string" ? pr.settings.fileName : null;
                          const hasImageBg = Boolean(fileUrl && isImageMediaUrl(fileUrl));
                          return (
                            <motion.div key={`prompt-group-${group.key}`} variants={TILE_STAGGER_ITEM}>
                              <VerticalTile
                                onClick={() => {
                                  setCreatingPromptVersion(false);
                                  setOverlayParam({ prompt: pr.id });
                                }}
                                accent="indigo"
                                backgroundImage={hasImageBg ? fileUrl : "/images/tile-production.jpg"}
                                ariaLabel={`Open prompt ${group.title} Version ${pr.version}`}
                                topLeft={
                                  <span className="inline-flex max-w-[115px] items-center gap-1 rounded-full bg-surface/80 px-2 py-0.5 text-[10px] font-semibold text-[#592CE5] backdrop-blur-md dark:bg-[#15121F]/75 dark:text-[#EADFFF]">
                                    <Sparkles className="h-2.5 w-2.5 shrink-0" />
                                    <span className="truncate">{pr.aiTool}</span>
                                  </span>
                                }
                                topRight={
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#3E346F]/90 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md dark:bg-[#592CE5]/90">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#D5FA73]" />
                                    Version {pr.version}
                                  </span>
                                }
                                visual={
                                  hasImageBg ? (
                                    <div className="h-full w-full" aria-hidden />
                                  ) : (
                                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#592CE5]/30 bg-surface/75 text-[#592CE5] shadow-sm backdrop-blur-md transition-transform duration-300 group-hover:scale-105 dark:bg-[#15121F]/65 dark:text-[#EADFFF]">
                                      {fileUrl && isVideoUrl(fileUrl) ? (
                                        <Film className="h-6 w-6 text-[#D5FA73]" />
                                      ) : fileUrl ? (
                                        <FileText className="h-6 w-6" />
                                      ) : (
                                        <Sparkles className="h-6 w-6" />
                                      )}
                                    </div>
                                  )
                                }
                                footer={
                                  <div className="space-y-1.5">
                                    <div className="flex items-center justify-between gap-1.5 text-[10px] text-muted-foreground">
                                      <span className="truncate font-medium text-foreground/80">
                                        {pr.model || "Default"}
                                      </span>
                                      {fileUrl && (
                                        <span className="truncate max-w-[95px]">
                                          · {fileName || "File"}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-baseline justify-between gap-2">
                                      <h3 className="font-heading text-base font-bold tracking-tight text-foreground line-clamp-1">
                                        {group.title}
                                      </h3>
                                      <span className="shrink-0 text-[10px] font-semibold text-[#592CE5] dark:text-[#D5FA73]">
                                        v{pr.version}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                      <span className="truncate font-mono text-[11px]">
                                        {pr.promptText}
                                      </span>
                                      <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-foreground" />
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
                          const img = isImageMediaUrl(url, asset.mimeType);
                          const vid = isVideoUrl(url, asset.mimeType);
                          const uploader = asset.uploadedBy
                            ? profileMap.get(asset.uploadedBy)?.fullName ?? "Member"
                            : "Member";

                          return (
                            <motion.div key={`asset-${asset.id}`} variants={TILE_STAGGER_ITEM}>
                              <VerticalTile
                                onClick={() => setOverlayParam({ asset: asset.id })}
                                accent="neutral"
                                backgroundImage={img && url ? url : "/images/tile-production.jpg"}
                                ariaLabel={`Preview ${asset.title}`}
                                topRight={
                                  <Badge variant="neutral" className="backdrop-blur-md">
                                    {asset.category}
                                  </Badge>
                                }
                                visual={
                                  img && url ? (
                                    <div className="h-full w-full" aria-hidden />
                                  ) : vid && url ? (
                                    <div className="flex h-14 w-14 flex-col items-center justify-center rounded-2xl border border-white/15 bg-[#15121F]/80 text-[#D5FA73] backdrop-blur-md transition-transform duration-300 group-hover:scale-105">
                                      <Film className="h-6 w-6" />
                                    </div>
                                  ) : (
                                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border/70 bg-surface/75 text-foreground backdrop-blur-md transition-transform duration-300 group-hover:scale-105 dark:bg-[#15121F]/65">
                                      {asset.externalUrl ? (
                                        <Link2 className="h-6 w-6" />
                                      ) : (
                                        <FileText className="h-6 w-6" />
                                      )}
                                    </div>
                                  )
                                }
                                footer={
                                  <div className="space-y-1">
                                    <h3 className="font-heading text-base font-bold tracking-tight text-foreground line-clamp-1">
                                      {asset.title}
                                    </h3>
                                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                      <span className="truncate">
                                        {asset.toolName ? `${asset.toolName} · ` : ""}
                                        {uploader} · {formatRelativeTime(asset.createdAt)}
                                      </span>
                                      <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-foreground" />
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
                    </div>
                  ) : (
                    <div className="space-y-6">
                      {/* Compact Header */}
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
                        <div>
                          <h2 className="font-heading text-xl font-bold text-foreground">
                            Review &amp; Approval
                          </h2>
                          <p className="text-muted-foreground">
                            {isAD
                              ? "Inspect team submissions, add review comments, approve, or revoke."
                              : isOwner || isCollab
                                ? "Submit your deliverable tiles for Art Director review."
                                : "View project deliverable submissions and review statuses."}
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
                          {isCompleted ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D5FA73] px-3 py-1.5 text-[11px] font-bold text-[#15121F] shadow-2xs">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                              Completed
                            </span>
                          ) : isAD ? (
                            hasClientApproved ? (
                              <Button size="sm" disabled={busy} onClick={() => void handleMarkCompleted()}>
                                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                                Mark Completed
                              </Button>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/40 px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
                                <Clock className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
                                Awaiting Client Approval
                              </span>
                            )
                          ) : null}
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

                      {/* Deliverable Submissions Tile Grid (Full-Width) */}
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <p className="font-heading text-sm font-semibold text-foreground">
                            Submitted Deliverables
                          </p>
                          <Badge variant="neutral">{detail.deliverables.length}</Badge>
                        </div>

                        {(() => {
                          const showSubmitTile =
                            !isAD && (isOwner || isCollab) && !isDraft && !isCompleted;
                          if (detail.deliverables.length === 0 && !showSubmitTile) {
                            return (
                              <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-10 text-center text-muted-foreground">
                                No submissions received from the team member yet.
                              </div>
                            );
                          }
                          return (
                            <motion.div
                              variants={TILE_STAGGER_CONTAINER}
                              initial="hidden"
                              animate="show"
                              className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4"
                            >
                              {showSubmitTile && (
                                <motion.div variants={TILE_STAGGER_ITEM}>
                                  <VerticalTile
                                    onClick={() => openSubmitTileModal()}
                                    accent={isRevision ? "amber" : "indigo"}
                                    backgroundImage={
                                      isRevision ? "/images/tile-tunnel.jpg" : "/images/tile-review.jpg"
                                    }
                                    ariaLabel={isRevision ? "Resubmit Work" : "Submit Deliverable"}
                                    className={cn(
                                      "border-dashed",
                                      isRevision
                                        ? "border-amber-400/60 bg-amber-500/5"
                                        : "border-[#592CE5]/45 bg-[#592CE5]/5 dark:bg-[#3E346F]/20"
                                    )}
                                    topRight={
                                      <Badge variant={isRevision ? "amber" : "indigo"} className="backdrop-blur-md">
                                        {isRevision ? "Revoked · Resubmit" : "Submit"}
                                      </Badge>
                                    }
                                    visual={
                                      <div
                                        className={cn(
                                          "flex h-14 w-14 items-center justify-center rounded-2xl border bg-surface/75 shadow-sm backdrop-blur-md transition-transform duration-300 group-hover:scale-105 dark:bg-[#15121F]/65",
                                          isRevision
                                            ? "border-amber-400/55 text-amber-600 dark:text-amber-300"
                                            : "border-[#592CE5]/40 text-[#592CE5] dark:text-[#EADFFF]"
                                        )}
                                      >
                                        {isRevision ? (
                                          <RotateCcw className="h-6 w-6" />
                                        ) : (
                                          <Plus className="h-6 w-6" />
                                        )}
                                      </div>
                                    }
                                    footer={
                                      <div className="space-y-1">
                                        <h3 className="font-heading text-base font-bold tracking-tight text-foreground">
                                          {isRevision ? "Resubmit Work" : "Submit Deliverable"}
                                        </h3>
                                        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                          <span className="truncate">
                                            {isRevision
                                              ? "Upload updated version"
                                              : "Save draft or submit"}
                                          </span>
                                          <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-foreground" />
                                        </div>
                                      </div>
                                    }
                                  />
                                </motion.div>
                              )}

                              {detail.deliverables.map((d) => {
                                const latestVer = d.versions[d.versions.length - 1];
                                const dApproved =
                                  d.status === "internally_approved" || d.status === "client_approved";
                                const dRev = d.status === "revision_required";
                                const dHasImg = Boolean(
                                  latestVer?.fileUrl && isImageMediaUrl(latestVer.fileUrl)
                                );
                                const dHasVid = Boolean(
                                  latestVer?.fileUrl && isVideoUrl(latestVer.fileUrl)
                                );
                                const canDeleteDeliverable =
                                  isAD || isOwner || d.createdBy === currentUser.id;
                                return (
                                  <motion.div key={d.id} variants={TILE_STAGGER_ITEM}>
                                    <VerticalTile
                                      onClick={() => {
                                        setSelectedDelivVersionId(null);
                                        setOverlayParam({ submission: d.id });
                                      }}
                                      accent={dApproved ? "lime" : dRev ? "amber" : "indigo"}
                                      backgroundImage={
                                        dHasImg && latestVer?.fileUrl
                                          ? latestVer.fileUrl
                                          : "/images/tile-review.jpg"
                                      }
                                      ariaLabel={`Review ${d.title}`}
                                      topLeft={
                                        canDeleteDeliverable ? (
                                          <TileDeleteButton
                                            ariaLabel={`Delete ${d.title}`}
                                            onClick={() => setDeliverableToDelete(d)}
                                          />
                                        ) : undefined
                                      }
                                      topRight={
                                        <Badge variant={dApproved ? "lime" : dRev ? "amber" : "indigo"} className="backdrop-blur-md">
                                          {dRev ? "Revoked" : d.status.replace(/_/g, " ")}
                                        </Badge>
                                      }
                                      visual={
                                        dHasImg ? (
                                          <div className="h-full w-full" aria-hidden />
                                        ) : (
                                          <div
                                            className={cn(
                                              "flex h-14 w-14 items-center justify-center rounded-2xl border bg-surface/75 shadow-sm backdrop-blur-md transition-transform duration-300 group-hover:scale-105 dark:bg-[#15121F]/65",
                                              dHasVid
                                                ? "border-white/20 bg-[#15121F]/80 text-[#D5FA73]"
                                                : dApproved
                                                  ? "border-[#D5FA73]/55 text-[#15121F] dark:text-[#D5FA73]"
                                                  : dRev
                                                    ? "border-amber-400/50 text-amber-600 dark:text-amber-300"
                                                    : "border-[#592CE5]/35 text-[#592CE5] dark:text-[#EADFFF]"
                                            )}
                                          >
                                            {dHasVid ? (
                                              <Film className="h-6 w-6" />
                                            ) : dApproved ? (
                                              <CheckCircle2 className="h-6 w-6" />
                                            ) : dRev ? (
                                              <RotateCcw className="h-6 w-6" />
                                            ) : (
                                              <Send className="h-6 w-6" />
                                            )}
                                          </div>
                                        )
                                      }
                                      footer={
                                        <div className="space-y-1">
                                          <h3 className="font-heading text-base font-bold tracking-tight text-foreground line-clamp-1">
                                            {d.title}
                                          </h3>
                                          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                            <span className="truncate">
                                              {latestVer ? `v${latestVer.versionNumber}` : "v1"} ·{" "}
                                              {formatRelativeTime(d.updatedAt)}
                                            </span>
                                            <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-foreground" />
                                          </div>
                                        </div>
                                      }
                                    />
                                  </motion.div>
                                );
                              })}
                            </motion.div>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </motion.div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* ── CREATE PROMPT / UPLOAD MEDIA ANIMATED PANEL ── */}
      <Dialog
        open={uploadPanelOpen}
        onOpenChange={(open) =>
          setOverlayParam({ upload: open ? (uploadCategory === "prompt" ? "prompt" : "1") : null })
        }
      >
        <DialogContent overlayClassName="z-[70]" className="z-[70] max-w-lg rounded-3xl">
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
                <div className="rounded-2xl border border-border/80 bg-muted/25 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    <KeyRound className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#EADFFF]" />
                    <span>Account Credentials Used (Email &amp; Password)</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                        Account Email Used
                      </label>
                      <Input
                        type="email"
                        value={promptAccountEmail}
                        onChange={(e) => setPromptAccountEmail(e.target.value)}
                        placeholder="account@example.com"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                        Account Password Used
                      </label>
                      <div className="relative">
                        <Input
                          type={showPromptAccountPw ? "text" : "password"}
                          value={promptAccountPassword}
                          onChange={(e) => setPromptAccountPassword(e.target.value)}
                          placeholder="Enter account password"
                          className="pr-9"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPromptAccountPw((v) => !v)}
                          className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground cursor-pointer"
                          aria-label={showPromptAccountPw ? "Hide password" : "Show password"}
                        >
                          {showPromptAccountPw ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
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
                    {(uploadPreviewUrl || (uploadFileUrl && isImageMediaUrl(uploadFileUrl, uploadMime))) ? (
                      <div className="relative mb-2 h-12 w-12 overflow-hidden rounded-xl border border-border bg-muted/50">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={uploadPreviewUrl || uploadFileUrl}
                          alt={uploadFileName || "Uploaded preview"}
                          className="h-full w-full object-cover"
                        />
                        {uploadingFile && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                            <Loader2 className="h-4 w-4 animate-spin text-white" />
                          </div>
                        )}
                      </div>
                    ) : uploadingFile ? (
                      <Loader2 className="mb-1 h-4 w-4 animate-spin text-[#592CE5]" />
                    ) : (
                      <Upload className="mb-1 h-4 w-4 text-muted-foreground" />
                    )}
                    <span className="font-medium text-foreground">
                      {uploadingFile
                        ? `Uploading ${uploadFileName || "file"}...`
                        : uploadFileUrl
                          ? `Attached: ${uploadFileName || "File ready"}`
                          : "Drag & drop or click to attach file"}
                    </span>
                    <input
                      type="file"
                      className="hidden"
                      disabled={uploadingFile}
                      onChange={(e) => {
                        void handleFileSelect(e.target.files, "asset");
                        e.target.value = "";
                      }}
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
                  {(uploadPreviewUrl || (uploadFileUrl && isImageMediaUrl(uploadFileUrl, uploadMime))) ? (
                    <div className="relative mb-2 h-12 w-12 overflow-hidden rounded-xl border border-border bg-muted/50">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={uploadPreviewUrl || uploadFileUrl}
                        alt={uploadFileName || "Uploaded preview"}
                        className="h-full w-full object-cover"
                      />
                      {uploadingFile && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                          <Loader2 className="h-4 w-4 animate-spin text-white" />
                        </div>
                      )}
                    </div>
                  ) : uploadingFile ? (
                    <Loader2 className="mb-1.5 h-5 w-5 animate-spin text-[#592CE5]" />
                  ) : (
                    <Upload className="mb-1.5 h-5 w-5 text-muted-foreground" />
                  )}
                  <p className="font-medium text-foreground">
                    {uploadingFile
                      ? `Uploading ${uploadFileName || "file"}...`
                      : uploadFileUrl
                        ? `Ready: ${uploadFileName || uploadTitle}`
                        : "Drag & drop or click to select file (up to 500 MB)"}
                  </p>
                  <input
                    type="file"
                    className="hidden"
                    disabled={uploadingFile}
                    onChange={(e) => {
                      void handleFileSelect(e.target.files, "asset");
                      e.target.value = "";
                    }}
                  />
                </label>
                {uploadFileUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setUploadFileUrl("");
                      setUploadFileName("");
                      setUploadStoragePath(null);
                      setUploadMime(null);
                      setUploadSize(null);
                    }}
                    className="text-[11px] font-medium text-rose-500 hover:underline cursor-pointer"
                  >
                    Remove attached file
                  </button>
                )}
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

      {/* ── FULL MEDIA / PROMPT PREVIEW OVERLAY (Stacks cleanly above section modal) ── */}
      <Dialog
        open={Boolean(previewAsset || (previewPromptGroup && selectedPromptVersion))}
        onOpenChange={(open) => {
          if (!open) {
            setCreatingPromptVersion(false);
            setOverlayParam({ asset: null, prompt: null });
          }
        }}
      >
        <DialogContent overlayClassName="z-[70]" className="z-[70] max-w-2xl rounded-3xl p-6 text-xs">
          {previewAsset && (
            <div className="space-y-4">
              <DialogTitle className="sr-only">{previewAsset.title}</DialogTitle>
              <div className="flex items-start justify-between gap-3 pr-8">
                <div>
                  <Badge variant="neutral">{previewAsset.category}</Badge>
                  <h3 className="mt-1 font-heading text-lg font-bold text-foreground">
                    {previewAsset.title}
                  </h3>
                  {previewAsset.toolName && (
                    <p className="text-muted-foreground">{previewAsset.toolName}</p>
                  )}
                </div>
              </div>

              {(() => {
                const u = previewAsset.fileUrl || previewAsset.externalUrl;
                if (!u) return null;
                if (isImageMediaUrl(u, previewAsset.mimeType)) {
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
            </div>
          )}

          {previewPromptGroup && selectedPromptVersion && (
            <div className="space-y-5">
              <DialogTitle className="sr-only">{previewPromptGroup.title}</DialogTitle>
              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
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
                        setShowSavedPromptPw(false);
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

                  <div className="rounded-2xl border border-border/80 bg-muted/25 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      <KeyRound className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#EADFFF]" />
                      <span>Account Credentials Used (Email &amp; Password)</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                          Account Email Used
                        </label>
                        <Input
                          type="email"
                          value={newVerAccountEmail}
                          onChange={(e) => setNewVerAccountEmail(e.target.value)}
                          placeholder="account@example.com"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                          Account Password Used
                        </label>
                        <div className="relative">
                          <Input
                            type={showNewVerAccountPw ? "text" : "password"}
                            value={newVerAccountPassword}
                            onChange={(e) => setNewVerAccountPassword(e.target.value)}
                            placeholder="Enter account password"
                            className="pr-9"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewVerAccountPw((v) => !v)}
                            className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground cursor-pointer"
                            aria-label={showNewVerAccountPw ? "Hide password" : "Show password"}
                          >
                            {showNewVerAccountPw ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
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
                      {(newVerPreviewUrl || (newVerFileUrl && isImageMediaUrl(newVerFileUrl))) ? (
                        <div className="relative mb-2 h-12 w-12 overflow-hidden rounded-xl border border-border bg-muted/50">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={newVerPreviewUrl || newVerFileUrl}
                            alt={newVerFileName || "Version file preview"}
                            className="h-full w-full object-cover"
                          />
                          {uploadingVerFile && (
                            <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                              <Loader2 className="h-4 w-4 animate-spin text-white" />
                            </div>
                          )}
                        </div>
                      ) : uploadingVerFile ? (
                        <Loader2 className="mb-1 h-4 w-4 animate-spin text-[#592CE5]" />
                      ) : (
                        <Upload className="mb-1 h-4 w-4 text-muted-foreground" />
                      )}
                      <span className="font-medium text-foreground">
                        {uploadingVerFile
                          ? `Uploading ${newVerFileName || "file"}...`
                          : newVerFileUrl
                            ? `Attached: ${newVerFileName || "File ready"}`
                            : "Drag & drop or click to attach file"}
                      </span>
                      <input
                        type="file"
                        className="hidden"
                        disabled={uploadingVerFile}
                        onChange={(e) => {
                          void handleFileSelect(e.target.files, "prompt_version");
                          e.target.value = "";
                        }}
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

                  {(typeof selectedPromptVersion.settings?.accountEmail === "string" ||
                    typeof selectedPromptVersion.settings?.accountPassword === "string") && (
                      <div className="rounded-2xl border border-border/80 bg-muted/25 p-3.5 space-y-2">
                        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          <KeyRound className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#EADFFF]" />
                          <span>Account Credentials Used</span>
             
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface/80 px-3 py-2">
                            <div className="min-w-0">
                              <p className="text-[10px] text-muted-foreground">Account Email</p>
                              <p className="truncate font-mono text-xs font-medium text-foreground">
                                {typeof selectedPromptVersion.settings?.accountEmail === "string" &&
                                  selectedPromptVersion.settings.accountEmail
                                  ? selectedPromptVersion.settings.accountEmail
                                  : "—"}
                              </p>
                            </div>
                            {typeof selectedPromptVersion.settings?.accountEmail === "string" &&
                              selectedPromptVersion.settings.accountEmail && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void copyToClipboard(
                                      String(selectedPromptVersion.settings?.accountEmail ?? "")
                                    ).then((ok) =>
                                      toast({
                                        title: ok ? "Email copied" : "Unable to copy",
                                        variant: ok ? "success" : "warning",
                                      })
                                    );
                                  }}
                                  className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                                  title="Copy email"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                              )}
                          </div>
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface/80 px-3 py-2">
                            <div className="min-w-0">
                              <p className="text-[10px] text-muted-foreground">Account Password</p>
                              <p className="truncate font-mono text-xs font-medium text-foreground">
                                {typeof selectedPromptVersion.settings?.accountPassword ===
                                  "string" && selectedPromptVersion.settings.accountPassword
                                  ? showSavedPromptPw
                                    ? selectedPromptVersion.settings.accountPassword
                                    : "•".repeat(
                                      Math.min(
                                        12,
                                        selectedPromptVersion.settings.accountPassword.length
                                      )
                                    )
                                  : "—"}
                              </p>
                            </div>
                            {typeof selectedPromptVersion.settings?.accountPassword === "string" &&
                              selectedPromptVersion.settings.accountPassword && (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setShowSavedPromptPw((v) => !v)}
                                    className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                                    title={showSavedPromptPw ? "Hide password" : "Show password"}
                                  >
                                    {showSavedPromptPw ? (
                                      <EyeOff className="h-3.5 w-3.5" />
                                    ) : (
                                      <Eye className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void copyToClipboard(
                                        String(
                                          selectedPromptVersion.settings?.accountPassword ?? ""
                                        )
                                      ).then((ok) =>
                                        toast({
                                          title: ok ? "Password copied" : "Unable to copy",
                                          variant: ok ? "success" : "warning",
                                        })
                                      );
                                    }}
                                    className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                                    title="Copy password"
                                  >
                                    <Copy className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                          </div>
                        </div>
                      </div>
                    )}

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
                        ) : isImageMediaUrl(selectedPromptVersion.outputUrl) ? (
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
                              ? `by ${profileMap.get(selectedPromptVersion.createdBy)?.fullName ??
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
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── EXPANDED SUBMISSION REVIEW OVERLAY (Stacks cleanly above section modal) ── */}
      <Dialog
        open={Boolean(selectedDeliverable)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedDelivVersionId(null);
            setOverlayParam({ submission: null });
          }
        }}
      >
        <DialogContent overlayClassName="z-[70]" className="z-[70] max-w-2xl rounded-3xl p-6 text-xs">
          {selectedDeliverable && (
            <div className="space-y-5">
              <DialogTitle className="sr-only">{selectedDeliverable.title}</DialogTitle>
              <div className="flex items-start justify-between gap-3 pr-8">
                <div>
                  <Badge
                    variant={
                      selectedDeliverable.status === "internally_approved" ||
                        selectedDeliverable.status === "client_approved"
                        ? "lime"
                        : selectedDeliverable.status === "revision_required"
                          ? "amber"
                          : "indigo"
                    }
                  >
                    {selectedDeliverable.status === "revision_required"
                      ? "Revoked · Revision Required"
                      : selectedDeliverable.status.replace(/_/g, " ")}
                  </Badge>
                  <h3 className="mt-1 font-heading text-lg font-bold text-foreground">
                    {selectedDeliverable.title}
                  </h3>
                </div>
                {(isAD || isOwner || selectedDeliverable.createdBy === currentUser.id) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setDeliverableToDelete(selectedDeliverable)}
                    className="h-8 rounded-full border-border/80 px-3 text-[11px] hover:border-rose-400/50 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                    Delete
                  </Button>
                )}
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

              {/* Live Media / Content Showcase for Selected Version */}
              {(() => {
                const versions = selectedDeliverable.versions;
                const activeVer =
                  (selectedDelivVersionId
                    ? versions.find((v) => v.id === selectedDelivVersionId)
                    : null) ?? versions[versions.length - 1];
                if (!activeVer) return null;

                return (
                  <div className="space-y-3">
                    {versions.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {versions.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setSelectedDelivVersionId(v.id)}
                            className={cn(
                              "rounded-full border px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                              activeVer.id === v.id
                                ? "border-[#3E346F] bg-[#3E346F] text-white"
                                : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                            )}
                          >
                            Version {v.versionNumber}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="overflow-hidden rounded-2xl border border-border bg-muted/25 p-3 space-y-2.5">
                      {activeVer.fileUrl && isVideoUrl(activeVer.fileUrl) ? (
                        <video
                          src={activeVer.fileUrl}
                          controls
                          className="max-h-[42vh] w-full rounded-xl border border-border bg-black"
                        />
                      ) : activeVer.fileUrl && isImageMediaUrl(activeVer.fileUrl) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={activeVer.fileUrl}
                          alt={`${selectedDeliverable.title} v${activeVer.versionNumber}`}
                          className="max-h-[42vh] w-full rounded-xl border border-border object-contain bg-black/5"
                        />
                      ) : activeVer.fileUrl ? (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface/80 p-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                            <span className="truncate font-medium text-foreground">
                              Submitted File (v{activeVer.versionNumber})
                            </span>
                          </div>
                          <a
                            href={activeVer.fileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#3E346F] px-3 py-1 text-[11px] font-medium text-white hover:opacity-90"
                          >
                            <Download className="h-3 w-3" /> Open / Download
                          </a>
                        </div>
                      ) : null}

                      {activeVer.externalUrl && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface/80 p-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <Link2 className="h-4 w-4 shrink-0 text-[#592CE5] dark:text-[#EADFFF]" />
                            <span className="truncate text-foreground">{activeVer.externalUrl}</span>
                          </div>
                          <a
                            href={activeVer.externalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 text-[11px] font-medium hover:bg-muted"
                          >
                            <ExternalLink className="h-3 w-3" /> Open Link
                          </a>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>
                          v{activeVer.versionNumber} submitted by{" "}
                          <strong className="font-medium text-foreground">
                            {activeVer.submittedBy
                              ? profileMap.get(activeVer.submittedBy)?.fullName ?? "Member"
                              : "Member"}
                          </strong>{" "}
                          · {formatDateTime(activeVer.createdAt)}
                        </span>
                        {activeVer.fileUrl && (
                          <a
                            href={activeVer.fileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#592CE5] hover:underline dark:text-[#EADFFF]"
                          >
                            <Download className="h-3 w-3" /> Download
                          </a>
                        )}
                      </div>
                      {activeVer.notes && (
                        <p className="rounded-xl bg-surface/70 px-3 py-2 text-foreground">
                          {activeVer.notes}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Reviews / Comments Log on this deliverable */}
              {detail.reviews.filter((r) => r.deliverableId === selectedDeliverable.id).length > 0 && (
                <div className="space-y-2">
                  <p className="font-semibold text-foreground">Review Comments</p>
                  {detail.reviews
                    .filter((r) => r.deliverableId === selectedDeliverable.id)
                    .map((r) => (
                      <div key={r.id} className="rounded-2xl border border-border bg-muted/20 p-3">
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span className="font-semibold text-foreground">
                            {profileMap.get(r.reviewerId)?.fullName ?? "Art Director"} ·{" "}
                            {r.decision === "revision_required" ? "Revoked" : "Approved"}
                          </span>
                          <span>{formatRelativeTime(r.createdAt)}</span>
                        </div>
                        {r.feedback && <p className="mt-1 text-foreground">{r.feedback}</p>}
                      </div>
                    ))}
                </div>
              )}

              {/* Art Director Comment + Approve or Revoke Controls */}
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
                    placeholder="Add review comment or reason to revoke..."
                  />
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void handleReview(selectedDeliverable.id, "revision_required")
                      }
                      className="border-amber-400/60 text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                    >
                      <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                      Revoke
                    </Button>
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleReview(selectedDeliverable.id, "approved")}
                    >
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                      Approve
                    </Button>
                  </div>

                  {detail.clientApprovalUrl &&
                    (selectedDeliverable.status === "internally_approved" ||
                      selectedDeliverable.status === "sent_to_client" ||
                      selectedDeliverable.status === "client_approved" ||
                      approvalSuccessId === selectedDeliverable.id) && (
                      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#95C91A]/55 bg-[#D5FA73]/18 p-3.5 dark:border-[#D5FA73]/40 dark:bg-[#192014]">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="flex items-center gap-1.5 font-semibold text-[#15121F] dark:text-[#D5FA73]">
                            <Link2 className="h-3.5 w-3.5 shrink-0" />
                            Client Approval Link
                          </p>
                          <p className="truncate font-mono text-[11px] text-foreground/80">
                            {typeof window !== "undefined"
                              ? `${window.location.origin}${detail.clientApprovalUrl}`
                              : detail.clientApprovalUrl}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const fullUrl =
                                typeof window !== "undefined"
                                  ? `${window.location.origin}${detail.clientApprovalUrl}`
                                  : detail.clientApprovalUrl ?? "";
                              void copyToClipboard(fullUrl).then((ok) =>
                                toast({
                                  title: ok ? "Client approval link copied" : "Unable to copy",
                                  variant: ok ? "success" : "warning",
                                })
                              );
                            }}
                          >
                            <Copy className="mr-1 h-3 w-3" />
                            Copy
                          </Button>
                          <a
                            href={detail.clientApprovalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-full bg-[#3E346F] px-3 text-[11px] font-semibold text-white hover:opacity-90"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Open
                          </a>
                        </div>
                      </div>
                    )}
                </div>
              )}

              {/* Team Member Quick Resubmit Button inside Revoked Deliverable Tile */}
              {!isAD &&
                (isOwner || isCollab) &&
                !isCompleted &&
                selectedDeliverable.status === "revision_required" && (
                  <div className="flex justify-end border-t border-border pt-4">
                    <Button
                      size="sm"
                      onClick={() => {
                        const target = selectedDeliverable;
                        setSelectedDelivVersionId(null);
                        setOverlayParam({ submission: null });
                        openSubmitTileModal(target);
                      }}
                    >
                      <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                      Resubmit Updated Version
                    </Button>
                  </div>
                )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── DELIVERABLE SUBMIT / RESUBMIT MODAL (Triggered from Submit / Resubmit Tile) ── */}
      <Dialog open={submitModalOpen} onOpenChange={setSubmitModalOpen}>
        <DialogContent overlayClassName="z-[70]" className="z-[70] max-w-lg rounded-3xl">
          <DialogHeader>
            <DialogTitle>
              {isRevision || targetDeliverableId
                ? "Resubmit Work for Review"
                : "Submit Deliverable for Review"}
            </DialogTitle>
            <DialogDescription>
              Attach a video, image, file, or link and submit to the Art Director.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 text-xs">
            {detail.deliverables.length > 0 && (
              <div>
                <label className="mb-1 block font-medium">Deliverable Target</label>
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
              </div>
            )}

            <div>
              <label className="mb-1 block font-medium">Deliverable Title *</label>
              <Input
                value={delivTitle}
                onChange={(e) => setDelivTitle(e.target.value)}
                placeholder="e.g. Hero Ad Reel v1"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium">Upload Deliverable File</label>
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleFileSelect(e.dataTransfer.files, "deliverable");
                }}
                className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-muted/20 p-4 text-center hover:border-[#592CE5]/50"
              >
                {delivPreviewUrl || (delivFileUrl && isImageMediaUrl(delivFileUrl)) ? (
                  <div className="relative mb-2 h-12 w-12 overflow-hidden rounded-xl border border-border bg-muted/50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={delivPreviewUrl || delivFileUrl}
                      alt={delivFileName || "Deliverable preview"}
                      className="h-full w-full object-cover"
                    />
                    {uploadingFile && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                        <Loader2 className="h-4 w-4 animate-spin text-white" />
                      </div>
                    )}
                  </div>
                ) : uploadingFile ? (
                  <Loader2 className="mb-1 h-4 w-4 animate-spin text-[#592CE5]" />
                ) : (
                  <Upload className="mb-1 h-4 w-4 text-muted-foreground" />
                )}
                <span className="font-medium text-foreground">
                  {uploadingFile
                    ? `Uploading ${delivFileName || "file"}...`
                    : delivFileUrl
                      ? `Attached: ${delivFileName || "Deliverable File"}`
                      : "Drag & drop or click to attach video, image, or file"}
                </span>
                <input
                  type="file"
                  className="hidden"
                  disabled={uploadingFile}
                  onChange={(e) => {
                    void handleFileSelect(e.target.files, "deliverable");
                    e.target.value = "";
                  }}
                />
              </label>
            </div>

            <div>
              <label className="mb-1 block font-medium">External URL (Optional)</label>
              <Input
                value={delivExternalUrl}
                onChange={(e) => setDelivExternalUrl(e.target.value)}
                placeholder="https://... (Drive, Figma, deployment...)"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium">Submission Notes</label>
              <Textarea
                rows={3}
                value={delivNotes}
                onChange={(e) => setDelivNotes(e.target.value)}
                placeholder="Summary of changes or submission notes..."
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSubmitModalOpen(false)}
              >
                Cancel
              </Button>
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
                {isRevision || targetDeliverableId ? "Resubmit Work" : "Submit for Review"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── BRAND ASSET / REFERENCE PREVIEW MODAL ── */}
      <Dialog open={Boolean(brandPreviewFile)} onOpenChange={(o) => !o && setBrandPreviewFile(null)}>
        <DialogContent overlayClassName="z-[70]" className="z-[70] max-w-xl rounded-3xl">
          <DialogHeader>
            <DialogTitle>{brandPreviewFile?.name}</DialogTitle>
            <DialogDescription>Client brand or reference file</DialogDescription>
          </DialogHeader>
          {brandPreviewFile && (
            <div className="space-y-4 text-xs">
              {isImageMediaUrl(brandPreviewFile.url, brandPreviewFile.type) ? (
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
      <DeleteDeliverableDialog
        projectId={project.id}
        deliverable={deliverableToDelete}
        onClose={() => setDeliverableToDelete(null)}
        onDeleted={async () => {
          if (selectedDeliverableId && deliverableToDelete?.id === selectedDeliverableId) {
            setSelectedDelivVersionId(null);
            setOverlayParam({ submission: null });
          }
          await refreshDetail();
        }}
      />

      {/* ── FLOATING PER-PROJECT CHATBOT (Portaled above all tile/preview dialogs and fullscreen canvas) ── */}
      {isClientHydrated &&
        createPortal(
          <div
            data-project-chat="true"
            style={{ pointerEvents: "auto" }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto fixed bottom-5 right-5 z-[120] flex flex-col items-end gap-3"
          >
        <AnimatePresence>
          {chatOpen && (
            <motion.div
              key={`project-chat-${project.id}`}
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.96 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              style={{ transformOrigin: "bottom right" }}
              className="flex h-[calc(100vh-7rem)] min-h-[540px] max-h-[820px] w-[calc(100vw-2.5rem)] max-w-[400px] flex-col overflow-hidden rounded-[26px] border border-[#592CE5]/35 bg-surface/95 shadow-2xl shadow-[#3E346F]/25 ring-1 ring-inset ring-white/40 backdrop-blur-2xl dark:border-[#EADFFF]/20 dark:bg-[#171324]/95 dark:shadow-black/70 dark:ring-white/10"
            >
              {/* Chatbot Header */}
              <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-gradient-to-r from-[#3E346F] to-[#554985] px-4 py-3 text-white">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15">
                    <MessageSquare className="h-4 w-4 text-[#D5FA73]" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-heading text-sm font-bold leading-tight">
                      {client?.businessName || project.title}
                    </p>
                    <p className="truncate text-[10px] text-white/80">
                      Project Chat · {detail.comments.length}{" "}
                      {detail.comments.length === 1 ? "message" : "messages"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !chatSoundEnabled;
                      setChatSoundEnabled(next);
                      if (next) playProjectChatTone();
                    }}
                    title={chatSoundEnabled ? "Mute message tone" : "Unmute message tone"}
                    aria-label={chatSoundEnabled ? "Mute message tone" : "Unmute message tone"}
                    className="rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white cursor-pointer"
                  >
                    {chatSoundEnabled ? (
                      <Volume2 className="h-4 w-4 text-[#D5FA73]" />
                    ) : (
                      <VolumeX className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setChatSeenCount(detail.comments.length);
                      setChatOpen(false);
                    }}
                    aria-label="Close project chat"
                    className="rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Message Feed */}
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {detail.comments.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-border bg-muted/40">
                      <MessageSquare className="h-4 w-4 text-[#592CE5] dark:text-[#EADFFF]" />
                    </div>
                    <p className="max-w-[230px] text-xs">
                      Chat for <strong className="font-semibold text-foreground">{client?.businessName || project.title}</strong>. Share notes, updates, or questions anywhere in this project.
                    </p>
                  </div>
                ) : (
                  detail.comments.map((c) => {
                    const mine = c.authorId === currentUser.id;
                    const canDelete = mine || isAD;
                    const sender = profileMap.get(c.authorId);
                    const senderName = sender?.fullName ?? "Member";
                    const isEditing = editingCommentId === c.id;
                    const isBusyComment = busyCommentId === c.id;
                    const isCopied = copiedCommentId === c.id;
                    return (
                      <div
                        key={c.id}
                        className={cn(
                          "group relative flex flex-col gap-1",
                          mine ? "items-end" : "items-start"
                        )}
                      >
                        <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                          {!mine && (
                            <span className="font-semibold text-foreground">
                              {senderName}
                            </span>
                          )}
                          <span>{formatRelativeTime(c.createdAt)}</span>
                          {mine && (
                            <span className="font-semibold text-foreground">You</span>
                          )}
                        </div>

                        <div
                          className={cn(
                            "flex max-w-full items-center gap-1.5",
                            mine ? "flex-row-reverse" : "flex-row"
                          )}
                        >
                          {isEditing ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                void handleSaveEditComment(c.id);
                              }}
                              className="flex w-[260px] flex-col gap-1.5 rounded-2xl border border-[#592CE5]/40 bg-surface p-2 shadow-sm dark:bg-[#1E1930]"
                            >
                              <Input
                                autoFocus
                                value={editingCommentText}
                                onChange={(e) => setEditingCommentText(e.target.value)}
                                className="h-8 text-xs"
                                placeholder="Edit message..."
                              />
                              <div className="flex justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCommentId(null);
                                    setEditingCommentText("");
                                  }}
                                  className="cursor-pointer rounded-lg px-2 py-1 text-[10px] font-medium text-muted-foreground hover:bg-muted"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  disabled={isBusyComment || !editingCommentText.trim()}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#592CE5] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#4921C4] disabled:opacity-50"
                                >
                                  {isBusyComment ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Check className="h-3 w-3" />
                                  )}
                                  Save
                                </button>
                              </div>
                            </form>
                          ) : (
                            <div
                              className={cn(
                                "max-w-[82%] break-words rounded-2xl px-3.5 py-2 text-xs leading-relaxed shadow-2xs",
                                mine
                                  ? "rounded-tr-xs bg-[#3E346F] text-white"
                                  : "rounded-tl-xs border border-border bg-muted/45 text-foreground"
                              )}
                            >
                              {c.body}
                            </div>
                          )}

                          {/* Hover-Only Chat Actions: Copy, Edit, Delete */}
                          {!isEditing && (
                            <div className="pointer-events-none flex shrink-0 items-center gap-0.5 rounded-full border border-border/80 bg-surface/95 p-0.5 opacity-0 shadow-sm backdrop-blur-md transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 dark:border-white/15 dark:bg-[#1E1930]/95">
                              <button
                                type="button"
                                onClick={() => void handleCopyComment(c.id, c.body)}
                                title="Copy message"
                                aria-label="Copy message"
                                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                              >
                                {isCopied ? (
                                  <Check className="h-3 w-3 text-emerald-500" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                              {mine && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCommentId(c.id);
                                    setEditingCommentText(c.body);
                                  }}
                                  title="Edit message"
                                  aria-label="Edit message"
                                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[#592CE5]/12 hover:text-[#592CE5] dark:hover:text-[#EADFFF]"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  disabled={isBusyComment}
                                  onClick={() => void handleDeleteComment(c.id)}
                                  title="Delete message"
                                  aria-label="Delete message"
                                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-rose-500/12 hover:text-rose-500 disabled:opacity-50"
                                >
                                  {isBusyComment ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-3 w-3" />
                                  )}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Compose Bar */}
              <form
                onSubmit={handleAddComment}
                className="flex items-center gap-2 border-t border-border/70 bg-surface/80 p-3 backdrop-blur-md dark:bg-[#141020]/80"
              >
                <Input
                  autoFocus
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Write a message..."
                  className="h-9 rounded-full"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={chatSending || !commentBody.trim()}
                  className="h-9 rounded-full px-3.5"
                >
                  {chatSending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                </Button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Circular Floating Speech-Bubble Chat Launcher */}
        <motion.button
          type="button"
          animate={
            prefersReducedMotion || chatOpen
              ? { y: 0, rotate: 0 }
              : { y: [0, -7, 0], rotate: [0, -2.5, 2, 0] }
          }
          transition={
            prefersReducedMotion || chatOpen
              ? { duration: 0.2 }
              : { duration: 3.4, repeat: Infinity, ease: "easeInOut" }
          }
          whileHover={prefersReducedMotion ? undefined : { scale: 1.08, y: -4 }}
          whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
          onClick={() => {
            setChatSeenCount(detail.comments.length);
            const nextOpen = !chatOpen;
            if (nextOpen) {
              window.dispatchEvent(new CustomEvent("datastudio:chat-opened"));
            }
            setChatOpen(nextOpen);
          }}
          title={chatOpen ? "Close Project Chat" : `Project Chat (${detail.comments.length})`}
          aria-expanded={chatOpen}
          aria-label={chatOpen ? "Close project chat" : "Open project chat"}
          className="group relative flex h-14 w-14 cursor-pointer items-center justify-center rounded-full border border-[#5CD1AE]/40 bg-[#161B26] text-white shadow-[0_18px_38px_-6px_rgba(92,209,174,0.42),0_12px_24px_-6px_rgba(11,16,26,0.68)] ring-1 ring-inset ring-white/15 transition-shadow duration-300 hover:border-[#5CD1AE]/80 hover:shadow-[0_22px_46px_-6px_rgba(92,209,174,0.6)]"
        >
          {/* Ambient Mint Halo */}
          <span
            aria-hidden
            className="pointer-events-none absolute -inset-1.5 -z-10 rounded-full bg-[#5CD1AE]/30 opacity-65 blur-lg transition-opacity duration-300 group-hover:opacity-100"
          />

          {chatOpen ? (
            <X className="h-5 w-5 text-[#5CD1AE]" />
          ) : (
            /* Custom Tilted Mint Speech-Bubble Emblem matching reference */
            <svg
              viewBox="0 0 40 36"
              className="h-8 w-8 drop-shadow-[2px_3px_0px_rgba(9,13,22,0.55)] transition-transform duration-300 group-hover:scale-105"
              fill="none"
              aria-hidden
            >
              <g transform="rotate(4 20 18)">
                <path
                  d="M6.5 11.5C6.5 7.91 9.41 5 13 5H27C30.59 5 33.5 7.91 33.5 11.5V20.5C33.5 24.09 30.59 27 27 27H14.5L9 31.5V26.4C7.49 25.3 6.5 23.51 6.5 21.5V11.5Z"
                  fill="#5CD1AE"
                />
                <circle cx="15" cy="16" r="1.75" fill="#161B26" />
                <circle cx="20" cy="16" r="1.75" fill="#161B26" />
                <circle cx="25" cy="16" r="1.75" fill="#161B26" />
              </g>
            </svg>
          )}

          {/* Unread / Total Count Badge */}
          {!chatOpen && (unreadChatCount > 0 || detail.comments.length > 0) && (
            <span
              className={cn(
                "absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#161B26] px-1 text-[10px] font-extrabold tabular-nums shadow-sm",
                unreadChatCount > 0
                  ? "bg-[#5CD1AE] text-[#0E1621] animate-pulse"
                  : "bg-white text-[#161B26]"
              )}
            >
              {unreadChatCount > 0 ? unreadChatCount : detail.comments.length}
            </span>
          )}
        </motion.button>
      </div>,
          document.body
        )}
    </AppShell>
  );
}
