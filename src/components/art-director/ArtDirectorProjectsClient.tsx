"use client";

import React, { useState } from "react";
import { Plus, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProjectCard } from "@/components/projects/ProjectCard";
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
import {
  DEPARTMENT_META,
  DepartmentKey,
  ProjectPriority,
  WorkspaceSnapshot,
} from "@/types/domain";

export function ArtDirectorProjectsClient({ initial }: { initial: WorkspaceSnapshot }) {
  const { toast } = useAppContext();
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, clients, projects, services, profiles, notifications } = snapshot;

  const enabledServices = services.filter((s) => s.isEnabled);
  const teamMembers = profiles.filter(
    (p) => (p.roleKey === "team_member" || p.roleKey === "art_director") && p.isActive
  );

  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [requirements, setRequirements] = useState("");
  const [priority, setPriority] = useState<ProjectPriority>("high");
  const [deadline, setDeadline] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  function toggleService(id: string) {
    setSelectedServices((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          title,
          description,
          requirements,
          priority,
          deadline: deadline ? new Date(deadline).toISOString() : null,
          serviceIds: selectedServices,
          ownerId: ownerId || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Creation failed", description: data.error, variant: "error" });
        return;
      }
      toast({
        title: "Project Published",
        description: ownerId
          ? `"${title}" assigned and live.`
          : `"${title}" is now available in the Team Marketplace.`,
        variant: "success",
      });
      setTitle("");
      setDescription("");
      setRequirements("");
      setSelectedServices([]);
      setOwnerId("");
      setOpen(false);
      await refresh();
    } finally {
      setCreating(false);
    }
  }

  const available = projects.filter((p) => p.status === "available");
  const active = projects.filter(
    (p) => p.status !== "available" && p.status !== "completed"
  );
  const completed = projects.filter((p) => p.status === "completed");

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
              Projects &amp; Allocation
            </h1>
            <p className="text-xs text-muted-foreground">
              Launch client projects with dynamic service tags, assign owners, or open to the team marketplace.
            </p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="h-4 w-4" />
                Create Project
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>Create New Client Project</DialogTitle>
                <DialogDescription>
                  Select required services from the active catalogue. Leave Owner blank to publish to the Team Marketplace.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreate} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Client *</label>
                    <Select
                      value={clientId}
                      onChange={(e) => setClientId(e.target.value)}
                      required
                    >
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.businessName}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Project Title *</label>
                    <Input
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g., Spring Product Video Suite"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Priority</label>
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
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Deadline</label>
                    <Input
                      type="date"
                      value={deadline}
                      onChange={(e) => setDeadline(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Owner (Optional)</label>
                    <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                      <option value="">Open Marketplace (Unclaimed)</option>
                      {teamMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium">Summary</label>
                  <Input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Concise one-line overview"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium">Creative &amp; Technical Requirements</label>
                  <Textarea
                    value={requirements}
                    onChange={(e) => setRequirements(e.target.value)}
                    placeholder="Deliverable specs, formats, brand guardrails..."
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-medium">
                    Required Services ({selectedServices.length} selected)
                  </label>
                  <div className="max-h-48 space-y-3 overflow-y-auto rounded-xl border border-border p-3">
                    {(["content_creator", "web_developer", "marketing"] as DepartmentKey[]).map(
                      (dept) => {
                        const list = enabledServices.filter((s) => s.departmentKey === dept);
                        if (list.length === 0) return null;
                        return (
                          <div key={dept} className="space-y-1.5">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              {DEPARTMENT_META[dept].label}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {list.map((svc) => {
                                const active = selectedServices.includes(svc.id);
                                return (
                                  <button
                                    type="button"
                                    key={svc.id}
                                    onClick={() => toggleService(svc.id)}
                                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                                      active
                                        ? "border-[#3E346F] bg-[#3E346F] text-white"
                                        : "border-border bg-surface hover:bg-muted"
                                    }`}
                                  >
                                    {active && <CheckCircle2 className="h-3 w-3" />}
                                    {svc.name}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }
                    )}
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={creating}>
                    {creating ? "Creating..." : "Publish Project"}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <Tabs defaultValue="all">
          <TabsList>
            <TabsTrigger value="all">All ({projects.length})</TabsTrigger>
            <TabsTrigger value="available">Available ({available.length})</TabsTrigger>
            <TabsTrigger value="active">Active ({active.length})</TabsTrigger>
            <TabsTrigger value="completed">Completed ({completed.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="all">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {projects.map((p) => (
                <ProjectCard key={p.id} project={p} canClaim={true} onClaimed={refresh} />
              ))}
            </div>
          </TabsContent>
          <TabsContent value="available">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {available.map((p) => (
                <ProjectCard key={p.id} project={p} canClaim={true} onClaimed={refresh} />
              ))}
            </div>
          </TabsContent>
          <TabsContent value="active">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {active.map((p) => (
                <ProjectCard key={p.id} project={p} canClaim={false} onClaimed={refresh} />
              ))}
            </div>
          </TabsContent>
          <TabsContent value="completed">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {completed.map((p) => (
                <ProjectCard key={p.id} project={p} canClaim={false} onClaimed={refresh} />
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}

