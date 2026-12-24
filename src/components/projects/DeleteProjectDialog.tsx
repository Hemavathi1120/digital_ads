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

interface TileDeleteButtonProps {
  ariaLabel: string;
  onClick: () => void;
}

export function TileDeleteButton({ ariaLabel, onClick }: TileDeleteButtonProps) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      aria-label={ariaLabel}
      title="Delete"
      className="flex h-7 w-7 items-center justify-center rounded-full border border-border/80 bg-surface/85 text-muted-foreground shadow-2xs backdrop-blur-md transition-colors hover:border-rose-400/60 hover:bg-rose-500/15 hover:text-rose-600 dark:bg-[#15121F]/80 dark:hover:text-rose-400"
    >
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );
}

interface ConfirmDeleteModalProps {
  open: boolean;
  title: string;
  targetName: string;
  descriptionSuffix: string;
  confirmLabel: string;
  successTitle: string;
  endpoint: string;
  overlayClassName?: string;
  contentClassName?: string;
  onClose: () => void;
  onDeleted: () => Promise<void> | void;
}

function ConfirmDeleteModal({
  open,
  title,
  targetName,
  descriptionSuffix,
  confirmLabel,
  successTitle,
  endpoint,
  overlayClassName,
  contentClassName,
  onClose,
  onDeleted,
}: ConfirmDeleteModalProps) {
  const { toast } = useAppContext();
  const [deleting, setDeleting] = useState(false);

  async function confirmDelete() {
    setDeleting(true);
    try {
      const res = await fetch(endpoint, { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({
          title: "Delete failed",
          description: data.error ?? "Unable to complete deletion",
          variant: "error",
        });
        return;
      }
      toast({
        title: successTitle,
        description: `"${targetName}" has been permanently removed.`,
        variant: "success",
      });
      onClose();
      await onDeleted();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && !deleting && onClose()}>
      <DialogContent
        overlayClassName={overlayClassName}
        className={contentClassName ?? "max-w-md rounded-3xl"}
      >
        <DialogHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-2xl border border-rose-300/60 bg-rose-500/10 text-rose-600 dark:border-rose-700/50 dark:text-rose-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Are you sure you want to permanently delete{" "}
            <strong className="text-foreground">{targetName}</strong>?{" "}
            {descriptionSuffix}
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
            {deleting ? "Deleting..." : confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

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
  return (
    <ConfirmDeleteModal
      open={Boolean(project)}
      title="Delete Project"
      targetName={project?.title || project?.client?.businessName || "Project"}
      descriptionSuffix="All assets, prompts, comments, and deliverables inside this project will be removed. The static client business profile will remain intact."
      confirmLabel="Delete Project"
      successTitle="Project Deleted"
      endpoint={project ? `/api/projects/${project.id}` : ""}
      onClose={onClose}
      onDeleted={onDeleted}
    />
  );
}

interface DeleteClientDialogProps {
  client: {
    id: string;
    businessName: string;
  } | null;
  projectCount?: number;
  onClose: () => void;
  onDeleted: () => Promise<void> | void;
}

export function DeleteClientDialog({
  client,
  projectCount = 0,
  onClose,
  onDeleted,
}: DeleteClientDialogProps) {
  return (
    <ConfirmDeleteModal
      open={Boolean(client)}
      title="Delete Client"
      targetName={client?.businessName || "Client"}
      descriptionSuffix={
        projectCount > 0
          ? `This will permanently remove the client profile along with all ${projectCount} linked project${projectCount === 1 ? "" : "s"} and production assets.`
          : "This will permanently remove the client profile and its brand details."
      }
      confirmLabel="Delete Client"
      successTitle="Client Deleted"
      endpoint={client ? `/api/clients?id=${encodeURIComponent(client.id)}` : ""}
      onClose={onClose}
      onDeleted={onDeleted}
    />
  );
}

interface DeleteMemberDialogProps {
  member: {
    id: string;
    fullName: string;
    email: string;
  } | null;
  onClose: () => void;
  onDeleted: () => Promise<void> | void;
}

export function DeleteMemberDialog({
  member,
  onClose,
  onDeleted,
}: DeleteMemberDialogProps) {
  return (
    <ConfirmDeleteModal
      open={Boolean(member)}
      title="Delete Member"
      targetName={member?.fullName || member?.email || "Member"}
      descriptionSuffix="This will permanently revoke their portal access and remove their member account. Existing project records and activity history will stay preserved."
      confirmLabel="Delete Member"
      successTitle="Member Deleted"
      endpoint={member ? `/api/users?userId=${encodeURIComponent(member.id)}` : ""}
      onClose={onClose}
      onDeleted={onDeleted}
    />
  );
}

interface DeleteDeliverableDialogProps {
  projectId: string;
  deliverable: {
    id: string;
    title: string;
  } | null;
  onClose: () => void;
  onDeleted: () => Promise<void> | void;
}

export function DeleteDeliverableDialog({
  projectId,
  deliverable,
  onClose,
  onDeleted,
}: DeleteDeliverableDialogProps) {
  return (
    <ConfirmDeleteModal
      open={Boolean(deliverable)}
      title="Delete Review Submission"
      targetName={deliverable?.title || "Submission"}
      descriptionSuffix="This submission tile along with all of its versions and review history will be permanently removed."
      confirmLabel="Delete Submission"
      successTitle="Submission Deleted"
      endpoint={
        deliverable
          ? `/api/projects/${encodeURIComponent(projectId)}/deliverables?deliverableId=${encodeURIComponent(deliverable.id)}`
          : ""
      }
      overlayClassName="z-[80]"
      contentClassName="z-[80] max-w-md rounded-3xl"
      onClose={onClose}
      onDeleted={onDeleted}
    />
  );
}
