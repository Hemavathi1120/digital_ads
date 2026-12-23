"use client";

import React, { useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowRight,
  Plus,
  Search,
  Upload,
  History,
  CheckCircle2,
  FileText,
  Sparkles,
  Image as ImageIcon,
  FolderKanban,
  Briefcase,
  Trash2,
  CalendarClock,
  Loader2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ProjectTileCard } from "@/components/projects/ProjectTileCard";
import {
  DeleteClientDialog,
  DeleteProjectDialog,
  TileDeleteButton,
} from "@/components/projects/DeleteProjectDialog";
import {
  PreferredTrackBadges,
  PreferredTrackPicker,
} from "@/components/projects/PreferredTrackPicker";
import { RoleAssignmentGallery } from "@/components/art-director/RoleAssignmentClient";
import {
  VerticalTile,
  TILE_STAGGER_CONTAINER,
  TILE_STAGGER_ITEM,
  LIVING_SPRING,
} from "@/components/tiles/VerticalTile";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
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
import { cn, generateClientId, getDeadlineMeta, isImageMediaUrl } from "@/lib/utils";
import {
  AssetItem,
  ClientFileRef,
  ClientPublicationStatus,
  DepartmentKey,
  EnrichedClient,
  EnrichedProject,
  ProjectPriority,
  PromptRecord,
  WorkspaceSnapshot,
} from "@/types/domain";

type ProjectFilter =
  | "all"
  | "draft"
  | "available"
  | "in_progress"
  | "under_review"
  | "revision_required"
  | "completed";

const FILTERS: Array<{ key: ProjectFilter; label: string }> = [
  { key: "all", label: "All Projects" },
  { key: "draft", label: "Drafts" },
  { key: "available", label: "Available" },
  { key: "in_progress", label: "In Progress" },
  { key: "under_review", label: "Under Review" },
  { key: "revision_required", label: "Revision Required" },
  { key: "completed", label: "Completed" },
];

