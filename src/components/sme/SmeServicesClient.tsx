"use client";

import React, { useState } from "react";
import { Plus, Pencil } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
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
import { DEPARTMENT_META, DepartmentKey, ServiceItem, WorkspaceSnapshot } from "@/types/domain";

export function SmeServicesClient({ initial }: { initial: WorkspaceSnapshot }) {
  const { toast } = useAppContext();
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, departments, services, notifications } = snapshot;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [deptKey, setDeptKey] = useState<DepartmentKey>("content_creator");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  function openCreate() {
    setEditing(null);
    setDeptKey("content_creator");
    setName("");
    setDescription("");
    setModalOpen(true);
  }

  function openEdit(svc: ServiceItem) {
    setEditing(svc);
    setDeptKey(svc.departmentKey);
    setName(svc.name);
    setDescription(svc.description);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/sme/services", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editing
            ? {
                id: editing.id,
                departmentKey: deptKey,
                name,
                description,
                isEnabled: editing.isEnabled,
              }
            : { departmentKey: deptKey, name, description, isEnabled: true }
        ),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Save failed", description: data.error, variant: "error" });
        return;
      }
      toast({
        title: editing ? "Service Updated" : "Service Added",
        description: `"${name}" is now live in the service catalogue.`,
        variant: "success",
      });
      setModalOpen(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function toggleService(svc: ServiceItem) {
    const res = await fetch("/api/sme/services", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: svc.id,
        departmentKey: svc.departmentKey,
        name: svc.name,
        description: svc.description,
        isEnabled: !svc.isEnabled,
      }),
    });
    if (res.ok) {
      toast({
        title: !svc.isEnabled ? "Service Enabled" : "Service Disabled",
        description: svc.name,
        variant: "success",
      });
      await refresh();
    }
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
              Services &amp; Department Catalogue
            </h1>
            <p className="text-xs text-muted-foreground">
              Add, edit, enable, or disable agency services dynamically without touching code.
            </p>
          </div>
          <Dialog open={modalOpen} onOpenChange={setModalOpen}>
            <DialogTrigger asChild>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Add Service
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editing ? "Edit Service" : "Add New Service"}</DialogTitle>
                <DialogDescription>
                  Enabled services appear immediately in Art Director project creation.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSave} className="space-y-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Department Category</label>
                  <Select
                    value={deptKey}
                    onChange={(e) => setDeptKey(e.target.value as DepartmentKey)}
                  >
                    <option value="content_creator">Content Creator</option>
                    <option value="web_developer">Web Developer</option>
                    <option value="marketing">Marketing</option>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Service Name</label>
                  <Input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., 3D Product Rendering"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Description</label>
                  <Input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Short scope summary"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? "Saving..." : "Save Service"}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {departments.map((dept) => {
            const deptServices = services.filter((s) => s.departmentKey === dept.key);
            return (
              <Card key={dept.id} className="flex flex-col">
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle>{DEPARTMENT_META[dept.key].label}</CardTitle>
                    <Badge variant="indigo">
                      {deptServices.filter((s) => s.isEnabled).length}/{deptServices.length} active
                    </Badge>
                  </div>
                  <CardDescription>{dept.description}</CardDescription>
                </CardHeader>
                <CardContent className="divide-y divide-border pt-2">
                  {deptServices.map((svc) => (
                    <div
                      key={svc.id}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          className={`font-medium ${
                            svc.isEnabled ? "text-foreground" : "text-muted-foreground line-through"
                          }`}
                        >
                          {svc.name}
                        </p>
                        {svc.description && (
                          <p className="truncate text-[11px] text-muted-foreground">
                            {svc.description}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEdit(svc)}
                          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          aria-label={`Edit ${svc.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <Switch
                          checked={svc.isEnabled}
                          onCheckedChange={() => toggleService(svc)}
                        />
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}

