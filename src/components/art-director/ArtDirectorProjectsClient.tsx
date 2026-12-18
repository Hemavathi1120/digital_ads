"use client";

import React, { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Search,
  Upload,
  History,
  CheckCircle2,
  FileText,
  Sparkles,
  Image as ImageIcon,
  FolderKanban,
  Users,
  Briefcase,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ProjectTileCard } from "@/components/projects/ProjectTileCard";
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
import { cn } from "@/lib/utils";
import {
  AssetItem,
  ClientFileRef,
  ClientPublicationStatus,
  DepartmentKey,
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
  initialView = "home",
}: {
  initial: WorkspaceSnapshot;
  initialView?: "home" | "projects" | "users";
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useAppContext();
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, projects, clients, profiles, invitations, notifications } = snapshot;

  const viewParam = searchParams.get("view");
  const activeView: "home" | "projects" | "users" =
    viewParam === "projects"
      ? "projects"
      : viewParam === "users"
      ? "users"
      : searchParams.toString() === ""
      ? "home"
      : initialView;

  function navigateView(next: "home" | "projects" | "users") {
    const url = next === "home" ? "/art-director" : `/art-director?view=${next}`;
    router.push(url, { scroll: false });
  }

  const selectedClientId = activeView === "projects" ? searchParams.get("client") : null;
  const selectedClient = clients.find((c) => c.id === selectedClientId) ?? null;

  function selectClientTab(clientId: string | null) {
    const url = clientId
      ? `/art-director?view=projects&client=${encodeURIComponent(clientId)}`
      : "/art-director?view=projects";
    router.push(url, { scroll: false });
  }
  const [filter, setFilter] = useState<ProjectFilter>("all");
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [createMode, setCreateMode] = useState<"new" | "repeat">("new");
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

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
  const [repeatFeedbackSummary, setRepeatFeedbackSummary] = useState("");
  const [reusedAssetIds, setReusedAssetIds] = useState<string[]>([]);
  const [reusedPromptIds, setReusedPromptIds] = useState<string[]>([]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (selectedClientId && p.clientId !== selectedClientId) {
        return false;
      }
      const brand = (p.client?.businessName || p.title).toLowerCase();
      const owner = (p.owner?.fullName || "").toLowerCase();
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
  }, [projects, search, filter, selectedClientId]);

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
            (p.owner?.fullName || "").toLowerCase().includes(q)
        )
      );
    });
  }, [clients, projects, search, filter]);

  async function uploadFile(file: File, target: "logo" | "brand" | "reference") {
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("bucket", "brand-assets");
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = (await res.json()) as {
        url?: string;
        storagePath?: string | null;
        mimeType?: string;
        size?: number;
        error?: string;
      };
      if (!res.ok || !data.url) {
        toast({ title: "Upload failed", description: data.error ?? "Unable to upload file", variant: "error" });
        return;
      }
      const ref: ClientFileRef = {
        id: crypto.randomUUID(),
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
    } finally {
      setUploading(false);
    }
  }

  function resetModal() {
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
    setPreferredDepartments([]);
    setRepeatClientId("");
    setHistoryCampaigns([]);
    setHistoryAssets([]);
    setHistoryPrompts([]);
    setSourceProjectId("");
    setRepeatTitle("");
    setRepeatRequirements("");
    setRepeatInstructions("");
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
          : activeView !== "home"
          ? () => navigateView("home")
          : undefined
      }
      backLabel={activeView === "projects" && selectedClient ? "Clients" : "Home"}
    >
      <AnimatePresence mode="wait">
        {activeView === "home" ? (
          <motion.div
            key="ad-home"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.25 }}
            className="flex flex-1 flex-col items-center justify-center py-6"
          >
            <div className="mb-8 text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#592CE5]/25 bg-surface/80 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#3E346F] shadow-2xs backdrop-blur-md dark:border-[#EADFFF]/15 dark:bg-[#191427]/80 dark:text-[#EADFFF]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#D5FA73]" />
                Art Director Studio
              </span>
              <h1 className="mt-3 font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Choose a Workspace
              </h1>
              <p className="mt-1.5 text-xs text-muted-foreground sm:text-sm">
                Manage client briefs, campaigns, reviews, and studio permissions.
              </p>
            </div>

            <motion.div
              variants={TILE_STAGGER_CONTAINER}
              initial="hidden"
              animate="show"
              className="grid w-full max-w-xl grid-cols-1 gap-6 sm:grid-cols-2"
            >
              <motion.div variants={TILE_STAGGER_ITEM}>
                <VerticalTile
                  layoutId="living-ad-projects"
                  onClick={() => navigateView("projects")}
                  accent="indigo"
                  backgroundImage="/images/tile-projects.jpg"
                  ariaLabel="Open Projects Workspace"
                  topRight={<Badge variant="indigo">{projects.length} Total</Badge>}
                  visual={
                    <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-[#592CE5]/40 bg-surface/80 text-[#592CE5] shadow-md backdrop-blur-md dark:bg-[#15121F]/70 dark:text-[#EADFFF]">
                      <FolderKanban className="h-9 w-9" />
                    </div>
                  }
                  footer={
                    <div>
                      <h2 className="font-heading text-xl font-bold text-foreground">
                        Projects
                      </h2>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Briefs, live progress &amp; deliverable reviews
                      </p>
                    </div>
                  }
                />
              </motion.div>

              <motion.div variants={TILE_STAGGER_ITEM}>
                <VerticalTile
                  layoutId="living-ad-users"
                  onClick={() => navigateView("users")}
                  accent="lime"
                  backgroundImage="/images/tile-roles.jpg"
                  ariaLabel="Open Role Assignment"
                  topRight={<Badge variant="lime">{profiles.length} Members</Badge>}
                  visual={
                    <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-[#D5FA73]/60 bg-surface/80 text-[#15121F] shadow-md backdrop-blur-md dark:bg-[#15121F]/70 dark:text-[#D5FA73]">
                      <Users className="h-9 w-9" />
                    </div>
                  }
                  footer={
                    <div>
                      <h2 className="font-heading text-xl font-bold text-foreground">
                        Role Assignment
                      </h2>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Members, departments &amp; portal access
                      </p>
                    </div>
                  }
                />
              </motion.div>
            </motion.div>
          </motion.div>
        ) : activeView === "projects" ? (
          <motion.div
            key="ad-projects"
            layoutId="living-ad-projects"
            transition={LIVING_SPRING}
            className="space-y-7"
          >
            {/* Full Hero Create Project Tile (visible for every filter & search selection) */}
            <motion.section
              whileHover={{ y: -2 }}
              transition={{ duration: 0.22 }}
              className="group relative overflow-hidden rounded-3xl border border-[#592CE5]/30 bg-surface/90 shadow-xl shadow-[#3E346F]/8 ring-1 ring-inset ring-white/45 backdrop-blur-2xl dark:border-[#EADFFF]/15 dark:bg-[#191427]/90 dark:ring-white/8 dark:shadow-black/45"
            >
              {/* Atmospheric studio backdrop */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={selectedClient?.logoUrl || "/images/tile-projects.jpg"}
                alt=""
                aria-hidden
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25 transition-transform duration-500 group-hover:scale-[1.02] dark:opacity-35"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-surface/95 via-surface/85 to-surface/65 dark:from-[#15121F]/95 dark:via-[#15121F]/85 dark:to-[#15121F]/60"
              />

              <div className="relative z-10 p-6 sm:p-8 space-y-6">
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

                {/* Integrated Filter & Search Dock */}
                <div className="flex flex-col gap-3 border-t border-border/60 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {FILTERS.map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setFilter(f.key)}
                        className={cn(
                          "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                          filter === f.key
                            ? "border-[#3E346F] bg-[#3E346F] text-white shadow-2xs"
                            : "border-border bg-surface/75 text-muted-foreground hover:bg-muted hover:text-foreground"
                        )}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={selectedClient ? "Search project or owner..." : "Search client or project..."}
                      className="h-9 rounded-full bg-surface/85 pl-9"
                    />
                  </div>
                </div>
              </div>
            </motion.section>

            {/* Pattern: Clients Grid -> Click Client -> Static Business Details + Client's Projects Grid */}
            {selectedClient && (
              <div className="rounded-3xl border border-border bg-surface/80 p-5 backdrop-blur-xl">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
                  <div>
                    <h2 className="font-heading text-sm font-bold text-foreground">
                      Static Business Details — {selectedClient.businessName}
                    </h2>
                    <p className="text-[11px] text-muted-foreground">
                      Stored once per client and attached automatically whenever a new campaign is published.
                    </p>
                  </div>
                  <Badge variant="neutral">Static Client Profile</Badge>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <span className="text-[11px] text-muted-foreground">Contact Person</span>
                    <p className="font-medium text-foreground truncate">{selectedClient.contactPerson}</p>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground">Email</span>
                    <p className="font-medium text-foreground truncate">{selectedClient.email}</p>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground">Phone</span>
                    <p className="font-medium text-foreground truncate">{selectedClient.phone || "—"}</p>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground">Address</span>
                    <p className="font-medium text-foreground truncate">{selectedClient.address || "—"}</p>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground">Website &amp; Assets</span>
                    <p className="font-medium text-foreground truncate">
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
                  className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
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
                          topRight={
                            <Badge variant={accent === "lime" ? "lime" : accent === "amber" ? "amber" : "indigo"}>
                              {clientProjs.length} {clientProjs.length === 1 ? "Project" : "Projects"}
                            </Badge>
                          }
                          visual={
                            <div className="flex flex-col items-center justify-center gap-3">
                              {c.logoUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={c.logoUrl}
                                  alt={c.businessName}
                                  className="h-20 w-20 rounded-2xl border border-border bg-surface/90 object-cover shadow-md"
                                />
                              ) : (
                                <Avatar name={c.businessName} size="lg" />
                              )}
                              <PreferredTrackBadges departmentKeys={clientDeptKeys} />
                            </div>
                          }
                          footer={
                            <div className="space-y-1">
                              <h3 className="font-heading text-base font-semibold text-foreground line-clamp-2">
                                {c.businessName}
                              </h3>
                              <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span className="truncate">{c.contactPerson}</span>
                                <span className="shrink-0 font-medium">
                                  {isDraft ? "Draft" : `${completedCount}/${clientProjs.length} Done`}
                                </span>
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
                className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              >
                {filteredProjects.map((project) => (
                  <ProjectTileCard key={project.id} project={project} />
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

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface/60 p-3 text-center hover:bg-muted/40">
                      <Upload className="mb-1 h-4 w-4 text-muted-foreground" />
                      <span className="font-medium">{logoUrl ? "Logo Attached" : "Brand Logo"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploading}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void uploadFile(f, "logo");
                        }}
                      />
                    </label>

                    <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface/60 p-3 text-center hover:bg-muted/40">
                      <ImageIcon className="mb-1 h-4 w-4 text-muted-foreground" />
                      <span className="font-medium">Brand Assets ({brandAssets.length})</span>
                      <input
                        type="file"
                        multiple
                        className="hidden"
                        disabled={uploading}
                        onChange={(e) => {
                          const files = Array.from(e.target.files ?? []);
                          files.forEach((f) => void uploadFile(f, "brand"));
                        }}
                      />
                    </label>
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

                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface/60 p-3 text-center hover:bg-muted/40">
                    <FileText className="mb-1 h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">Reference Files ({referenceFiles.length})</span>
                    <input
                      type="file"
                      multiple
                      className="hidden"
                      disabled={uploading}
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []);
                        files.forEach((f) => void uploadFile(f, "reference"));
                      }}
                    />
                  </label>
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

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
    </AppShell>
  );
}