export function ArtDirectorProjectsClient({
  initial,
  initialView = "projects",
}: {
  initial: WorkspaceSnapshot;
  initialView?: "projects" | "users";
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useAppContext();
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, projects, clients, profiles, invitations, notifications, activityLogs } = snapshot;

  const viewParam = searchParams.get("view");
  const activeView: "projects" | "users" =
    viewParam === "users"
      ? "users"
      : viewParam === "projects"
      ? "projects"
      : searchParams.toString() === ""
      ? "projects"
      : initialView;

  const pushedUsersRef = useRef(false);
  const pushedClientRef = useRef(false);

  function navigateView(next: "projects" | "users") {
    if (next === activeView) return;
    if (next === "users") {
      pushedUsersRef.current = true;
      router.push("/art-director?view=users", { scroll: false });
      return;
    }
    if (pushedUsersRef.current) {
      pushedUsersRef.current = false;
      router.back();
      return;
    }
    router.replace("/art-director", { scroll: false });
  }

  const selectedClientId = activeView === "projects" ? searchParams.get("client") : null;
  const selectedClient = clients.find((c) => c.id === selectedClientId) ?? null;

  function selectClientTab(clientId: string | null) {
    if (clientId === selectedClientId) return;
    if (clientId) {
      pushedClientRef.current = true;
      router.push(`/art-director?client=${encodeURIComponent(clientId)}`, { scroll: false });
      return;
    }
    if (pushedClientRef.current) {
      pushedClientRef.current = false;
      router.back();
      return;
    }
    router.replace("/art-director", { scroll: false });
  }
  const [filter, setFilter] = useState<ProjectFilter>("all");
  const [sortByDeadline, setSortByDeadline] = useState(true);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<EnrichedProject | null>(null);
  const [clientToDelete, setClientToDelete] = useState<EnrichedClient | null>(null);
  const [createMode, setCreateMode] = useState<"new" | "repeat">("new");
  const [submitting, setSubmitting] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const uploading = uploadingCount > 0;
  const [pendingClientLogoPreview, setPendingClientLogoPreview] = useState<string | null>(null);
  const [pendingLogoPreview, setPendingLogoPreview] = useState<string | null>(null);
  const [pendingBrandPreviews, setPendingBrandPreviews] = useState<
    Array<{ id: string; name: string; previewUrl: string; isImage: boolean }>
  >([]);
  const [pendingRefPreviews, setPendingRefPreviews] = useState<
    Array<{ id: string; name: string; previewUrl: string; isImage: boolean }>
  >([]);

  // New Client & Project fields
  const [businessName, setBusinessName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [website, setWebsite] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [brandAssets, setBrandAssets] = useState<ClientFileRef[]>([]);
  const [referenceFiles, setReferenceFiles] = useState<ClientFileRef[]>([]);
  const [requirements, setRequirements] = useState("");
  const [additionalInstructions, setAdditionalInstructions] = useState("");
  const [priority, setPriority] = useState<ProjectPriority>("medium");
  const [deadline, setDeadline] = useState("");
  const [preferredDepartments, setPreferredDepartments] = useState<DepartmentKey[]>([]);

  // Returning Client / Repeat Campaign fields
  const [repeatClientId, setRepeatClientId] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyCampaigns, setHistoryCampaigns] = useState<EnrichedProject[]>([]);
  const [historyAssets, setHistoryAssets] = useState<AssetItem[]>([]);
  const [historyPrompts, setHistoryPrompts] = useState<PromptRecord[]>([]);
  const [sourceProjectId, setSourceProjectId] = useState("");
  const [repeatTitle, setRepeatTitle] = useState("");
  const [repeatRequirements, setRepeatRequirements] = useState("");
  const [repeatInstructions, setRepeatInstructions] = useState("");
  const [repeatDeadline, setRepeatDeadline] = useState("");
  const [repeatFeedbackSummary, setRepeatFeedbackSummary] = useState("");
  const [reusedAssetIds, setReusedAssetIds] = useState<string[]>([]);
  const [reusedPromptIds, setReusedPromptIds] = useState<string[]>([]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = projects.filter((p) => {
      if (selectedClientId && p.clientId !== selectedClientId) {
        return false;
      }
      const brand = (p.client?.businessName || p.title).toLowerCase();
      const owner = (p.owner?.fullName || p.ownerNameFallback || "").toLowerCase();
      if (q && !brand.includes(q) && !owner.includes(q) && !p.title.toLowerCase().includes(q)) {
        return false;
      }
      if (filter === "draft") return p.publicationStatus === "draft";
      if (filter === "available") return p.publicationStatus === "published" && !p.ownerId && p.status === "available";
      if (filter === "in_progress") {
        return p.publicationStatus === "published" && (p.status === "claimed" || p.status === "in_progress");
      }
      if (filter === "under_review") {
        return p.status === "submitted" || p.status === "art_director_review" || p.status === "internally_approved";
      }
      if (filter === "revision_required") return p.status === "revision_required";
      if (filter === "completed") return p.status === "completed";
      return true;
    });
    if (!sortByDeadline) return list;
    return [...list].sort((a, b) => {
      const aDone = a.status === "completed" || a.status === "internally_approved";
      const bDone = b.status === "completed" || b.status === "internally_approved";
      const aMeta = getDeadlineMeta(a.deadline ?? a.client?.deadline, aDone);
      const bMeta = getDeadlineMeta(b.deadline ?? b.client?.deadline, bDone);
      const aRank = aMeta ? aMeta.urgencyRank : aDone ? 200_000 : 50_000;
      const bRank = bMeta ? bMeta.urgencyRank : bDone ? 200_000 : 50_000;
      if (aRank !== bRank) return aRank - bRank;
      return b.lastActivityAt.localeCompare(a.lastActivityAt);
    });
  }, [projects, search, filter, selectedClientId, sortByDeadline]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      const clientProjs = projects.filter((p) => p.clientId === c.id);
      const matchesFilter =
        filter === "all" ||
        clientProjs.some((p) => {
          if (filter === "draft") return p.publicationStatus === "draft";
          if (filter === "available") return p.publicationStatus === "published" && !p.ownerId && p.status === "available";
          if (filter === "in_progress") {
            return p.publicationStatus === "published" && (p.status === "claimed" || p.status === "in_progress");
          }
          if (filter === "under_review") {
            return p.status === "submitted" || p.status === "art_director_review" || p.status === "internally_approved";
          }
          if (filter === "revision_required") return p.status === "revision_required";
          if (filter === "completed") return p.status === "completed";
          return true;
        });
      if (!matchesFilter) return false;
      if (!q) return true;
      return (
        c.businessName.toLowerCase().includes(q) ||
        c.contactPerson.toLowerCase().includes(q) ||
        clientProjs.some(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            (p.owner?.fullName || p.ownerNameFallback || "").toLowerCase().includes(q)
        )
      );
    });
  }, [clients, projects, search, filter]);

  async function uploadFile(file: File, target: "logo" | "brand" | "reference") {
    const isImg = isImageMediaUrl(null, file.type) || isImageMediaUrl(file.name);
    const localUrl = isImg ? URL.createObjectURL(file) : "";
    const pendingId = generateClientId();
    if (target === "logo" && localUrl) {
      setPendingLogoPreview(localUrl);
    } else if (target === "brand") {
      setPendingBrandPreviews((prev) => [
        ...prev,
        { id: pendingId, name: file.name, previewUrl: localUrl, isImage: isImg },
      ]);
    } else if (target === "reference") {
      setPendingRefPreviews((prev) => [
        ...prev,
        { id: pendingId, name: file.name, previewUrl: localUrl, isImage: isImg },
      ]);
    }
    setUploadingCount((c) => c + 1);
    try {
      const data = await uploadWorkspaceFile(file, "brand-assets");
      const ref: ClientFileRef = {
        id: generateClientId(),
        name: file.name,
        url: data.url,
        type: data.mimeType ?? file.type ?? "application/octet-stream",
        size: data.size ?? file.size,
      };
      if (target === "logo") {
        setLogoUrl(data.url);
      } else if (target === "brand") {
        setBrandAssets((prev) => [...prev, ref]);
      } else {
        setReferenceFiles((prev) => [...prev, ref]);
      }
      toast({ title: "Uploaded", description: `${file.name} attached.`, variant: "success" });
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Unable to upload file",
        variant: "error",
      });
    } finally {
      if (target === "logo") {
        setPendingLogoPreview(null);
      } else if (target === "brand") {
        setPendingBrandPreviews((prev) => prev.filter((item) => item.id !== pendingId));
      } else {
        setPendingRefPreviews((prev) => prev.filter((item) => item.id !== pendingId));
      }
      if (localUrl) URL.revokeObjectURL(localUrl);
      setUploadingCount((c) => Math.max(0, c - 1));
    }
  }

  async function updateClientProfilePicture(clientId: string, file: File | null) {
    const isImg = Boolean(file && (isImageMediaUrl(null, file.type) || isImageMediaUrl(file.name)));
    const localUrl = file && isImg ? URL.createObjectURL(file) : null;
    if (localUrl) setPendingClientLogoPreview(localUrl);
    setUploadingCount((c) => c + 1);
    try {
      let nextLogoUrl: string | null = null;
      if (file) {
        const uploaded = await uploadWorkspaceFile(file, "brand-assets");
        nextLogoUrl = uploaded.url;
      }

      const res = await fetch("/api/clients", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: clientId, logoUrl: nextLogoUrl }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({
          title: "Update failed",
          description: data.error ?? "Unable to save client profile picture",
          variant: "error",
        });
        return;
      }
      toast({
        title: nextLogoUrl ? "Client Profile Picture Updated" : "Profile Picture Removed",
        variant: "success",
      });
      await refresh();
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Unable to upload profile picture",
        variant: "error",
      });
    } finally {
      setPendingClientLogoPreview(null);
      if (localUrl) URL.revokeObjectURL(localUrl);
      setUploadingCount((c) => Math.max(0, c - 1));
    }
  }

  function resetModal() {
    setPendingLogoPreview(null);
    setPendingBrandPreviews([]);
    setPendingRefPreviews([]);
    setBusinessName("");
    setContactPerson("");
    setEmail("");
    setPhone("");
    setAddress("");
    setWebsite("");
    setLogoUrl(null);
    setBrandAssets([]);
    setReferenceFiles([]);
    setRequirements("");
    setAdditionalInstructions("");
    setPriority("medium");
    setDeadline("");
    setPreferredDepartments([]);
    setRepeatClientId("");
    setHistoryCampaigns([]);
    setHistoryAssets([]);
    setHistoryPrompts([]);
    setSourceProjectId("");
    setRepeatTitle("");
    setRepeatRequirements("");
    setRepeatInstructions("");
    setRepeatDeadline("");
    setRepeatFeedbackSummary("");
    setReusedAssetIds([]);
    setReusedPromptIds([]);
  }

  async function handleSelectRepeatClient(clientId: string) {
    setRepeatClientId(clientId);
    setSourceProjectId("");
    setReusedAssetIds([]);
    setReusedPromptIds([]);
    setRepeatRequirements("");
    setRepeatInstructions("");
    setRepeatFeedbackSummary("");
    if (!clientId) return;

    setHistoryLoading(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/history`, { cache: "no-store" });
      const data = (await res.json()) as {
        campaigns?: EnrichedProject[];
        assets?: AssetItem[];
        prompts?: PromptRecord[];
      };
      const camps = data.campaigns ?? [];
      setHistoryCampaigns(camps);
      setHistoryAssets(data.assets ?? []);
      setHistoryPrompts(data.prompts ?? []);

      const targetClient = clients.find((c) => c.id === clientId);
      setRepeatTitle(
        targetClient
          ? `${targetClient.businessName} — Campaign #${camps.length + 1}`
          : `Campaign #${camps.length + 1}`
      );
    } finally {
      setHistoryLoading(false);
    }
  }

  async function submitNewProject(pubStatus: ClientPublicationStatus) {
    if (!businessName.trim() || !contactPerson.trim() || !email.trim()) {
      toast({
        title: "Missing details",
        description: "Brand name, contact person, and email are required.",
        variant: "warning",
      });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName,
          contactPerson,
          email,
          phone,
          address,
          website: website || null,
          logoUrl,
          brandAssets,
          referenceFiles,
          requirements: requirements || `${businessName} digital deliverables brief`,
          additionalInstructions,
          deadline: deadline || null,
          priority,
          publicationStatus: pubStatus,
          assignedMemberIds: [],
          preferredDepartments,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Save failed", description: data.error ?? "Unable to save project", variant: "error" });
        return;
      }
      toast({
        title: pubStatus === "published" ? "Project Published" : "Draft Saved",
        description:
          pubStatus === "published"
            ? `${businessName} is now visible to all approved team members.`
            : `${businessName} saved privately as an Art Director draft.`,
        variant: "success",
      });
      resetModal();
      setModalOpen(false);
      await refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitRepeatCampaign(pubStatus: ClientPublicationStatus) {
    if (!repeatClientId || !repeatRequirements.trim()) {
      toast({
        title: "Missing product requirements",
        description: "Choose a client brand and describe what needs to be built.",
        variant: "warning",
      });
      return;
    }
    setSubmitting(true);
    try {
      const targetClient = clients.find((c) => c.id === repeatClientId);
      const res = await fetch("/api/campaigns/repeat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: repeatClientId,
          sourceProjectId: sourceProjectId || null,
          title: repeatTitle,
          requirements: repeatRequirements,
          additionalInstructions: repeatInstructions,
          deadline: repeatDeadline || null,
          priority,
          publicationStatus: pubStatus,
          preferredDepartments,
          reusedContext: {
            sourceCampaignTitle: sourceProjectId
              ? historyCampaigns.find((c) => c.id === sourceProjectId)?.title ?? undefined
              : undefined,
            reusedAssetIds,
            reusedPromptIds,
            reusedFeedbackSummary: repeatFeedbackSummary || undefined,
          },
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Failed", description: data.error ?? "Unable to create campaign", variant: "error" });
        return;
      }
      toast({
        title: pubStatus === "published" ? "Project Published" : "Draft Saved",
        description:
          pubStatus === "published"
            ? `${targetClient?.businessName ?? "Project"} published with static business details for Team Members.`
            : "Campaign saved privately as an Art Director draft.",
        variant: "success",
      });
      resetModal();
      setModalOpen(false);
      await refresh();
    } finally {
      setSubmitting(false);
    }
  }

  const sourceAssets = historyAssets.filter((a) => !sourceProjectId || a.projectId === sourceProjectId);
  const sourcePrompts = historyPrompts.filter((p) => !sourceProjectId || p.projectId === sourceProjectId);

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refresh}
      onBack={
        activeView === "projects" && selectedClient
          ? () => selectClientTab(null)
          : activeView === "users"
          ? () => navigateView("projects")
          : undefined
      }
      backLabel={activeView === "projects" && selectedClient ? "Clients" : "Projects"}
    >
      <AnimatePresence mode="wait">
        {activeView === "projects" ? (
          <motion.div
            key="ad-projects"
            layoutId="living-ad-projects"
            transition={LIVING_SPRING}
            className="space-y-6"
          >
            {/* Full Hero Create Project Tile */}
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
                src={selectedClient?.logoUrl || "/images/tile-projects.jpg"}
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
                    {selectedClient?.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={selectedClient.logoUrl}
                        alt={selectedClient.businessName}
                        className="h-14 w-14 shrink-0 rounded-2xl border border-border object-cover shadow-sm"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#592CE5]/40 bg-[#592CE5]/15 text-[#592CE5] shadow-sm backdrop-blur-md dark:text-[#EADFFF]">
                        {selectedClient ? (
                          <Briefcase className="h-7 w-7" />
                        ) : (
                          <FolderKanban className="h-7 w-7" />
                        )}
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <div className="inline-flex items-center gap-2 rounded-full border border-[#592CE5]/30 bg-[#592CE5]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#3E346F] dark:text-[#EADFFF]">
                        {selectedClient ? (
                          <>
                            <span>Client Projects</span>
                            <span>·</span>
                            <span>{filteredProjects.length} Projects</span>
                          </>
                        ) : (
                          <>
                            <span>Clients Studio</span>
                            <span>·</span>
                            <span>{clients.length} Clients</span>
                          </>
                        )}
                      </div>
                      <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                        {selectedClient ? selectedClient.businessName : "Create Project"}
                      </h1>
                      <p className="max-w-xl text-xs text-muted-foreground sm:text-sm">
                        {selectedClient
                          ? `${selectedClient.contactPerson} · Select any project tile below to open its workspace or launch a new campaign.`
                          : "Select a client tile below to view its projects, or create a brand-new client project brief."}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {selectedClient ? (
                      <>
                        <Button
                          type="button"
                          size="lg"
                          onClick={() => {
                            setCreateMode("repeat");
                            setModalOpen(true);
                            void handleSelectRepeatClient(selectedClient.id);
                          }}
                          className="rounded-full px-6 shadow-md shadow-[#3E346F]/20"
                        >
                          <Plus className="mr-2 h-4 w-4" />
                          New Campaign for {selectedClient.businessName}
                        </Button>
                        <Button
                          type="button"
                          size="lg"
                          variant="outline"
                          onClick={() => setClientToDelete(selectedClient)}
                          className="rounded-full px-4 hover:border-rose-400/50 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                          title={`Delete ${selectedClient.businessName}`}
                        >
                          <Trash2 className="mr-1.5 h-4 w-4" />
                          Delete Client
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          type="button"
                          size="lg"
                          onClick={() => {
                            setCreateMode("new");
                            setModalOpen(true);
                          }}
                          className="rounded-full px-6 shadow-md shadow-[#3E346F]/20"
                        >
                          <Plus className="mr-2 h-4 w-4" />
                          Create New Project
                        </Button>
                        <Button
                          type="button"
                          size="lg"
                          variant="outline"
                          onClick={() => {
                            setCreateMode("repeat");
                            setModalOpen(true);
                          }}
                          className="rounded-full bg-surface/80 px-5 backdrop-blur-md"
                        >
                          <History className="mr-2 h-4 w-4" />
                          Returning Client
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </motion.section>

            {/* Standalone Filter & Search Bar (separate from Hero Header) */}
            <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-surface/88 p-3 shadow-xs ring-1 ring-inset ring-white/40 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between dark:bg-[#171324]/88 dark:ring-white/6">
              <div className="flex flex-wrap items-center gap-1.5">
                {FILTERS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setFilter(f.key)}
                    className={cn(
                      "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all cursor-pointer",
                      filter === f.key
                        ? "border-[#3E346F] bg-gradient-to-b from-[#4B3E87] to-[#3E346F] text-white shadow-xs"
                        : "border-border/75 bg-surface/75 text-muted-foreground hover:border-[#592CE5]/30 hover:bg-muted hover:text-foreground dark:bg-[#1F1A30]/75"
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedClient && (
                  <button
                    type="button"
                    onClick={() => setSortByDeadline((v) => !v)}
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-all cursor-pointer",
                      sortByDeadline
                        ? "border-[#592CE5]/45 bg-[#EADFFF]/85 text-[#3E346F] dark:border-[#EADFFF]/30 dark:bg-[#3E346F]/65 dark:text-[#EADFFF]"
                        : "border-border/80 bg-surface/90 text-muted-foreground hover:text-foreground"
                    )}
                    title="Sort projects by soonest deadline"
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    <span>{sortByDeadline ? "Deadline Priority" : "Recent First"}</span>
                  </button>
                )}
                <div className="group relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground transition-colors group-focus-within:text-[#592CE5] dark:group-focus-within:text-[#EADFFF]" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={selectedClient ? "Search project or owner..." : "Search client or project..."}
                    className="h-9 rounded-full bg-surface/90 pl-9"
                  />
                </div>
              </div>
            </div>

            {/* Pattern: Clients Grid -> Click Client -> Static Business Details + Client's Projects Grid */}
            {selectedClient && (
              <div className="rounded-[24px] border border-border/85 bg-surface/85 p-5 shadow-sm ring-1 ring-inset ring-white/40 backdrop-blur-xl dark:bg-[#171324]/85 dark:ring-white/6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
                  <div className="flex items-center gap-3">
                    {pendingClientLogoPreview || selectedClient.logoUrl ? (
                      <div className="relative h-11 w-11 shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={pendingClientLogoPreview || selectedClient.logoUrl || ""}
                          alt={selectedClient.businessName}
                          className="h-11 w-11 rounded-2xl border border-border object-cover shadow-2xs"
                        />
                        {pendingClientLogoPreview && (
                          <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/45">
                            <Loader2 className="h-4 w-4 animate-spin text-white" />
                          </div>
                        )}
                      </div>
                    ) : (
                      <Avatar name={selectedClient.businessName} size="md" />
                    )}
                    <div>
                      <h2 className="font-heading text-sm font-bold text-foreground">
                        Static Business Details — {selectedClient.businessName}
                      </h2>
                      <p className="text-[11px] text-muted-foreground">
                        Stored once per client and attached automatically whenever a new campaign is published.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface/90 px-3 text-xs font-medium text-foreground shadow-2xs transition-colors hover:border-[#592CE5]/40 hover:bg-muted">
                      <Upload className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#EADFFF]" />
                      <span>
                        {uploading
                          ? "Uploading..."
                          : selectedClient.logoUrl
                          ? "Change Profile Picture"
                          : "Upload Profile Picture"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploading}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void updateClientProfilePicture(selectedClient.id, f);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {selectedClient.logoUrl && (
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => void updateClientProfilePicture(selectedClient.id, null)}
                        className="inline-flex h-8 items-center rounded-full border border-border/80 px-2.5 text-[11px] font-medium text-rose-600 transition-colors hover:border-rose-400/50 hover:bg-rose-500/10 dark:text-rose-400 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                    <Badge variant="neutral">Static Client Profile</Badge>
                  </div>
                </div>
                <div className="mt-3.5 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2 lg:grid-cols-5">
                  <div className="rounded-xl border border-border/60 bg-muted/30 px-3 py-2">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Contact Person</span>
                    <p className="mt-0.5 font-semibold text-foreground truncate">{selectedClient.contactPerson}</p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-muted/30 px-3 py-2">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Email</span>
                    <p className="mt-0.5 font-semibold text-foreground truncate">{selectedClient.email}</p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-muted/30 px-3 py-2">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Phone</span>
                    <p className="mt-0.5 font-semibold text-foreground truncate">{selectedClient.phone || "—"}</p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-muted/30 px-3 py-2">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Address</span>
                    <p className="mt-0.5 font-semibold text-foreground truncate">{selectedClient.address || "—"}</p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-muted/30 px-3 py-2">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Website &amp; Assets</span>
                    <p className="mt-0.5 font-semibold text-foreground truncate">
                      {selectedClient.website ? selectedClient.website : `${selectedClient.brandAssets.length} Brand Assets`}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {!selectedClient ? (
              filteredClients.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-border bg-surface/50 p-10 text-center">
                  <p className="font-heading text-base font-semibold text-foreground">
                    No clients match this filter
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Use Create New Project above or adjust your filter selection.
                  </p>
                </div>
              ) : (
                <motion.div
                  key="ad-clients-grid"
                  variants={TILE_STAGGER_CONTAINER}
                  initial="hidden"
                  animate="show"
                  className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
                >
                  {filteredClients.map((c) => {
                    const clientProjs = projects.filter((p) => p.clientId === c.id);
                    const completedCount = clientProjs.filter((p) => p.status === "completed").length;
                    const hasRevision = clientProjs.some((p) => p.status === "revision_required");
                    const isDraft = c.publicationStatus === "draft";
                    const accent =
                      clientProjs.length > 0 && completedCount === clientProjs.length
                        ? "lime"
                        : hasRevision
                        ? "amber"
                        : isDraft
                        ? "neutral"
                        : "indigo";

                    const clientDeptKeys = clientProjs.flatMap((p) =>
                      p.departments.map((d) => d.departmentKey)
                    );

                    return (
                      <motion.div key={c.id} variants={TILE_STAGGER_ITEM}>
                        <VerticalTile
                          layoutId={`client-tile-${c.id}`}
                          onClick={() => selectClientTab(c.id)}
                          accent={accent}
                          backgroundImage={c.logoUrl || "/images/tile-brand.jpg"}
                          ariaLabel={`Open ${c.businessName} projects`}
                          topLeft={
                            <TileDeleteButton
                              ariaLabel={`Delete ${c.businessName} client`}
                              onClick={() => setClientToDelete(c)}
                            />
                          }
                          topRight={
                            <Badge variant={accent === "lime" ? "lime" : accent === "amber" ? "amber" : "indigo"} className="backdrop-blur-md">
                              {clientProjs.length} {clientProjs.length === 1 ? "Project" : "Projects"}
                            </Badge>
                          }
                          visual={
                            c.logoUrl ? (
                              <div className="h-full w-full" aria-hidden />
                            ) : (
                              <Avatar
                                name={c.businessName}
                                size="lg"
                                className="h-16 w-16 shadow-md transition-transform duration-300 group-hover:scale-105"
                              />
                            )
                          }
                          footer={
                            <div className="space-y-1.5">
                              {clientDeptKeys.length > 0 && (
                                <PreferredTrackBadges departmentKeys={clientDeptKeys} />
                              )}
                              <div className="flex items-baseline justify-between gap-2">
                                <h3 className="font-heading text-base font-bold tracking-tight text-foreground line-clamp-1">
                                  {c.businessName}
                                </h3>
                                <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
                                  {isDraft ? "Draft" : `${completedCount}/${clientProjs.length}`}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                <span className="truncate">{c.contactPerson}</span>
                                <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-foreground" />
                              </div>
                            </div>
                          }
                        />
                      </motion.div>
                    );
                  })}
                </motion.div>
              )
            ) : filteredProjects.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-border bg-surface/50 p-10 text-center">
                <p className="font-heading text-base font-semibold text-foreground">
                  No projects under {selectedClient.businessName} match this filter
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Adjust the status filter or launch a new campaign for this client above.
                </p>
              </div>
            ) : (
              <motion.div
                key={`client-projects-${selectedClient.id}`}
                layoutId={`client-tile-${selectedClient.id}`}
                variants={TILE_STAGGER_CONTAINER}
                initial="hidden"
                animate="show"
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
              >
                {filteredProjects.map((project) => (
                  <ProjectTileCard
                    key={project.id}
                    project={project}
                    currentUserId={currentUser.id}
                    onDelete={setProjectToDelete}
                  />
                ))}
              </motion.div>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="ad-users"
            layoutId="living-ad-users"
            transition={LIVING_SPRING}
          >
            <RoleAssignmentGallery
              currentUser={currentUser}
              profiles={profiles}
              invitations={invitations}
              projects={projects}
              activityLogs={activityLogs}
              refresh={refresh}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create Project Modal (supports New Client Brief + Product-Only Existing Brand Campaigns) */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto rounded-3xl">
          <DialogHeader>
            <DialogTitle>
              {createMode === "repeat" && selectedClient
                ? `New Project for ${selectedClient.businessName}`
                : "Create Project"}
            </DialogTitle>
            <DialogDescription>
              {createMode === "repeat" && selectedClient
                ? "Business details stay fixed from the client profile. Enter only the product requirements for this project."
                : "Create a fresh client brief or launch a new campaign under an existing brand."}
            </DialogDescription>
          </DialogHeader>

          {!(createMode === "repeat" && selectedClient) && (
            <div className="mb-4 flex gap-2 border-b border-border pb-3">
              <button
                type="button"
                onClick={() => setCreateMode("new")}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors",
                  createMode === "new"
                    ? "bg-[#3E346F] text-white"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                )}
              >
                <Plus className="h-3.5 w-3.5" />
                New Client Brief
              </button>
              <button
                type="button"
                onClick={() => setCreateMode("repeat")}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors",
                  createMode === "repeat"
                    ? "bg-[#3E346F] text-white"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                )}
              >
                <History className="h-3.5 w-3.5" />
                Existing Brand Campaign
              </button>
            </div>
          )}

          {createMode === "new" ? (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                {/* Left Column: Brand Details */}
                <div className="space-y-3.5 rounded-2xl border border-border bg-muted/20 p-4">
                  <div className="border-b border-border/60 pb-2">
                    <h3 className="font-heading text-sm font-semibold text-foreground">
                      Brand Details
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Client identity, contact info, and brand files
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-medium">Brand / Business Name *</label>
                      <Input
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder="Aura Botanics"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Contact Person *</label>
                      <Input
                        value={contactPerson}
                        onChange={(e) => setContactPerson(e.target.value)}
                        placeholder="Ananya Verma"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Client Email *</label>
                      <Input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="client@brand.com"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Phone Number</label>
                      <Input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98..."
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Business Address</label>
                      <Input
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Bengaluru, India"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Website (Optional)</label>
                      <Input
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                        placeholder="https://..."
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-border bg-surface/60 p-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {pendingLogoPreview || logoUrl ? (
                          <div className="relative h-10 w-10 shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={pendingLogoPreview || logoUrl || ""}
                              alt={businessName || "Client Profile"}
                              className="h-10 w-10 rounded-xl border border-border object-cover"
                            />
                            {pendingLogoPreview && (
                              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/45">
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                              </div>
                            )}
                          </div>
                        ) : (
                          <Avatar name={businessName || "Client"} size="sm" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            Client Profile Picture
                          </p>
                          <p className="truncate text-[10px] text-muted-foreground">
                            {pendingLogoPreview
                              ? "Uploading..."
                              : logoUrl
                              ? "Picture ready"
                              : "Brand logo / avatar"}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <label className="cursor-pointer rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-medium hover:border-[#592CE5]/40 hover:bg-muted">
                          {logoUrl ? "Change" : "Upload"}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={uploading}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void uploadFile(f, "logo");
                              e.target.value = "";
                            }}
                          />
                        </label>
                        {logoUrl && (
                          <button
                            type="button"
                            onClick={() => setLogoUrl(null)}
                            className="text-[11px] font-medium text-rose-500 hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface/60 p-3 text-center hover:bg-muted/40">
                        <ImageIcon className="mb-1 h-4 w-4 text-muted-foreground" />
                        <span className="font-medium">Brand Assets ({brandAssets.length})</span>
                        <input
                          type="file"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            const files = Array.from(e.target.files ?? []);
                            files.forEach((f) => void uploadFile(f, "brand"));
                            e.target.value = "";
                          }}
                        />
                      </label>
                      {(pendingBrandPreviews.length > 0 || brandAssets.length > 0) && (
                        <div className="flex flex-wrap gap-1.5">
                          {pendingBrandPreviews.map((item) => (
                            <div
                              key={item.id}
                              title={`Uploading ${item.name}`}
                              className="relative h-10 w-10 overflow-hidden rounded-lg border border-border bg-muted/60"
                            >
                              {item.isImage && item.previewUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={item.previewUrl}
                                  alt={item.name}
                                  className="h-full w-full object-cover opacity-75"
                                />
                              ) : (
                                <FileText className="m-auto h-4 w-4 text-muted-foreground" />
                              )}
                              <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                              </div>
                            </div>
                          ))}
                          {brandAssets.map((ref) => (
                            <div
                              key={ref.id}
                              title={ref.name}
                              className="group/thumb relative flex h-10 items-center gap-1 overflow-hidden rounded-lg border border-border bg-surface/80"
                            >
                              {isImageMediaUrl(ref.url, ref.type) ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={ref.url}
                                  alt={ref.name}
                                  className="h-10 w-10 object-cover"
                                />
                              ) : (
                                <div className="flex max-w-[96px] items-center gap-1 px-2 text-[10px]">
                                  <FileText className="h-3 w-3 shrink-0 text-muted-foreground" />
                                  <span className="truncate">{ref.name}</span>
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setBrandAssets((prev) => prev.filter((item) => item.id !== ref.id))
                                }
                                className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition-opacity group-hover/thumb:opacity-100 cursor-pointer"
                                title="Remove"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Column: Product Requirements */}
                <div className="space-y-3.5 rounded-2xl border border-border bg-muted/20 p-4">
                  <div className="border-b border-border/60 pb-2">
                    <h3 className="font-heading text-sm font-semibold text-foreground">
                      Product Requirements
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Deliverables brief, priority, and references
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-medium">Priority</label>
                      <Select
                        value={priority}
                        onChange={(e) => setPriority(e.target.value as ProjectPriority)}
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="urgent">Urgent</option>
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Deadline</label>
                      <Input
                        type="date"
                        value={deadline}
                        onChange={(e) => setDeadline(e.target.value)}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block font-medium">Product Requirements *</label>
                    <Textarea
                      rows={3}
                      value={requirements}
                      onChange={(e) => setRequirements(e.target.value)}
                      placeholder="Describe required creatives, pages, campaigns, deliverables, and timeline expectations..."
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-medium">Additional Instructions</label>
                    <Textarea
                      rows={2}
                      value={additionalInstructions}
                      onChange={(e) => setAdditionalInstructions(e.target.value)}
                      placeholder="Brand tone, visual references, compliance constraints..."
                    />
                  </div>

                  <PreferredTrackPicker
                    selected={preferredDepartments}
                    onChange={setPreferredDepartments}
                  />

                  <div className="space-y-2">
                    <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface/60 p-3 text-center hover:bg-muted/40">
                      <FileText className="mb-1 h-4 w-4 text-muted-foreground" />
                      <span className="font-medium">Reference Files ({referenceFiles.length})</span>
                      <input
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          const files = Array.from(e.target.files ?? []);
                          files.forEach((f) => void uploadFile(f, "reference"));
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {(pendingRefPreviews.length > 0 || referenceFiles.length > 0) && (
                      <div className="flex flex-wrap gap-1.5">
                        {pendingRefPreviews.map((item) => (
                          <div
                            key={item.id}
                            title={`Uploading ${item.name}`}
                            className="relative h-10 w-10 overflow-hidden rounded-lg border border-border bg-muted/60"
                          >
                            {item.isImage && item.previewUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.previewUrl}
                                alt={item.name}
                                className="h-full w-full object-cover opacity-75"
                              />
                            ) : (
                              <FileText className="m-auto h-4 w-4 text-muted-foreground" />
                            )}
                            <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                            </div>
                          </div>
                        ))}
                        {referenceFiles.map((ref) => (
                          <div
                            key={ref.id}
                            title={ref.name}
                            className="group/thumb relative flex h-10 items-center gap-1 overflow-hidden rounded-lg border border-border bg-surface/80"
                          >
                            {isImageMediaUrl(ref.url, ref.type) ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={ref.url}
                                alt={ref.name}
                                className="h-10 w-10 object-cover"
                              />
                            ) : (
                              <div className="flex max-w-[96px] items-center gap-1 px-2 text-[10px]">
                                <FileText className="h-3 w-3 shrink-0 text-muted-foreground" />
                                <span className="truncate">{ref.name}</span>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setReferenceFiles((prev) =>
                                  prev.filter((item) => item.id !== ref.id)
                                )
                              }
                              className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition-opacity group-hover/thumb:opacity-100 cursor-pointer"
                              title="Remove"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting || uploading}
                  onClick={() => void submitNewProject("draft")}
                >
                  Save as Draft
                </Button>
                <Button
                  type="button"
                  disabled={submitting || uploading}
                  onClick={() => void submitNewProject("published")}
                >
                  Publish Project
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              {!selectedClient && (
                <div>
                  <label className="mb-1 block font-medium">Select Existing Brand *</label>
                  <Select
                    value={repeatClientId}
                    onChange={(e) => void handleSelectRepeatClient(e.target.value)}
                  >
                    <option value="">Choose an existing client brand...</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.businessName} ({c.contactPerson})
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              {historyLoading && (
                <p className="text-muted-foreground">Loading client business profile...</p>
              )}

              {repeatClientId && !historyLoading && (
                <>
                  {(() => {
                    const activeBrand = clients.find((c) => c.id === repeatClientId);
                    if (!activeBrand) return null;
                    return (
                      <div className="rounded-2xl border border-border bg-muted/25 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            {activeBrand.logoUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={activeBrand.logoUrl}
                                alt={activeBrand.businessName}
                                className="h-9 w-9 rounded-xl border border-border object-cover"
                              />
                            ) : (
                              <Avatar name={activeBrand.businessName} size="sm" />
                            )}
                            <div>
                              <p className="font-semibold text-foreground">{activeBrand.businessName}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {activeBrand.contactPerson} · {activeBrand.email}
                                {activeBrand.phone ? ` · ${activeBrand.phone}` : ""}
                              </p>
                            </div>
                          </div>
                          <Badge variant="lime">Business Details Auto-Attached on Publish</Badge>
                        </div>
                      </div>
                    );
                  })()}

                  <div>
                    <label className="mb-1 block font-medium">
                      What to Build (Product Requirements) *
                    </label>
                    <Textarea
                      rows={4}
                      value={repeatRequirements}
                      onChange={(e) => setRepeatRequirements(e.target.value)}
                      placeholder="Describe the new deliverables, creatives, landing pages, or marketing goals for this campaign..."
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block font-medium">Campaign Title</label>
                      <Input
                        value={repeatTitle}
                        onChange={(e) => setRepeatTitle(e.target.value)}
                        placeholder="e.g. Launch Reels Campaign"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Priority</label>
                      <Select
                        value={priority}
                        onChange={(e) => setPriority(e.target.value as ProjectPriority)}
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="urgent">Urgent</option>
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Deadline</label>
                      <Input
                        type="date"
                        value={repeatDeadline}
                        onChange={(e) => setRepeatDeadline(e.target.value)}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block font-medium">Additional Instructions</label>
                    <Textarea
                      rows={2}
                      value={repeatInstructions}
                      onChange={(e) => setRepeatInstructions(e.target.value)}
                      placeholder="Visual tone, format specifications, or campaign notes..."
                    />
                  </div>

                  <PreferredTrackPicker
                    selected={preferredDepartments}
                    onChange={setPreferredDepartments}
                  />

                  {historyCampaigns.length > 0 && (
                    <div className="space-y-3 rounded-2xl border border-border bg-muted/20 p-3.5">
                      <div>
                        <label className="mb-1 block font-medium">
                          Link Previous Campaign Memory (Optional)
                        </label>
                        <Select
                          value={sourceProjectId}
                          onChange={(e) => setSourceProjectId(e.target.value)}
                        >
                          <option value="">None (brand-new standalone requirements)</option>
                          {historyCampaigns.map((c) => (
                            <option key={c.id} value={c.id}>
                              #{c.campaignNumber ?? 1} · {c.title} ({c.status.replace(/_/g, " ")})
                            </option>
                          ))}
                        </Select>
                      </div>

                      {sourceProjectId && (sourcePrompts.length > 0 || sourceAssets.length > 0) && (
                        <div className="space-y-2 border-t border-border/60 pt-2.5">
                          <p className="font-semibold text-foreground">
                            Reuse Historical Context (Optional)
                          </p>
                          {sourcePrompts.length > 0 && (
                            <div className="space-y-1">
                              <span className="text-[11px] text-muted-foreground">
                                Saved Prompts ({sourcePrompts.length})
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {sourcePrompts.map((p) => {
                                  const picked = reusedPromptIds.includes(p.id);
                                  return (
                                    <button
                                      key={p.id}
                                      type="button"
                                      onClick={() =>
                                        setReusedPromptIds((prev) =>
                                          picked ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                                        )
                                      }
                                      className={cn(
                                        "flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px]",
                                        picked
                                          ? "border-[#3E346F] bg-[#3E346F] text-white"
                                          : "border-border bg-surface text-foreground"
                                      )}
                                    >
                                      {picked && <CheckCircle2 className="h-3 w-3" />}
                                      <Sparkles className="h-3 w-3" />
                                      {p.title}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                          {sourceAssets.length > 0 && (
                            <div className="space-y-1 pt-1">
                              <span className="text-[11px] text-muted-foreground">
                                Saved Assets ({sourceAssets.length})
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {sourceAssets.map((a) => {
                                  const picked = reusedAssetIds.includes(a.id);
                                  return (
                                    <button
                                      key={a.id}
                                      type="button"
                                      onClick={() =>
                                        setReusedAssetIds((prev) =>
                                          picked ? prev.filter((x) => x !== a.id) : [...prev, a.id]
                                        )
                                      }
                                      className={cn(
                                        "flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px]",
                                        picked
                                          ? "border-[#3E346F] bg-[#3E346F] text-white"
                                          : "border-border bg-surface text-foreground"
                                      )}
                                    >
                                      {picked && <CheckCircle2 className="h-3 w-3" />}
                                      {a.title}
                                      <Badge variant="neutral">{a.category}</Badge>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submitting}
                      onClick={() => void submitRepeatCampaign("draft")}
                    >
                      Save as Draft
                    </Button>
                    <Button
                      type="button"
                      disabled={submitting}
                      onClick={() => void submitRepeatCampaign("published")}
                    >
                      Publish Project
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
      <DeleteProjectDialog
        project={projectToDelete}
        onClose={() => setProjectToDelete(null)}
        onDeleted={refresh}
      />
      <DeleteClientDialog
        client={clientToDelete}
        projectCount={
          clientToDelete
            ? projects.filter((p) => p.clientId === clientToDelete.id).length
            : 0
        }
        onClose={() => setClientToDelete(null)}
        onDeleted={async () => {
          const deletedId = clientToDelete?.id;
          if (deletedId && selectedClient?.id === deletedId) {
            selectClientTab(null);
          }
          await refresh();
        }}
      />
    </AppShell>
  );
}
