"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileText,
  Hand,
  MessageSquare,
  Play,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Upload,
  Video,
  BarChart3,
  History,
  ShieldCheck,
  Eye,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ProjectTunnel } from "@/components/tunnel/ProjectTunnel";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Avatar, ProgressBar } from "@/components/ui/avatar";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAppContext } from "@/components/providers/AppProviders";
import { formatBytes, formatDate, formatRelativeTime } from "@/lib/utils";
import {
  AssetCategory,
  AssetItem,
  NotificationItem,
  PROJECT_STATUS_META,
  Profile,
  ProjectDetailSnapshot,
  TaskStatus,
} from "@/types/domain";

const AI_TOOLS = [
  "Google Flow",
  "Gemini",
  "ChatGPT",
  "Claude",
  "Grok",
  "Antigravity",
  "GitHub",
  "Supabase",
  "Postman",
  "Vercel",
  "Meta Ads Manager",
];

interface Props {
  initialDetail: ProjectDetailSnapshot;
  currentUser: Profile;
  profiles: Profile[];
  notifications: NotificationItem[];
  mode: "supabase" | "preview";
}

export function ProjectWorkspaceClient({
  initialDetail,
  currentUser,
  profiles,
  notifications,
  mode,
}: Props) {
  const { toast } = useAppContext();
  const [detail, setDetail] = useState<ProjectDetailSnapshot>(initialDetail);
  const [activeTab, setActiveTab] = useState<string>("tunnel");
  const [previewAsset, setPreviewAsset] = useState<AssetItem | null>(null);
  const [busy, setBusy] = useState(false);

  // Forms state
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");

  const [assetTitle, setAssetTitle] = useState("");
  const [assetCategory, setAssetCategory] = useState<AssetCategory>("image");
  const [assetExternalUrl, setAssetExternalUrl] = useState("");
  const [assetTool, setAssetTool] = useState("Google Flow");
  const [assetClientVisible, setAssetClientVisible] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [promptTitle, setPromptTitle] = useState("");
  const [promptTool, setPromptTool] = useState("Google Flow");
  const [promptModel, setPromptModel] = useState("Gemini 3.1 Pro");
  const [promptText, setPromptText] = useState("");
  const [promptSettings, setPromptSettings] = useState('{"aspectRatio":"16:9","temperature":0.4}');
  const [promptOutput, setPromptOutput] = useState("");
  const [promptOutputUrl, setPromptOutputUrl] = useState("");

  const [delivId, setDelivId] = useState<string>("");
  const [delivTitle, setDelivTitle] = useState("");
  const [delivDesc, setDelivDesc] = useState("");
  const [delivUrl, setDelivUrl] = useState("");
  const [delivNotes, setDelivNotes] = useState("");
  const [delivFileUrl, setDelivFileUrl] = useState<string | null>(null);

  const [reviewFeedback, setReviewFeedback] = useState("");
  const [forwardNotes, setForwardNotes] = useState("");

  const [commentBody, setCommentBody] = useState("");
  const [commentInternal, setCommentInternal] = useState(true);

  const [reportTitle, setReportTitle] = useState("");
  const [reportPlatform, setReportPlatform] = useState("Meta Ads Manager");
  const [reportMetrics, setReportMetrics] = useState("ROAS: 4.1x, CTR: 2.8%, Spend: $4,200");
  const [reportSummary, setReportSummary] = useState("");
  const [reportUrl, setReportUrl] = useState("");
  const [reportClientVisible, setReportClientVisible] = useState(true);

  const { project } = detail;

  const isDirectorOrSme =
    currentUser.roleKey === "art_director" || currentUser.roleKey === "sme";
  const canEdit =
    isDirectorOrSme ||
    project.ownerId === currentUser.id ||
    project.collaboratorIds.includes(currentUser.id);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/projects/${project.id}`, { cache: "no-store" });
    if (res.ok) {
      const next = (await res.json()) as ProjectDetailSnapshot;
      setDetail(next);
    }
  }, [project.id]);

  const nameFor = (id: string | null | undefined) =>
    profiles.find((p) => p.id === id)?.fullName ?? "Team Member";

  async function handleClaim() {
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/claim`, { method: "POST" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Claim failed", description: data.error, variant: "warning" });
        await refresh();
        return;
      }
      toast({ title: "Project Claimed", variant: "success" });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function updateProjectPatch(patch: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Update failed", description: data.error, variant: "error" });
        return;
      }
      toast({ title: "Project Updated", variant: "success" });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function createTask(e: React.FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const res = await fetch(`/api/projects/${project.id}/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: taskTitle, description: taskDesc }),
    });
    if (res.ok) {
      setTaskTitle("");
      setTaskDesc("");
      toast({ title: "Task Added", variant: "success" });
      await refresh();
    }
  }

  async function toggleTask(taskId: string, status: TaskStatus) {
    const res = await fetch(`/api/projects/${project.id}/tasks`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taskId, status }),
    });
    if (res.ok) await refresh();
  }

  async function uploadAndCreateAsset(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("bucket", "project-assets");
    const uploadRes = await fetch("/api/upload", { method: "POST", body: fd });
    const up = (await uploadRes.json()) as {
      url?: string;
      name?: string;
      mimeType?: string;
      size?: number;
      error?: string;
    };
    if (!uploadRes.ok || !up.url) {
      toast({ title: "Upload failed", description: up.error, variant: "error" });
      return;
    }

    const guessedCat: AssetCategory = file.type.startsWith("image/")
      ? "image"
      : file.type.startsWith("video/")
      ? "video"
      : "document";

    const createRes = await fetch(`/api/projects/${project.id}/assets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: file.name,
        category: guessedCat,
        fileUrl: up.url,
        mimeType: up.mimeType,
        fileSize: up.size,
        toolName: assetTool || null,
        isClientVisible: assetClientVisible,
      }),
    });
    if (createRes.ok) {
      toast({ title: "Asset Uploaded", description: file.name, variant: "success" });
      await refresh();
    }
  }

  async function createExternalAsset(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/projects/${project.id}/assets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: assetTitle,
        category: assetCategory,
        externalUrl: assetExternalUrl,
        toolName: assetTool,
        isClientVisible: assetClientVisible,
      }),
    });
    if (res.ok) {
      setAssetTitle("");
      setAssetExternalUrl("");
      toast({ title: "External Asset Linked", variant: "success" });
      await refresh();
    }
  }

  async function createPrompt(e: React.FormEvent) {
    e.preventDefault();
    let parsedSettings: Record<string, string | number | boolean> = {};
    try {
      parsedSettings = JSON.parse(promptSettings);
    } catch {
      parsedSettings = { raw: promptSettings };
    }
    const res = await fetch(`/api/projects/${project.id}/prompts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: promptTitle,
        aiTool: promptTool,
        model: promptModel,
        promptText,
        settings: parsedSettings,
        outputSummary: promptOutput,
        outputUrl: promptOutputUrl || null,
      }),
    });
    if (res.ok) {
      setPromptTitle("");
      setPromptText("");
      setPromptOutput("");
      setPromptOutputUrl("");
      toast({ title: "Prompt Logged", variant: "success" });
      await refresh();
    }
  }

  async function uploadDeliverableFile(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("bucket", "deliverables");
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const data = (await res.json()) as { url?: string; error?: string };
    if (res.ok && data.url) {
      setDelivFileUrl(data.url);
      toast({ title: "Deliverable File Attached", description: file.name, variant: "success" });
    } else {
      toast({ title: "Upload failed", description: data.error, variant: "error" });
    }
  }

  async function submitDeliverable(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/deliverables`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliverableId: delivId || null,
          title: delivTitle,
          description: delivDesc,
          fileUrl: delivFileUrl,
          externalUrl: delivUrl || null,
          notes: delivNotes,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Submission failed", description: data.error, variant: "error" });
        return;
      }
      setDelivTitle("");
      setDelivDesc("");
      setDelivUrl("");
      setDelivNotes("");
      setDelivFileUrl(null);
      setDelivId("");
      toast({
        title: "Deliverable Submitted",
        description: "Version preserved in history and Art Director notified.",
        variant: "success",
      });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleReview(
    deliverableId: string,
    decision: "approved" | "revision_required"
  ) {
    if (decision === "revision_required" && !reviewFeedback.trim()) {
      toast({ title: "Enter revision feedback first", variant: "warning" });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliverableId,
          decision,
          feedback: reviewFeedback || "Creative QC approved internally.",
        }),
      });
      if (res.ok) {
        setReviewFeedback("");
        toast({
          title: decision === "approved" ? "Internally Approved" : "Revision Requested",
          variant: decision === "approved" ? "success" : "warning",
        });
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSmeForward(deliverableId: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/forward`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliverableId,
          notes: forwardNotes || "Forwarded to client by SME Administrator.",
        }),
      });
      if (res.ok) {
        setForwardNotes("");
        toast({ title: "Forwarded to Client", variant: "success" });
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentBody.trim()) return;
    const res = await fetch(`/api/projects/${project.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: commentBody, isInternal: commentInternal }),
    });
    if (res.ok) {
      setCommentBody("");
      toast({ title: "Comment Posted", variant: "success" });
      await refresh();
    }
  }

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    const metricsObj: Record<string, string> = {};
    for (const part of reportMetrics.split(",")) {
      const [k, v] = part.split(":");
      if (k && v) metricsObj[k.trim()] = v.trim();
    }
    const res = await fetch(`/api/projects/${project.id}/reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: reportTitle,
        platform: reportPlatform,
        metrics: metricsObj,
        summary: reportSummary,
        reportUrl: reportUrl || null,
        isClientVisible: reportClientVisible,
      }),
    });
    if (res.ok) {
      setReportTitle("");
      setReportSummary("");
      setReportUrl("");
      toast({ title: "Report Published", variant: "success" });
      await refresh();
    }
  }

  const backHref =
    currentUser.roleKey === "sme"
      ? "/sme/projects"
      : currentUser.roleKey === "art_director"
      ? "/art-director/projects"
      : "/team";

  const statusMeta = PROJECT_STATUS_META[project.status];
  const internalTeam = profiles.filter(
    (p) => (p.roleKey === "team_member" || p.roleKey === "art_director") && p.isActive
  );

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refresh}
    >
      <div className="space-y-6">
        {/* Top Breadcrumb + Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-border bg-surface p-5">
          <div className="space-y-2">
            <Link
              href={backHref}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Portal
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold tracking-tight">{project.title}</h1>
              <Badge variant={statusMeta.tone}>{statusMeta.label}</Badge>
              <Badge variant="neutral">{project.priority} priority</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Client: <strong className="text-foreground">{project.client?.businessName}</strong> ·
              Owner:{" "}
              <strong className="text-foreground">
                {project.owner?.fullName ?? "Open Marketplace"}
              </strong>{" "}
              · Deadline: <strong className="text-foreground">{formatDate(project.deadline)}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {project.status === "available" && !project.ownerId && (
              <Button variant="lime" disabled={busy} onClick={handleClaim}>
                <Hand className="h-4 w-4" /> Claim Project
              </Button>
            )}
            {canEdit && project.status === "claimed" && (
              <Button
                disabled={busy}
                onClick={() => updateProjectPatch({ status: "in_progress", progress: 30 })}
              >
                <Play className="h-4 w-4" /> Start Production
              </Button>
            )}
            <div className="w-36 space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-muted-foreground">Progress</span>
                <span className="font-bold">{project.progress}%</span>
              </div>
              <ProgressBar value={project.progress} lime={project.status === "completed"} />
            </div>
          </div>
        </div>

        {/* Interconnected Workspace Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="tunnel">
              <Sparkles className="h-3.5 w-3.5" /> Project Tunnel
            </TabsTrigger>
            <TabsTrigger value="overview">Overview &amp; Requirements</TabsTrigger>
            <TabsTrigger value="tasks">Tasks ({detail.tasks.length})</TabsTrigger>
            <TabsTrigger value="assets">Creative Assets ({detail.assets.length})</TabsTrigger>
            <TabsTrigger value="prompts">Prompts ({detail.prompts.length})</TabsTrigger>
            <TabsTrigger value="deliverables">
              Deliverables ({detail.deliverables.length})
            </TabsTrigger>
            <TabsTrigger value="comments">Comments ({detail.comments.length})</TabsTrigger>
            <TabsTrigger value="reports">Reports ({detail.reports.length})</TabsTrigger>
            <TabsTrigger value="approvals">Approvals &amp; Activity</TabsTrigger>
          </TabsList>

          {/* 1. LIVE PROJECT TUNNEL */}
          <TabsContent value="tunnel">
            <ProjectTunnel
              detail={detail}
              profiles={profiles}
              onSelectTab={(tab) => setActiveTab(tab)}
            />
          </TabsContent>

          {/* 2. OVERVIEW & REQUIREMENTS */}
          <TabsContent value="overview">
            <div className="grid gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>Client Requirements &amp; Services</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  <p className="leading-relaxed text-muted-foreground">
                    {project.requirements || project.description}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {project.services.map((s) => (
                      <Badge key={s.id} variant="indigo">
                        {s.name}
                      </Badge>
                    ))}
                  </div>
                  {canEdit && (
                    <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className="font-medium">Update Progress (%)</label>
                        <div className="flex gap-2">
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            defaultValue={project.progress}
                            onBlur={(e) =>
                              updateProjectPatch({ progress: Number(e.target.value) })
                            }
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="font-medium">Blocking Reason (if any)</label>
                        <Input
                          defaultValue={project.blockingReason ?? ""}
                          placeholder="Note any dependency or blocker..."
                          onBlur={(e) =>
                            updateProjectPatch({ blockingReason: e.target.value || null })
                          }
                        />
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Ownership &amp; Collaborators</CardTitle>
                  <CardDescription>
                    Other team members can view; owner &amp; collaborators can edit deliverables.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="flex items-center gap-2.5 rounded-xl border border-border p-2.5">
                    <Avatar name={project.owner?.fullName ?? "Open"} size="sm" />
                    <div>
                      <p className="font-semibold">
                        {project.owner?.fullName ?? "Unclaimed"}
                      </p>
                      <p className="text-[11px] text-muted-foreground">Project Owner</p>
                    </div>
                  </div>

                  {isDirectorOrSme && (
                    <div className="space-y-2 border-t border-border pt-3">
                      <label className="font-medium">Assign / Reassign Owner</label>
                      <Select
                        value={project.ownerId ?? ""}
                        onChange={(e) =>
                          updateProjectPatch({ ownerId: e.target.value || null })
                        }
                      >
                        <option value="">Unclaimed</option>
                        {internalTeam.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.fullName} ({m.roleKey.replace("_", " ")})
                          </option>
                        ))}
                      </Select>
                    </div>
                  )}

                  <div className="space-y-1.5 border-t border-border pt-3">
                    <p className="font-medium">Collaborators ({project.collaborators.length})</p>
                    <div className="flex flex-wrap gap-1.5">
                      {project.collaborators.map((c) => (
                        <Badge key={c.id} variant="indigo">
                          {c.fullName}
                        </Badge>
                      ))}
                      {isDirectorOrSme && (
                        <Select
                          value=""
                          onChange={(e) => {
                            if (!e.target.value) return;
                            const next = Array.from(
                              new Set([...project.collaboratorIds, e.target.value])
                            );
                            updateProjectPatch({ collaboratorIds: next });
                          }}
                        >
                          <option value="">+ Add collaborator</option>
                          {internalTeam
                            .filter(
                              (m) =>
                                m.id !== project.ownerId &&
                                !project.collaboratorIds.includes(m.id)
                            )
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.fullName}
                              </option>
                            ))}
                        </Select>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* 3. TASKS */}
          <TabsContent value="tasks">
            <div className="grid gap-6 lg:grid-cols-3">
              {canEdit && (
                <Card>
                  <CardHeader>
                    <CardTitle>Add Task</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={createTask} className="space-y-3">
                      <Input
                        required
                        placeholder="Task title"
                        value={taskTitle}
                        onChange={(e) => setTaskTitle(e.target.value)}
                      />
                      <Textarea
                        placeholder="Task details..."
                        value={taskDesc}
                        onChange={(e) => setTaskDesc(e.target.value)}
                      />
                      <Button type="submit" className="w-full">
                        <Plus className="h-4 w-4" /> Add Task
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              )}

              <Card className={canEdit ? "lg:col-span-2" : "lg:col-span-3"}>
                <CardHeader>
                  <CardTitle>Execution Checklist</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {detail.tasks.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No tasks created yet.</p>
                  ) : (
                    detail.tasks.map((task) => (
                      <div
                        key={task.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3 text-xs"
                      >
                        <div>
                          <p
                            className={`font-semibold ${
                              task.status === "done" ? "line-through text-muted-foreground" : ""
                            }`}
                          >
                            {task.title}
                          </p>
                          {task.description && (
                            <p className="text-[11px] text-muted-foreground">{task.description}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <Select
                            disabled={!canEdit}
                            value={task.status}
                            onChange={(e) => toggleTask(task.id, e.target.value as TaskStatus)}
                            className="h-8 w-32 text-xs"
                          >
                            <option value="todo">To Do</option>
                            <option value="in_progress">In Progress</option>
                            <option value="done">Done</option>
                          </Select>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* 4. CREATIVE ASSETS */}
          <TabsContent value="assets">
            <div className="grid gap-6 lg:grid-cols-3">
              {canEdit && (
                <Card>
                  <CardHeader>
                    <CardTitle>Upload or Link Asset</CardTitle>
                    <CardDescription>
                      Images, videos, docs, GitHub repos, Vercel previews, Postman, or Meta Ads.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <label
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragActive(false);
                        const f = e.dataTransfer.files?.[0];
                        if (f) uploadAndCreateAsset(f);
                      }}
                      className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center text-xs transition-colors ${
                        dragActive
                          ? "border-primary bg-[#EADFFF]/40"
                          : "border-border hover:bg-muted/40"
                      }`}
                    >
                      <Upload className="mb-2 h-5 w-5 text-primary" />
                      <span className="font-semibold">Drag &amp; drop or click to upload</span>
                      <span className="mt-1 text-[11px] text-muted-foreground">
                        Images, videos, PDFs, design files (up to 8MB)
                      </span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploadAndCreateAsset(f);
                        }}
                      />
                    </label>

                    <form onSubmit={createExternalAsset} className="space-y-2.5 border-t border-border pt-3">
                      <p className="text-xs font-semibold">Or Link External Tool Record</p>
                      <Input
                        required
                        placeholder="Asset / Link title"
                        value={assetTitle}
                        onChange={(e) => setAssetTitle(e.target.value)}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Select
                          value={assetCategory}
                          onChange={(e) => setAssetCategory(e.target.value as AssetCategory)}
                        >
                          <option value="code_repo">Code Repository</option>
                          <option value="preview_url">Website Preview</option>
                          <option value="deployment">Deployment URL</option>
                          <option value="design">Design File</option>
                          <option value="video">Video</option>
                          <option value="document">Document</option>
                          <option value="report">Report</option>
                        </Select>
                        <Select value={assetTool} onChange={(e) => setAssetTool(e.target.value)}>
                          {AI_TOOLS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <Input
                        required
                        type="url"
                        placeholder="https://github.com/... or https://..."
                        value={assetExternalUrl}
                        onChange={(e) => setAssetExternalUrl(e.target.value)}
                      />
                      <div className="flex items-center justify-between text-xs">
                        <span>Visible in Client Portal</span>
                        <Switch
                          checked={assetClientVisible}
                          onCheckedChange={setAssetClientVisible}
                        />
                      </div>
                      <Button type="submit" className="w-full" size="sm">
                        Link External Asset
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              )}

              <div className={`grid gap-4 sm:grid-cols-2 ${canEdit ? "lg:col-span-2" : "lg:col-span-3"}`}>
                {detail.assets.map((asset) => (
                  <Card key={asset.id} className="p-4 space-y-2.5 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-display text-sm font-semibold">{asset.title}</p>
                        <Badge variant="indigo">{asset.category.replace("_", " ")}</Badge>
                      </div>
                      {asset.fileUrl && asset.mimeType?.startsWith("image/") && (
                        <img
                          src={asset.fileUrl}
                          alt={asset.title}
                          className="h-36 w-full rounded-xl border border-border object-cover cursor-pointer"
                          onClick={() => setPreviewAsset(asset)}
                        />
                      )}
                      {asset.fileUrl && asset.mimeType?.startsWith("video/") && (
                        <video
                          src={asset.fileUrl}
                          controls
                          className="h-36 w-full rounded-xl border border-border bg-black"
                        />
                      )}
                      <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                        {asset.toolName && <span>Tool: {asset.toolName}</span>}
                        {asset.fileSize && <span>· {formatBytes(asset.fileSize)}</span>}
                        {asset.isClientVisible && <Badge variant="lime">Client Visible</Badge>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 border-t border-border pt-2.5">
                      {asset.fileUrl && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setPreviewAsset(asset)}
                          className="flex-1"
                        >
                          <Eye className="h-3.5 w-3.5" /> Preview
                        </Button>
                      )}
                      {(asset.externalUrl || asset.fileUrl) && (
                        <a
                          href={asset.externalUrl || asset.fileUrl || "#"}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md bg-muted px-3 text-xs font-medium hover:bg-muted/80"
                        >
                          Open <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          </TabsContent>

          {/* 5. PROMPTS */}
          <TabsContent value="prompts">
            <div className="grid gap-6 lg:grid-cols-3">
              {canEdit && (
                <Card>
                  <CardHeader>
                    <CardTitle>Log AI Prompt Record</CardTitle>
                    <CardDescription>
                      Internal prompt engineering log (never exposed to clients).
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={createPrompt} className="space-y-3">
                      <Input
                        required
                        placeholder="Prompt title"
                        value={promptTitle}
                        onChange={(e) => setPromptTitle(e.target.value)}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Select
                          value={promptTool}
                          onChange={(e) => setPromptTool(e.target.value)}
                        >
                          {AI_TOOLS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </Select>
                        <Input
                          placeholder="Model (e.g. Imagen 4)"
                          value={promptModel}
                          onChange={(e) => setPromptModel(e.target.value)}
                        />
                      </div>
                      <Textarea
                        required
                        placeholder="Full prompt text..."
                        value={promptText}
                        onChange={(e) => setPromptText(e.target.value)}
                      />
                      <Input
                        placeholder='Settings JSON e.g. {"aspectRatio":"16:9"}'
                        value={promptSettings}
                        onChange={(e) => setPromptSettings(e.target.value)}
                      />
                      <Input
                        placeholder="Output summary"
                        value={promptOutput}
                        onChange={(e) => setPromptOutput(e.target.value)}
                      />
                      <Input
                        placeholder="Output preview URL (optional)"
                        value={promptOutputUrl}
                        onChange={(e) => setPromptOutputUrl(e.target.value)}
                      />
                      <Button type="submit" className="w-full">
                        <Sparkles className="h-4 w-4" /> Save Prompt v+1
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              )}

              <div className={`space-y-3 ${canEdit ? "lg:col-span-2" : "lg:col-span-3"}`}>
                {detail.prompts.map((pr) => (
                  <Card key={pr.id} className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-sm font-semibold">{pr.title}</span>
                        <Badge variant="indigo">{pr.aiTool}</Badge>
                        {pr.model && <Badge variant="neutral">{pr.model}</Badge>}
                      </div>
                      <Badge variant="lime">v{pr.version}</Badge>
                    </div>
                    <pre className="whitespace-pre-wrap rounded-xl bg-muted/60 p-3 font-mono text-[11px] text-foreground">
                      {pr.promptText}
                    </pre>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>
                        By {nameFor(pr.createdBy)} · {formatRelativeTime(pr.createdAt)} · Settings:{" "}
                        <code>{JSON.stringify(pr.settings)}</code>
                      </span>
                      {pr.outputUrl && (
                        <a
                          href={pr.outputUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary underline"
                        >
                          View Output
                        </a>
                      )}
                    </div>
                    {pr.outputSummary && (
                      <p className="text-xs text-muted-foreground">
                        <strong>Output:</strong> {pr.outputSummary}
                      </p>
                    )}
                  </Card>
                ))}
              </div>
            </div>
          </TabsContent>

          {/* 6. DELIVERABLES & IMMUTABLE VERSIONS */}
          <TabsContent value="deliverables">
            <div className="grid gap-6 lg:grid-cols-3">
              {canEdit && (
                <Card>
                  <CardHeader>
                    <CardTitle>Submit Deliverable / New Version</CardTitle>
                    <CardDescription>
                      Submitting a new version preserves all prior versions and notifies the Art Director.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={submitDeliverable} className="space-y-3">
                      <Select
                        value={delivId}
                        onChange={(e) => {
                          setDelivId(e.target.value);
                          const found = detail.deliverables.find((d) => d.id === e.target.value);
                          if (found) setDelivTitle(found.title);
                        }}
                      >
                        <option value="">Create New Deliverable</option>
                        {detail.deliverables.map((d) => (
                          <option key={d.id} value={d.id}>
                            New Version for: {d.title}
                          </option>
                        ))}
                      </Select>
                      {!delivId && (
                        <>
                          <Input
                            required
                            placeholder="Deliverable title"
                            value={delivTitle}
                            onChange={(e) => setDelivTitle(e.target.value)}
                          />
                          <Input
                            placeholder="Deliverable scope summary"
                            value={delivDesc}
                            onChange={(e) => setDelivDesc(e.target.value)}
                          />
                        </>
                      )}
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border p-3 text-xs hover:bg-muted/40">
                        <Upload className="h-4 w-4 text-primary" />
                        <span>{delivFileUrl ? "File Attached ✓" : "Upload Deliverable File"}</span>
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) uploadDeliverableFile(f);
                          }}
                        />
                      </label>
                      <Input
                        placeholder="Preview / Deployment / Drive Link (optional)"
                        value={delivUrl}
                        onChange={(e) => setDelivUrl(e.target.value)}
                      />
                      <Textarea
                        required
                        placeholder="Version notes (what changed / ready for QC)..."
                        value={delivNotes}
                        onChange={(e) => setDelivNotes(e.target.value)}
                      />
                      <Button type="submit" disabled={busy} className="w-full">
                        <Send className="h-4 w-4" /> Submit for Art Director Review
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              )}

              <div className={`space-y-4 ${canEdit ? "lg:col-span-2" : "lg:col-span-3"}`}>
                {detail.deliverables.map((deliv) => (
                  <Card key={deliv.id} className="p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-semibold">{deliv.title}</h3>
                        <p className="text-xs text-muted-foreground">{deliv.description}</p>
                      </div>
                      <Badge
                        variant={
                          deliv.status === "client_approved" || deliv.status === "internally_approved"
                            ? "lime"
                            : deliv.status === "revision_required"
                            ? "amber"
                            : "indigo"
                        }
                      >
                        {deliv.status.replace(/_/g, " ")}
                      </Badge>
                    </div>

                    {/* Version History (never deleted) */}
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Version History ({deliv.versions.length})
                      </p>
                      {deliv.versions
                        .slice()
                        .reverse()
                        .map((v) => (
                          <div
                            key={v.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 p-3 text-xs"
                          >
                            <div>
                              <span className="font-semibold">Version v{v.versionNumber}</span>{" "}
                              <span className="text-muted-foreground">
                                · by {nameFor(v.submittedBy)} · {formatRelativeTime(v.createdAt)}
                              </span>
                              <p className="mt-0.5 text-muted-foreground">{v.notes}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              {v.fileUrl && (
                                <a
                                  href={v.fileUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-medium hover:bg-muted"
                                >
                                  File <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                              {v.externalUrl && (
                                <a
                                  href={v.externalUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-medium hover:bg-muted"
                                >
                                  Preview <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                    </div>

                    {/* Art Director QC Controls */}
                    {currentUser.roleKey === "art_director" && deliv.status === "submitted" && (
                      <div className="space-y-2 border-t border-border pt-3">
                        <Textarea
                          placeholder="Art Director review feedback or revision notes..."
                          value={reviewFeedback}
                          onChange={(e) => setReviewFeedback(e.target.value)}
                          className="min-h-[64px]"
                        />
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => handleReview(deliv.id, "revision_required")}
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Request Revision
                          </Button>
                          <Button
                            size="sm"
                            variant="lime"
                            disabled={busy}
                            onClick={() => handleReview(deliv.id, "approved")}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve Internally
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* SME Forwarding Control */}
                    {currentUser.roleKey === "sme" && deliv.status === "internally_approved" && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                        <Input
                          placeholder="Optional forwarding note for client..."
                          value={forwardNotes}
                          onChange={(e) => setForwardNotes(e.target.value)}
                          className="max-w-sm"
                        />
                        <Button
                          size="sm"
                          variant="lime"
                          disabled={busy}
                          onClick={() => handleSmeForward(deliv.id)}
                        >
                          <Send className="h-3.5 w-3.5" /> Forward to Client
                        </Button>
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            </div>
          </TabsContent>

          {/* 7. COMMENTS */}
          <TabsContent value="comments">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-primary" /> Project Discussion
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2.5 max-h-96 overflow-y-auto">
                  {detail.comments.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-start gap-3 rounded-xl border border-border p-3 text-xs"
                    >
                      <Avatar name={nameFor(c.authorId)} size="sm" />
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{nameFor(c.authorId)}</span>
                          <Badge variant={c.isInternal ? "neutral" : "lime"}>
                            {c.isInternal ? "Internal Only" : "Client Visible"}
                          </Badge>
                          <span className="text-[11px] text-muted-foreground">
                            {formatRelativeTime(c.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 text-muted-foreground">{c.body}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <form onSubmit={submitComment} className="space-y-2 border-t border-border pt-3">
                  <Textarea
                    required
                    placeholder="Write an update or review note..."
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                  />
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs">
                      <Switch checked={commentInternal} onCheckedChange={setCommentInternal} />
                      <span>
                        {commentInternal
                          ? "Internal team note (hidden from client)"
                          : "Visible to client"}
                      </span>
                    </div>
                    <Button type="submit" size="sm">
                      Post Comment
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          {/* 8. REPORTS */}
          <TabsContent value="reports">
            <div className="grid gap-6 lg:grid-cols-3">
              {canEdit && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <BarChart3 className="h-4 w-4 text-primary" /> Publish Report
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={submitReport} className="space-y-3">
                      <Input
                        required
                        placeholder="Report title"
                        value={reportTitle}
                        onChange={(e) => setReportTitle(e.target.value)}
                      />
                      <Input
                        required
                        placeholder="Platform (e.g. Meta Ads Manager)"
                        value={reportPlatform}
                        onChange={(e) => setReportPlatform(e.target.value)}
                      />
                      <Input
                        placeholder="Key metrics (e.g. ROAS: 4.1x, CTR: 2.8%)"
                        value={reportMetrics}
                        onChange={(e) => setReportMetrics(e.target.value)}
                      />
                      <Textarea
                        placeholder="Executive summary..."
                        value={reportSummary}
                        onChange={(e) => setReportSummary(e.target.value)}
                      />
                      <Input
                        placeholder="External report link (optional)"
                        value={reportUrl}
                        onChange={(e) => setReportUrl(e.target.value)}
                      />
                      <div className="flex items-center justify-between text-xs">
                        <span>Visible to Client</span>
                        <Switch
                          checked={reportClientVisible}
                          onCheckedChange={setReportClientVisible}
                        />
                      </div>
                      <Button type="submit" className="w-full">
                        Publish Report
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              )}

              <div className={`space-y-3 ${canEdit ? "lg:col-span-2" : "lg:col-span-3"}`}>
                {detail.reports.length === 0 ? (
                  <Card className="p-6 text-xs text-muted-foreground">
                    No reports linked to this project yet.
                  </Card>
                ) : (
                  detail.reports.map((rep) => (
                    <Card key={rep.id} className="p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="font-display text-base font-semibold">{rep.title}</h3>
                          <p className="text-xs text-muted-foreground">
                            {rep.platform} · {formatRelativeTime(rep.createdAt)}
                          </p>
                        </div>
                        {rep.isClientVisible && <Badge variant="lime">Client Visible</Badge>}
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {Object.entries(rep.metrics).map(([k, v]) => (
                          <div key={k} className="rounded-xl bg-muted/60 p-2.5">
                            <p className="text-[10px] uppercase text-muted-foreground">{k}</p>
                            <p className="font-display text-base font-bold">{String(v)}</p>
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">{rep.summary}</p>
                    </Card>
                  ))
                )}
              </div>
            </div>
          </TabsContent>

          {/* 9. APPROVALS & ACTIVITY */}
          <TabsContent value="approvals">
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-primary" /> Approval &amp; Review History
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {detail.approvals.map((a) => (
                    <div key={a.id} className="rounded-xl border border-border p-3">
                      <div className="flex items-center justify-between">
                        <Badge
                          variant={
                            a.decision === "approved" || a.decision === "forwarded"
                              ? "lime"
                              : "amber"
                          }
                        >
                          {a.stage.replace("_", " ")} · {a.decision}
                        </Badge>
                        <span className="text-[11px] text-muted-foreground">
                          {formatRelativeTime(a.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1.5 font-medium">{nameFor(a.actorId)}</p>
                      <p className="text-muted-foreground">{a.notes}</p>
                    </div>
                  ))}
                  {detail.reviews.map((r) => (
                    <div key={r.id} className="rounded-xl border border-border bg-muted/25 p-3">
                      <div className="flex items-center justify-between">
                        <Badge variant={r.decision === "approved" ? "lime" : "amber"}>
                          QC Review · {r.decision.replace("_", " ")}
                        </Badge>
                        <span className="text-[11px] text-muted-foreground">
                          {formatRelativeTime(r.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1.5 font-medium">{nameFor(r.reviewerId)}</p>
                      <p className="text-muted-foreground">{r.feedback}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <History className="h-4 w-4 text-primary" /> Project Activity Timeline
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {detail.activityLogs.map((log) => (
                    <div key={log.id} className="flex items-start gap-2.5 rounded-xl border border-border p-2.5">
                      <Avatar name={log.actorName} size="sm" />
                      <div className="flex-1">
                        <p className="font-semibold">{log.actorName}</p>
                        <p className="text-muted-foreground">{log.details}</p>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          {formatRelativeTime(log.createdAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>

        {/* Inline Media / Document Preview Dialog */}
        <Dialog open={Boolean(previewAsset)} onOpenChange={(o) => !o && setPreviewAsset(null)}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>{previewAsset?.title}</DialogTitle>
            </DialogHeader>
            {previewAsset?.fileUrl && previewAsset.mimeType?.startsWith("image/") && (
              <img
                src={previewAsset.fileUrl}
                alt={previewAsset.title}
                className="max-h-[70vh] w-full rounded-xl object-contain"
              />
            )}
            {previewAsset?.fileUrl && previewAsset.mimeType?.startsWith("video/") && (
              <video
                src={previewAsset.fileUrl}
                controls
                className="max-h-[70vh] w-full rounded-xl bg-black"
              />
            )}
            {previewAsset?.fileUrl &&
              !previewAsset.mimeType?.startsWith("image/") &&
              !previewAsset.mimeType?.startsWith("video/") && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 p-4 text-xs">
                    {previewAsset.category === "video" ? (
                      <Video className="h-5 w-5 text-primary" />
                    ) : (
                      <FileText className="h-5 w-5 text-primary" />
                    )}
                    <span>{previewAsset.title}</span>
                  </div>
                  <a
                    href={previewAsset.fileUrl}
                    download={previewAsset.title}
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#3E346F] px-4 text-xs font-medium text-white"
                  >
                    Download File
                  </a>
                </div>
              )}
          </DialogContent>
        </Dialog>
      </div>
    </AppShell>
  );
}

