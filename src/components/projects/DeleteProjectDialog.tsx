"use client";

import React, { useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAppContext } from "@/components/providers/AppProviders";

interface DeleteProjectDialogProps {
  project: {
    id: string;
    title: string;
    client?: { businessName?: string | null } | null;
  } | null;
  onClose: () => void;
  onDeleted: () => Promise<void> | void;
}

export function DeleteProjectDialog({
  project,
  onClose,
  onDeleted,
}: DeleteProjectDialogProps) {
  const { toast } = useAppContext();
  const [deleting, setDeleting] = useState(false);

  async function confirmDelete() {
    if (!project) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({
          title: "Delete failed",
          description: data.error ?? "Unable to delete project",
          variant: "error",
        });
        return;
      }
      toast({
        title: "Project Deleted",
        description: `"${project.title}" has been permanently removed.`,
        variant: "success",
      });
      onClose();
      await onDeleted();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Dialog open={Boolean(project)} onOpenChange={(open) => !open && !deleting && onClose()}>
      <DialogContent className="max-w-md rounded-3xl">
        <DialogHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-2xl border border-rose-300/60 bg-rose-500/10 text-rose-600 dark:border-rose-700/50 dark:text-rose-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <DialogTitle>Delete Project</DialogTitle>
          <DialogDescription>
            Are you sure you want to permanently delete{" "}
            <strong className="text-foreground">
              {project?.title || project?.client?.businessName}
            </strong>
            ? All assets, prompts, comments, and deliverables inside this project will be removed. The static client business profile will remain intact.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={deleting} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleting}
            onClick={() => void confirmDelete()}
          >
            <Trash2 className="mr-1.5 h-3.5 w-3.5" />
            {deleting ? "Deleting..." : "Delete Project"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
