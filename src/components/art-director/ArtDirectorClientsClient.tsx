"use client";

import React, { useState } from "react";
import { Plus, Upload, CheckCircle2, Globe, Mail, Phone, MapPin, Pencil } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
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
import { Client, ClientFileRef, WorkspaceSnapshot } from "@/types/domain";

export function ArtDirectorClientsClient({ initial }: { initial: WorkspaceSnapshot }) {
  const { toast } = useAppContext();
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, clients, profiles, projects, notifications } = snapshot;

  const teamMembers = profiles.filter((p) => p.roleKey === "team_member" && p.isActive);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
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
  const [assignedMemberIds, setAssignedMemberIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  function openCreate() {
    setEditing(null);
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
    setAssignedMemberIds(teamMembers.map((m) => m.id));
    setOpen(true);
  }

  function openEdit(c: Client) {
    setEditing(c);
    setBusinessName(c.businessName);
    setContactPerson(c.contactPerson);
    setEmail(c.email);
    setPhone(c.phone);
    setAddress(c.address);
    setWebsite(c.website ?? "");
    setLogoUrl(c.logoUrl);
    setBrandAssets(c.brandAssets);
    setReferenceFiles(c.referenceFiles);
    setRequirements(c.requirements);
    setAssignedMemberIds(c.assignedMemberIds);
    setOpen(true);
  }

  async function uploadClientFile(
    file: File,
    target: "logo" | "brand" | "ref"
  ) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("bucket", "brand-assets");
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const data = (await res.json()) as {
      url?: string;
      name?: string;
      mimeType?: string;
      size?: number;
      error?: string;
    };
    if (!res.ok || !data.url) {
      toast({ title: "Upload failed", description: data.error, variant: "error" });
      return;
    }
    if (target === "logo") {
      setLogoUrl(data.url);
    } else {
      const ref: ClientFileRef = {
        id: `${Date.now()}`,
        name: data.name || file.name,
        url: data.url,
        type: data.mimeType || file.type,
        size: data.size ?? file.size,
      };
      if (target === "brand") setBrandAssets((p) => [...p, ref]);
      else setReferenceFiles((p) => [...p, ref]);
    }
    toast({ title: "File attached", description: file.name, variant: "success" });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...(editing ? { id: editing.id } : {}),
        businessName,
        contactPerson,
        email,
        phone,
        address,
        website: website || null,
        logoUrl,
        brandAssets,
        referenceFiles,
        requirements,
        assignedMemberIds,
      };
      const res = await fetch("/api/clients", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Save failed", description: data.error, variant: "error" });
        return;
      }
      toast({
        title: editing ? "Client Updated" : "Client Onboarded",
        description: `${businessName} is now available for project creation.`,
        variant: "success",
      });
      setOpen(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  function toggleMember(id: string) {
    setAssignedMemberIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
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
            <h1 className="font-display text-2xl font-bold tracking-tight">Client Management</h1>
            <p className="text-xs text-muted-foreground">
              Onboard clients with brand assets, reference files, requirements &amp; authorized team access.
            </p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                New Client
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>{editing ? "Edit Client Record" : "Onboard New Client"}</DialogTitle>
                <DialogDescription>
                  Authorized team members assigned here immediately gain visibility to this client&apos;s projects.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Business Name *</label>
                    <Input
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g., Solaris Clean Energy"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Contact Person *</label>
                    <Input
                      required
                      value={contactPerson}
                      onChange={(e) => setContactPerson(e.target.value)}
                      placeholder="e.g., Maya Patel"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Email *</label>
                    <Input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="maya@solaris.io"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Phone Number</label>
                    <Input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 (555) 234-5678"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Business Address</label>
                    <Input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Street, City, Country"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Website (Optional)</label>
                    <Input
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="https://..."
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border p-3 text-center text-xs hover:bg-muted/40">
                    <Upload className="mb-1 h-4 w-4 text-primary" />
                    <span className="font-medium">{logoUrl ? "Logo Attached" : "Brand Logo"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) uploadClientFile(f, "logo");
                      }}
                    />
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border p-3 text-center text-xs hover:bg-muted/40">
                    <Upload className="mb-1 h-4 w-4 text-primary" />
                    <span className="font-medium">Brand Assets ({brandAssets.length})</span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) uploadClientFile(f, "brand");
                      }}
                    />
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border p-3 text-center text-xs hover:bg-muted/40">
                    <Upload className="mb-1 h-4 w-4 text-primary" />
                    <span className="font-medium">Reference Files ({referenceFiles.length})</span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) uploadClientFile(f, "ref");
                      }}
                    />
                  </label>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium">Client Requirements</label>
                  <Textarea
                    value={requirements}
                    onChange={(e) => setRequirements(e.target.value)}
                    placeholder="Brand positioning, target audience, deliverables scope..."
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium">
                    Authorized Team Members ({assignedMemberIds.length} selected)
                  </label>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {teamMembers.map((m) => {
                      const checked = assignedMemberIds.includes(m.id);
                      return (
                        <button
                          type="button"
                          key={m.id}
                          onClick={() => toggleMember(m.id)}
                          className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs ${
                            checked
                              ? "border-[#3E346F] bg-[#EADFFF]/45 font-semibold dark:bg-[#3E346F]/40"
                              : "border-border hover:bg-muted"
                          }`}
                        >
                          <span>
                            {m.fullName}{" "}
                            <span className="text-muted-foreground">
                              ({m.departmentKey?.replace("_", " ")})
                            </span>
                          </span>
                          {checked && <CheckCircle2 className="h-3.5 w-3.5 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? "Saving..." : editing ? "Save Client" : "Create Client"}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {clients.map((c) => {
            const clientProjects = projects.filter((p) => p.clientId === c.id);
            const assignedMembers = teamMembers.filter((m) =>
              c.assignedMemberIds.includes(m.id)
            );
            return (
              <Card key={c.id} className="flex flex-col justify-between p-5 space-y-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <Avatar name={c.businessName} src={c.logoUrl} size="lg" />
                      <div>
                        <h3 className="font-display text-base font-semibold">{c.businessName}</h3>
                        <p className="text-xs text-muted-foreground">{c.contactPerson}</p>
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => openEdit(c)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  <p className="text-xs text-muted-foreground line-clamp-3">{c.requirements}</p>

                  <div className="space-y-1 text-[11px] text-muted-foreground">
                    <p className="flex items-center gap-1.5">
                      <Mail className="h-3 w-3" /> {c.email}
                    </p>
                    {c.phone && (
                      <p className="flex items-center gap-1.5">
                        <Phone className="h-3 w-3" /> {c.phone}
                      </p>
                    )}
                    {c.address && (
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-3 w-3" /> {c.address}
                      </p>
                    )}
                    {c.website && (
                      <p className="flex items-center gap-1.5 text-primary">
                        <Globe className="h-3 w-3" /> {c.website}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-2 border-t border-border pt-3 text-xs">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground">
                      Brand Assets: <strong>{c.brandAssets.length}</strong> · Refs:{" "}
                      <strong>{c.referenceFiles.length}</strong>
                    </span>
                    <Badge variant="lime">{clientProjects.length} projects</Badge>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {assignedMembers.map((m) => (
                      <Badge key={m.id} variant="indigo">
                        {m.fullName.split(" ")[0]}
                      </Badge>
                    ))}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}

