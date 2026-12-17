import crypto from "node:crypto";
import { emitPreviewChange, getPreviewDb } from "./preview-store";
import { hashPassword } from "@/lib/auth/crypto";
import {
  ActivityLog,
  ApprovalRecord,
  ApprovedUserInvitation,
  AssetCategory,
  AssetItem,
  Client,
  ClientFileRef,
  CommentItem,
  Deliverable,
  DeliverableVersion,
  DepartmentKey,
  EnrichedProject,
  NotificationItem,
  Profile,
  ProjectDetailSnapshot,
  ProjectPriority,
  ProjectStatus,
  PromptRecord,
  ReportItem,
  ReviewItem,
  RoleKey,
  ServiceItem,
  TaskItem,
  TaskStatus,
  WorkspaceSnapshot,
} from "@/types/domain";

function enrichProjects(projects = getPreviewDb().projects): EnrichedProject[] {
  const db = getPreviewDb();
  return projects.map((p) => {
    const client = db.clients.find((c) => c.id === p.clientId) ?? null;
    const owner = p.ownerId ? db.profiles.find((u) => u.id === p.ownerId) ?? null : null;
    const collaborators = p.collaboratorIds
      .map((id) => db.profiles.find((u) => u.id === id))
      .filter((u): u is Profile => Boolean(u));
    const services = p.serviceIds
      .map((id) => db.services.find((s) => s.id === id))
      .filter((s): s is ServiceItem => Boolean(s));
    return { ...p, client, owner, collaborators, services };
  });
}

function canAccessClient(user: Profile, client: Client): boolean {
  if (user.roleKey === "sme" || user.roleKey === "art_director") return true;
  if (user.roleKey === "client") {
    return client.assignedMemberIds.includes(user.id) || user.clientId === client.id;
  }
  return client.assignedMemberIds.includes(user.id);
}

function canEditProject(user: Profile, projectId: string): boolean {
  if (user.roleKey === "sme" || user.roleKey === "art_director") return true;
  if (user.roleKey !== "team_member") return false;
  const project = getPreviewDb().projects.find((p) => p.id === projectId);
  if (!project) return false;
  return project.ownerId === user.id || project.collaboratorIds.includes(user.id);
}

function pushActivity(
  actor: Profile,
  action: string,
  details: string,
  projectId: string | null,
  clientId: string | null
) {
  const db = getPreviewDb();
  const entry: ActivityLog = {
    id: crypto.randomUUID(),
    projectId,
    clientId,
    actorId: actor.id,
    actorName: actor.fullName,
    action,
    details,
    createdAt: new Date().toISOString(),
  };
  db.activityLogs.unshift(entry);
  if (projectId) {
    const proj = db.projects.find((p) => p.id === projectId);
    if (proj) {
      proj.lastActivityAt = entry.createdAt;
      proj.updatedAt = entry.createdAt;
    }
  }
}

function pushNotification(
  userId: string,
  title: string,
  message: string,
  type: NotificationItem["type"],
  projectId: string | null,
  link: string | null
) {
  const db = getPreviewDb();
  db.notifications.unshift({
    id: crypto.randomUUID(),
    userId,
    projectId,
    title,
    message,
    type,
    isRead: false,
    link,
    createdAt: new Date().toISOString(),
  });
}

export function previewGetWorkspaceSnapshot(user: Profile): WorkspaceSnapshot {
  const db = getPreviewDb();
  const authorizedClients = db.clients.filter((c) => canAccessClient(user, c));
  const authorizedClientIds = new Set(authorizedClients.map((c) => c.id));
  const authorizedProjects = enrichProjects(
    db.projects.filter((p) => authorizedClientIds.has(p.clientId))
  );
  const authorizedProjectIds = new Set(authorizedProjects.map((p) => p.id));

  const profiles =
    user.roleKey === "client"
      ? db.profiles.filter((p) => p.id === user.id)
      : db.profiles;

  const invitations = user.roleKey === "sme" ? db.invitations : [];

  const notifications = db.notifications
    .filter((n) => n.userId === user.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const activityLogs = db.activityLogs
    .filter((a) => {
      if (user.roleKey === "sme" || user.roleKey === "art_director") return true;
      if (user.roleKey === "client") {
        return (
          a.projectId !== null &&
          authorizedProjectIds.has(a.projectId) &&
          ["forwarded_to_client", "client_approved", "client_requested_revision", "created_project"].includes(a.action)
        );
      }
      return (
        (a.projectId && authorizedProjectIds.has(a.projectId)) ||
        (a.clientId && authorizedClientIds.has(a.clientId))
      );
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    mode: "preview",
    currentUser: user,
    profiles,
    invitations,
    departments: db.departments,
    services: db.services,
    clients: authorizedClients,
    projects: authorizedProjects,
    notifications,
    activityLogs,
  };
}

export function previewGetProjectDetail(
  projectId: string,
  user: Profile
): ProjectDetailSnapshot | null {
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) return null;
  const client = db.clients.find((c) => c.id === project.clientId);
  if (!client || !canAccessClient(user, client)) return null;

  const [enriched] = enrichProjects([project]);
  const isClient = user.roleKey === "client";

  const deliverables = db.deliverables
    .filter((d) => d.projectId === projectId)
    .filter((d) => !isClient || d.status === "sent_to_client" || d.status === "client_approved");

  const assets = db.assets
    .filter((a) => a.projectId === projectId)
    .filter((a) => !isClient || a.isClientVisible);

  const comments = db.comments
    .filter((c) => c.projectId === projectId)
    .filter((c) => !isClient || !c.isInternal)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const reports = db.reports
    .filter((r) => r.projectId === projectId)
    .filter((r) => !isClient || r.isClientVisible);

  const approvals = db.approvals
    .filter((a) => a.projectId === projectId)
    .filter((a) => !isClient || a.stage === "sme_forward" || a.stage === "client")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const activityLogs = db.activityLogs
    .filter((l) => l.projectId === projectId)
    .filter(
      (l) =>
        !isClient ||
        ["forwarded_to_client", "client_approved", "client_requested_revision", "created_project"].includes(l.action)
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    project: enriched,
    tasks: isClient ? [] : db.tasks.filter((t) => t.projectId === projectId),
    assets,
    prompts: isClient ? [] : db.prompts.filter((p) => p.projectId === projectId),
    deliverables,
    comments,
    reviews: isClient
      ? []
      : db.reviews
          .filter((r) => r.projectId === projectId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    approvals,
    reports,
    activityLogs,
  };
}

export function previewClaimProject(projectId: string, user: Profile): EnrichedProject {
  if (user.roleKey === "client") {
    throw new Error("Clients cannot claim projects");
  }
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");
  const client = db.clients.find((c) => c.id === project.clientId);
  if (!client || !canAccessClient(user, client)) {
    throw new Error("You are not authorized for this client");
  }
  // Atomic check-and-set in Node single-threaded execution
  if (project.status !== "available" || project.ownerId !== null) {
    throw new Error("CONFLICT: This project has already been claimed by another member");
  }
  const ts = new Date().toISOString();
  project.ownerId = user.id;
  project.status = "claimed";
  project.claimedAt = ts;
  project.progress = Math.max(project.progress, 15);
  project.updatedAt = ts;
  project.lastActivityAt = ts;

  pushActivity(
    user,
    "claimed_project",
    `${user.fullName} claimed "${project.title}"`,
    project.id,
    project.clientId
  );

  for (const ad of db.profiles.filter((p) => p.roleKey === "art_director" && p.isActive)) {
    pushNotification(
      ad.id,
      "Project Claimed",
      `${user.fullName} claimed "${project.title}"`,
      "info",
      project.id,
      `/projects/${project.id}`
    );
  }

  emitPreviewChange("project_claimed");
  return enrichProjects([project])[0];
}

export function previewUpdateProject(
  projectId: string,
  user: Profile,
  patch: {
    status?: ProjectStatus;
    progress?: number;
    blockingReason?: string | null;
    ownerId?: string | null;
    collaboratorIds?: string[];
    priority?: ProjectPriority;
    deadline?: string | null;
  }
): EnrichedProject {
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");
  if (!canEditProject(user, projectId)) {
    throw new Error("Only the project owner, collaborators, Art Director, or SME can update this project");
  }

  const isDirectorOrSme = user.roleKey === "art_director" || user.roleKey === "sme";

  if (patch.ownerId !== undefined && isDirectorOrSme) {
    project.ownerId = patch.ownerId;
    if (patch.ownerId && project.status === "available") {
      project.status = "claimed";
      project.claimedAt = new Date().toISOString();
      project.progress = Math.max(project.progress, 15);
    }
    if (patch.ownerId) {
      const targetUser = db.profiles.find((p) => p.id === patch.ownerId);
      pushActivity(
        user,
        "assigned_owner",
        `Assigned "${project.title}" to ${targetUser?.fullName ?? "team member"}`,
        project.id,
        project.clientId
      );
      if (targetUser) {
        pushNotification(
          targetUser.id,
          "Project Assigned",
          `${user.fullName} assigned "${project.title}" to you.`,
          "info",
          project.id,
          `/projects/${project.id}`
        );
      }
    }
  }

  if (patch.collaboratorIds !== undefined && isDirectorOrSme) {
    project.collaboratorIds = patch.collaboratorIds.filter((id) => id !== project.ownerId);
    pushActivity(
      user,
      "updated_collaborators",
      `Updated collaborators on "${project.title}"`,
      project.id,
      project.clientId
    );
  }

  if (patch.status !== undefined) {
    const allowedTeamStatuses: ProjectStatus[] = ["in_progress", "submitted"];
    if (!isDirectorOrSme && !allowedTeamStatuses.includes(patch.status)) {
      throw new Error("Insufficient role to transition to this status");
    }
    project.status = patch.status;
    if (patch.status === "in_progress" && project.progress < 30) {
      project.progress = 30;
    }
    pushActivity(
      user,
      "status_changed",
      `Updated "${project.title}" status to ${patch.status.replace(/_/g, " ")}`,
      project.id,
      project.clientId
    );
  }

  if (patch.progress !== undefined) {
    project.progress = Math.min(100, Math.max(0, Math.round(patch.progress)));
  }
  if (patch.blockingReason !== undefined) {
    project.blockingReason = patch.blockingReason || null;
  }
  if (patch.priority !== undefined && isDirectorOrSme) {
    project.priority = patch.priority;
  }
  if (patch.deadline !== undefined && isDirectorOrSme) {
    project.deadline = patch.deadline;
  }

  project.updatedAt = new Date().toISOString();
  project.lastActivityAt = project.updatedAt;
  emitPreviewChange("project_updated");
  return enrichProjects([project])[0];
}

export function previewCreateClient(
  user: Profile,
  input: {
    businessName: string;
    contactPerson: string;
    email: string;
    phone: string;
    address: string;
    website?: string | null;
    logoUrl?: string | null;
    brandAssets?: ClientFileRef[];
    referenceFiles?: ClientFileRef[];
    requirements: string;
    assignedMemberIds: string[];
  }
): Client {
  if (user.roleKey !== "art_director" && user.roleKey !== "sme") {
    throw new Error("Only Art Directors and SMEs can create clients");
  }
  const db = getPreviewDb();
  const ts = new Date().toISOString();
  const client: Client = {
    id: crypto.randomUUID(),
    businessName: input.businessName.trim(),
    contactPerson: input.contactPerson.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    address: input.address.trim(),
    website: input.website?.trim() || null,
    logoUrl: input.logoUrl || null,
    brandAssets: input.brandAssets ?? [],
    referenceFiles: input.referenceFiles ?? [],
    requirements: input.requirements.trim(),
    createdBy: user.id,
    isActive: true,
    assignedMemberIds: input.assignedMemberIds,
    createdAt: ts,
    updatedAt: ts,
  };
  db.clients.unshift(client);
  pushActivity(
    user,
    "created_client",
    `Onboarded client "${client.businessName}"`,
    null,
    client.id
  );
  emitPreviewChange("client_created");
  return client;
}

export function previewUpdateClient(
  user: Profile,
  clientId: string,
  input: Partial<Omit<Client, "id" | "createdAt">>
): Client {
  if (user.roleKey !== "art_director" && user.roleKey !== "sme") {
    throw new Error("Only Art Directors and SMEs can update clients");
  }
  const db = getPreviewDb();
  const client = db.clients.find((c) => c.id === clientId);
  if (!client) throw new Error("Client not found");
  Object.assign(client, input, { updatedAt: new Date().toISOString() });
  pushActivity(user, "updated_client", `Updated client "${client.businessName}"`, null, client.id);
  emitPreviewChange("client_updated");
  return client;
}

export function previewCreateProject(
  user: Profile,
  input: {
    clientId: string;
    title: string;
    description: string;
    requirements: string;
    priority: ProjectPriority;
    deadline: string | null;
    serviceIds: string[];
    ownerId?: string | null;
  }
): EnrichedProject {
  if (user.roleKey !== "art_director" && user.roleKey !== "sme") {
    throw new Error("Only Art Directors and SMEs can create projects");
  }
  const db = getPreviewDb();
  const client = db.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Client not found");

  const ts = new Date().toISOString();
  const assignedOwner = input.ownerId || null;
  const project = {
    id: crypto.randomUUID(),
    clientId: client.id,
    title: input.title.trim(),
    description: input.description.trim(),
    requirements: input.requirements.trim(),
    priority: input.priority,
    status: (assignedOwner ? "claimed" : "available") as ProjectStatus,
    progress: assignedOwner ? 15 : 5,
    deadline: input.deadline,
    ownerId: assignedOwner,
    claimedAt: assignedOwner ? ts : null,
    createdBy: user.id,
    blockingReason: null,
    lastActivityAt: ts,
    serviceIds: input.serviceIds,
    collaboratorIds: [],
    createdAt: ts,
    updatedAt: ts,
  };
  db.projects.unshift(project);
  pushActivity(
    user,
    "created_project",
    `Created project "${project.title}" for ${client.businessName}`,
    project.id,
    client.id
  );

  for (const memberId of client.assignedMemberIds) {
    const member = db.profiles.find((p) => p.id === memberId);
    if (member && member.roleKey === "team_member" && member.isActive) {
      pushNotification(
        memberId,
        assignedOwner === memberId ? "Project Assigned to You" : "New Available Project",
        `"${project.title}" for ${client.businessName} is live.`,
        "info",
        project.id,
        `/projects/${project.id}`
      );
    }
  }

  emitPreviewChange("project_created");
  return enrichProjects([project])[0];
}

export function previewCreateTask(
  projectId: string,
  user: Profile,
  input: { title: string; description: string; assignedTo?: string | null; dueDate?: string | null }
): TaskItem {
  if (!canEditProject(user, projectId)) throw new Error("Forbidden");
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");

  const ts = new Date().toISOString();
  const task: TaskItem = {
    id: crypto.randomUUID(),
    projectId,
    title: input.title.trim(),
    description: input.description.trim(),
    status: "todo",
    assignedTo: input.assignedTo ?? user.id,
    dueDate: input.dueDate ?? null,
    sortOrder: db.tasks.filter((t) => t.projectId === projectId).length + 1,
    createdBy: user.id,
    createdAt: ts,
    updatedAt: ts,
  };
  db.tasks.push(task);
  pushActivity(user, "created_task", `Added task "${task.title}"`, projectId, project.clientId);
  emitPreviewChange("task_created");
  return task;
}

export function previewUpdateTask(
  taskId: string,
  user: Profile,
  status: TaskStatus
): TaskItem {
  const db = getPreviewDb();
  const task = db.tasks.find((t) => t.id === taskId);
  if (!task) throw new Error("Task not found");
  if (!canEditProject(user, task.projectId)) throw new Error("Forbidden");
  task.status = status;
  task.updatedAt = new Date().toISOString();
  const project = db.projects.find((p) => p.id === task.projectId);
  if (project) {
    const projectTasks = db.tasks.filter((t) => t.projectId === project.id);
    const doneCount = projectTasks.filter((t) => t.status === "done").length;
    if (projectTasks.length > 0 && project.status === "in_progress") {
      project.progress = Math.max(project.progress, Math.round(25 + (doneCount / projectTasks.length) * 50));
    }
    pushActivity(
      user,
      "updated_task",
      `Marked task "${task.title}" as ${status.replace(/_/g, " ")}`,
      project.id,
      project.clientId
    );
  }
  emitPreviewChange("task_updated");
  return task;
}

export function previewCreateAsset(
  projectId: string,
  user: Profile,
  input: {
    title: string;
    category: AssetCategory;
    fileUrl?: string | null;
    externalUrl?: string | null;
    toolName?: string | null;
    mimeType?: string | null;
    fileSize?: number | null;
    isClientVisible?: boolean;
  }
): AssetItem {
  if (!canEditProject(user, projectId)) throw new Error("Forbidden");
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");

  const asset: AssetItem = {
    id: crypto.randomUUID(),
    projectId,
    clientId: project.clientId,
    title: input.title.trim(),
    category: input.category,
    fileUrl: input.fileUrl ?? null,
    storagePath: null,
    externalUrl: input.externalUrl ?? null,
    toolName: input.toolName ?? null,
    mimeType: input.mimeType ?? null,
    fileSize: input.fileSize ?? null,
    uploadedBy: user.id,
    isClientVisible: Boolean(input.isClientVisible),
    createdAt: new Date().toISOString(),
  };
  db.assets.unshift(asset);
  pushActivity(user, "uploaded_asset", `Added asset "${asset.title}"`, projectId, project.clientId);
  emitPreviewChange("asset_created");
  return asset;
}

export function previewCreatePrompt(
  projectId: string,
  user: Profile,
  input: {
    title: string;
    promptText: string;
    aiTool: string;
    model: string;
    settings: Record<string, string | number | boolean>;
    outputSummary: string;
    outputUrl?: string | null;
  }
): PromptRecord {
  if (!canEditProject(user, projectId)) throw new Error("Forbidden");
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");

  const existingSameTitle = db.prompts.filter(
    (p) => p.projectId === projectId && p.title.toLowerCase() === input.title.trim().toLowerCase()
  );

  const prompt: PromptRecord = {
    id: crypto.randomUUID(),
    projectId,
    title: input.title.trim(),
    promptText: input.promptText.trim(),
    aiTool: input.aiTool,
    model: input.model.trim(),
    settings: input.settings,
    outputSummary: input.outputSummary.trim(),
    outputUrl: input.outputUrl || null,
    version: existingSameTitle.length + 1,
    createdBy: user.id,
    createdAt: new Date().toISOString(),
  };
  db.prompts.unshift(prompt);
  pushActivity(
    user,
    "logged_prompt",
    `Logged ${prompt.aiTool} prompt "${prompt.title}" (v${prompt.version})`,
    projectId,
    project.clientId
  );
  emitPreviewChange("prompt_created");
  return prompt;
}

export function previewSubmitDeliverable(
  projectId: string,
  user: Profile,
  input: {
    deliverableId?: string | null;
    title: string;
    description: string;
    fileUrl?: string | null;
    externalUrl?: string | null;
    notes: string;
  }
): Deliverable {
  if (!canEditProject(user, projectId)) throw new Error("Forbidden");
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");

  const ts = new Date().toISOString();
  let deliverable = input.deliverableId
    ? db.deliverables.find((d) => d.id === input.deliverableId && d.projectId === projectId)
    : undefined;

  if (!deliverable) {
    deliverable = {
      id: crypto.randomUUID(),
      projectId,
      title: input.title.trim(),
      description: input.description.trim(),
      currentVersionId: null,
      status: "submitted",
      createdBy: user.id,
      createdAt: ts,
      updatedAt: ts,
      versions: [],
    };
    db.deliverables.unshift(deliverable);
  }

  const nextVersionNumber =
    deliverable.versions.reduce((max, v) => Math.max(max, v.versionNumber), 0) + 1;
  const version: DeliverableVersion = {
    id: crypto.randomUUID(),
    deliverableId: deliverable.id,
    projectId,
    versionNumber: nextVersionNumber,
    fileUrl: input.fileUrl || null,
    externalUrl: input.externalUrl || null,
    notes: input.notes.trim(),
    submittedBy: user.id,
    createdAt: ts,
  };
  // Never delete previous versions
  deliverable.versions.push(version);
  deliverable.currentVersionId = version.id;
  deliverable.status = "submitted";
  deliverable.updatedAt = ts;

  project.status = "art_director_review";
  project.progress = Math.max(project.progress, 75);
  project.blockingReason = null;

  pushActivity(
    user,
    "submitted_deliverable",
    `Submitted v${nextVersionNumber} of "${deliverable.title}" for Art Director review`,
    projectId,
    project.clientId
  );

  for (const ad of db.profiles.filter((p) => p.roleKey === "art_director" && p.isActive)) {
    pushNotification(
      ad.id,
      "Deliverable Ready for Review",
      `${user.fullName} submitted "${deliverable.title}" v${nextVersionNumber} on "${project.title}".`,
      "info",
      projectId,
      `/projects/${projectId}`
    );
  }

  emitPreviewChange("deliverable_submitted");
  return deliverable;
}

export function previewReviewDeliverable(
  projectId: string,
  user: Profile,
  input: {
    deliverableId: string;
    decision: "approved" | "revision_required";
    feedback: string;
  }
): { review: ReviewItem; deliverable: Deliverable } {
  if (user.roleKey !== "art_director" && user.roleKey !== "sme") {
    throw new Error("Only the Art Director can review deliverables");
  }
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  const deliverable = db.deliverables.find(
    (d) => d.id === input.deliverableId && d.projectId === projectId
  );
  if (!project || !deliverable) throw new Error("Project or deliverable not found");

  const ts = new Date().toISOString();
  const review: ReviewItem = {
    id: crypto.randomUUID(),
    projectId,
    deliverableId: deliverable.id,
    versionId: deliverable.currentVersionId,
    reviewerId: user.id,
    reviewerRole: user.roleKey,
    decision: input.decision,
    feedback: input.feedback.trim(),
    createdAt: ts,
  };
  db.reviews.unshift(review);

  if (input.decision === "approved") {
    deliverable.status = "internally_approved";
    project.status = "internally_approved";
    project.progress = Math.max(project.progress, 85);
    project.blockingReason = null;

    const approval: ApprovalRecord = {
      id: crypto.randomUUID(),
      projectId,
      deliverableId: deliverable.id,
      versionId: deliverable.currentVersionId,
      stage: "art_director",
      actorId: user.id,
      decision: "approved",
      notes: input.feedback.trim() || "Approved internally by Art Director",
      createdAt: ts,
    };
    db.approvals.unshift(approval);

    pushActivity(
      user,
      "internally_approved",
      `Internally approved "${deliverable.title}" on "${project.title}"`,
      projectId,
      project.clientId
    );

    for (const sme of db.profiles.filter((p) => p.roleKey === "sme" && p.isActive)) {
      pushNotification(
        sme.id,
        "Ready to Forward to Client",
        `${user.fullName} approved "${deliverable.title}" for "${project.title}".`,
        "approval",
        projectId,
        `/sme/approvals`
      );
    }
  } else {
    deliverable.status = "revision_required";
    project.status = "revision_required";
    project.progress = Math.min(project.progress, 65);
    project.blockingReason = input.feedback.trim() || "Revision requested by Art Director";

    pushActivity(
      user,
      "requested_revision",
      `Requested revision on "${deliverable.title}": ${input.feedback.trim()}`,
      projectId,
      project.clientId
    );

    if (project.ownerId) {
      pushNotification(
        project.ownerId,
        "Revision Required",
        `${user.fullName} requested changes on "${deliverable.title}": ${input.feedback.trim()}`,
        "revision",
        projectId,
        `/projects/${projectId}`
      );
    }
  }

  deliverable.updatedAt = ts;
  emitPreviewChange("deliverable_reviewed");
  return { review, deliverable };
}

export function previewSmeForwardToClient(
  projectId: string,
  user: Profile,
  input: { deliverableId: string; notes?: string }
): Deliverable {
  if (user.roleKey !== "sme") {
    throw new Error("Only the SME administrator can forward deliverables to clients");
  }
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  const deliverable = db.deliverables.find(
    (d) => d.id === input.deliverableId && d.projectId === projectId
  );
  if (!project || !deliverable) throw new Error("Project or deliverable not found");
  if (deliverable.status !== "internally_approved") {
    throw new Error("Deliverable must be internally approved by the Art Director before forwarding");
  }

  const ts = new Date().toISOString();
  deliverable.status = "sent_to_client";
  deliverable.updatedAt = ts;
  project.status = "sent_to_client";
  project.progress = Math.max(project.progress, 92);
  project.blockingReason = null;

  db.approvals.unshift({
    id: crypto.randomUUID(),
    projectId,
    deliverableId: deliverable.id,
    versionId: deliverable.currentVersionId,
    stage: "sme_forward",
    actorId: user.id,
    decision: "forwarded",
    notes: input.notes?.trim() || "Forwarded to client without additional creative review.",
    createdAt: ts,
  });

  const client = db.clients.find((c) => c.id === project.clientId);
  pushActivity(
    user,
    "forwarded_to_client",
    `Forwarded "${deliverable.title}" to ${client?.businessName ?? "client"} for approval`,
    projectId,
    project.clientId
  );

  if (client) {
    for (const memberId of client.assignedMemberIds) {
      const member = db.profiles.find((p) => p.id === memberId);
      if (member && member.roleKey === "client" && member.isActive) {
        pushNotification(
          member.id,
          "Deliverable Ready for Your Approval",
          `"${deliverable.title}" for "${project.title}" is ready for your review.`,
          "approval",
          projectId,
          `/client/projects/${projectId}`
        );
      }
    }
  }

  emitPreviewChange("forwarded_to_client");
  return deliverable;
}

export function previewClientApproval(
  projectId: string,
  user: Profile,
  input: {
    deliverableId: string;
    decision: "approved" | "revision_required";
    notes: string;
  }
): Deliverable {
  if (user.roleKey !== "client") {
    throw new Error("Only the authorized client can finalize client approval");
  }
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");
  const client = db.clients.find((c) => c.id === project.clientId);
  if (!client || !canAccessClient(user, client)) {
    throw new Error("Forbidden: You do not have access to this project");
  }
  const deliverable = db.deliverables.find(
    (d) => d.id === input.deliverableId && d.projectId === projectId
  );
  if (!deliverable) throw new Error("Deliverable not found");
  if (deliverable.status !== "sent_to_client") {
    throw new Error("This deliverable is not awaiting client approval");
  }

  const ts = new Date().toISOString();
  db.approvals.unshift({
    id: crypto.randomUUID(),
    projectId,
    deliverableId: deliverable.id,
    versionId: deliverable.currentVersionId,
    stage: "client",
    actorId: user.id,
    decision: input.decision,
    notes: input.notes.trim(),
    createdAt: ts,
  });

  if (input.decision === "approved") {
    deliverable.status = "client_approved";
    project.status = "completed";
    project.progress = 100;
    project.blockingReason = null;

    pushActivity(
      user,
      "client_approved",
      `Client ${user.fullName} approved "${deliverable.title}" — project completed`,
      projectId,
      project.clientId
    );

    const notifyTargets = new Set<string>();
    db.profiles
      .filter((p) => (p.roleKey === "sme" || p.roleKey === "art_director") && p.isActive)
      .forEach((p) => notifyTargets.add(p.id));
    if (project.ownerId) notifyTargets.add(project.ownerId);

    for (const uid of notifyTargets) {
      pushNotification(
        uid,
        "Client Approved & Completed",
        `${user.fullName} approved "${deliverable.title}" on "${project.title}".`,
        "success",
        projectId,
        `/projects/${projectId}`
      );
    }
  } else {
    deliverable.status = "revision_required";
    project.status = "revision_required";
    project.progress = 65;
    project.blockingReason = `Client revision: ${input.notes.trim()}`;

    pushActivity(
      user,
      "client_requested_revision",
      `Client requested changes on "${deliverable.title}": ${input.notes.trim()}`,
      projectId,
      project.clientId
    );

    const notifyTargets = new Set<string>();
    db.profiles
      .filter((p) => (p.roleKey === "sme" || p.roleKey === "art_director") && p.isActive)
      .forEach((p) => notifyTargets.add(p.id));
    if (project.ownerId) notifyTargets.add(project.ownerId);

    for (const uid of notifyTargets) {
      pushNotification(
        uid,
        "Client Requested Revisions",
        `${user.fullName} requested changes on "${project.title}": ${input.notes.trim()}`,
        "revision",
        projectId,
        `/projects/${projectId}`
      );
    }
  }

  deliverable.updatedAt = ts;
  emitPreviewChange("client_decision");
  return deliverable;
}

export function previewAddComment(
  projectId: string,
  user: Profile,
  input: { body: string; isInternal: boolean; deliverableId?: string | null }
): CommentItem {
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");
  const client = db.clients.find((c) => c.id === project.clientId);
  if (!client || !canAccessClient(user, client)) throw new Error("Forbidden");

  const comment: CommentItem = {
    id: crypto.randomUUID(),
    projectId,
    deliverableId: input.deliverableId ?? null,
    authorId: user.id,
    body: input.body.trim(),
    // Clients can never post internal comments
    isInternal: user.roleKey === "client" ? false : Boolean(input.isInternal),
    createdAt: new Date().toISOString(),
  };
  db.comments.push(comment);
  pushActivity(
    user,
    "commented",
    `${user.fullName} posted a ${comment.isInternal ? "team" : "client-visible"} comment`,
    projectId,
    project.clientId
  );
  emitPreviewChange("comment_added");
  return comment;
}

export function previewCreateReport(
  projectId: string,
  user: Profile,
  input: {
    title: string;
    platform: string;
    metrics: Record<string, string | number>;
    reportUrl?: string | null;
    summary: string;
    isClientVisible: boolean;
  }
): ReportItem {
  if (!canEditProject(user, projectId)) throw new Error("Forbidden");
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");

  const report: ReportItem = {
    id: crypto.randomUUID(),
    projectId,
    clientId: project.clientId,
    title: input.title.trim(),
    platform: input.platform.trim(),
    metrics: input.metrics,
    reportUrl: input.reportUrl || null,
    summary: input.summary.trim(),
    createdBy: user.id,
    isClientVisible: input.isClientVisible,
    createdAt: new Date().toISOString(),
  };
  db.reports.unshift(report);
  pushActivity(
    user,
    "added_report",
    `Published ${report.platform} report "${report.title}"`,
    projectId,
    project.clientId
  );
  emitPreviewChange("report_created");
  return report;
}

export function previewSmeInviteUser(
  actor: Profile,
  input: {
    email: string;
    fullName: string;
    roleKey: RoleKey;
    departmentKey: DepartmentKey | null;
    clientId?: string | null;
    clientIds?: string[];
    provisionImmediately?: boolean;
    initialPassword?: string;
  }
): { invitation: ApprovedUserInvitation; profile?: Profile } {
  if (actor.roleKey !== "sme") throw new Error("Only the SME can invite or provision users");
  const db = getPreviewDb();
  const normalizedEmail = input.email.trim().toLowerCase();

  if (db.profiles.some((p) => p.email.toLowerCase() === normalizedEmail)) {
    throw new Error("A user with this email already exists");
  }

  const ts = new Date().toISOString();
  const inviteToken = crypto.randomBytes(16).toString("hex");
  const invitation: ApprovedUserInvitation = {
    id: crypto.randomUUID(),
    email: normalizedEmail,
    fullName: input.fullName.trim(),
    roleKey: input.roleKey,
    departmentKey: input.roleKey === "team_member" ? input.departmentKey : null,
    clientId: input.clientId ?? null,
    invitedBy: actor.id,
    status: input.provisionImmediately ? "accepted" : "pending",
    inviteToken,
    expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    createdAt: ts,
  };

  db.invitations = db.invitations.filter((i) => i.email.toLowerCase() !== normalizedEmail);
  db.invitations.unshift(invitation);

  let createdProfile: Profile | undefined;
  if (input.provisionImmediately) {
    createdProfile = {
      id: crypto.randomUUID(),
      email: normalizedEmail,
      fullName: input.fullName.trim(),
      avatarUrl: null,
      roleKey: input.roleKey,
      departmentKey: input.roleKey === "team_member" ? input.departmentKey : null,
      clientId: input.roleKey === "client" ? input.clientId ?? null : null,
      isApproved: true,
      isActive: true,
      invitedBy: actor.id,
      lastLoginAt: null,
      createdAt: ts,
      updatedAt: ts,
    };
    db.profiles.push(createdProfile);
    db.passwords[createdProfile.id] = hashPassword(input.initialPassword || "DataI2I@2026");

    const targetClients = new Set<string>(input.clientIds ?? []);
    if (input.clientId) targetClients.add(input.clientId);
    for (const cid of targetClients) {
      const client = db.clients.find((c) => c.id === cid);
      if (client && !client.assignedMemberIds.includes(createdProfile.id)) {
        client.assignedMemberIds.push(createdProfile.id);
      }
    }
  }

  pushActivity(
    actor,
    "invited_user",
    `${input.provisionImmediately ? "Provisioned" : "Invited"} ${input.fullName} (${normalizedEmail}) as ${input.roleKey}`,
    null,
    input.clientId ?? null
  );
  emitPreviewChange("user_invited");
  return { invitation, profile: createdProfile };
}

export function previewAcceptInvitation(
  token: string,
  password: string,
  fullName?: string
): Profile {
  const db = getPreviewDb();
  const inv = db.invitations.find((i) => i.inviteToken === token && i.status === "pending");
  if (!inv) throw new Error("Invitation token is invalid or has already been used");
  if (new Date(inv.expiresAt).getTime() < Date.now()) {
    throw new Error("Invitation has expired");
  }

  const ts = new Date().toISOString();
  const profile: Profile = {
    id: crypto.randomUUID(),
    email: inv.email.toLowerCase(),
    fullName: fullName?.trim() || inv.fullName,
    avatarUrl: null,
    roleKey: inv.roleKey,
    departmentKey: inv.departmentKey,
    clientId: inv.clientId,
    isApproved: true,
    isActive: true,
    invitedBy: inv.invitedBy,
    lastLoginAt: ts,
    createdAt: ts,
    updatedAt: ts,
  };
  db.profiles.push(profile);
  db.passwords[profile.id] = hashPassword(password);
  inv.status = "accepted";

  if (inv.clientId) {
    const client = db.clients.find((c) => c.id === inv.clientId);
    if (client && !client.assignedMemberIds.includes(profile.id)) {
      client.assignedMemberIds.push(profile.id);
    }
  }

  emitPreviewChange("invitation_accepted");
  return profile;
}

export function previewSmeUpdateUser(
  actor: Profile,
  userId: string,
  patch: {
    roleKey?: RoleKey;
    departmentKey?: DepartmentKey | null;
    isApproved?: boolean;
    isActive?: boolean;
    clientIds?: string[];
  }
): Profile {
  if (actor.roleKey !== "sme") throw new Error("Only SME can modify user access");
  const db = getPreviewDb();
  const target = db.profiles.find((p) => p.id === userId);
  if (!target) throw new Error("User not found");
  if (target.id === actor.id && patch.isActive === false) {
    throw new Error("You cannot deactivate your own active SME administrator account");
  }

  if (patch.roleKey !== undefined) target.roleKey = patch.roleKey;
  if (patch.departmentKey !== undefined) target.departmentKey = patch.departmentKey;
  if (patch.isApproved !== undefined) target.isApproved = patch.isApproved;
  if (patch.isActive !== undefined) target.isActive = patch.isActive;
  if (patch.clientIds !== undefined) {
    for (const client of db.clients) {
      const has = client.assignedMemberIds.includes(userId);
      const shouldHave = patch.clientIds.includes(client.id);
      if (shouldHave && !has) client.assignedMemberIds.push(userId);
      if (!shouldHave && has) {
        client.assignedMemberIds = client.assignedMemberIds.filter((id) => id !== userId);
      }
    }
    if (target.roleKey === "client") {
      target.clientId = patch.clientIds[0] ?? null;
    }
  }
  target.updatedAt = new Date().toISOString();

  pushActivity(
    actor,
    "updated_user_access",
    `Updated access for ${target.fullName} (role: ${target.roleKey}, active: ${target.isActive})`,
    null,
    null
  );
  emitPreviewChange("user_updated");
  return target;
}

export function previewSmeRevokeInvitation(actor: Profile, invitationId: string): void {
  if (actor.roleKey !== "sme") throw new Error("Forbidden");
  const db = getPreviewDb();
  const inv = db.invitations.find((i) => i.id === invitationId);
  if (!inv) throw new Error("Invitation not found");
  inv.status = "revoked";
  pushActivity(actor, "revoked_invitation", `Revoked invitation for ${inv.email}`, null, null);
  emitPreviewChange("invitation_revoked");
}

export function previewSmeManageService(
  actor: Profile,
  action: "create" | "update",
  input: {
    id?: string;
    departmentKey: DepartmentKey;
    name: string;
    description: string;
    isEnabled?: boolean;
  }
): ServiceItem {
  if (actor.roleKey !== "sme") throw new Error("Only SME can manage the service catalogue");
  const db = getPreviewDb();
  const ts = new Date().toISOString();

  if (action === "create") {
    const svc: ServiceItem = {
      id: crypto.randomUUID(),
      departmentKey: input.departmentKey,
      name: input.name.trim(),
      description: input.description.trim(),
      isEnabled: input.isEnabled ?? true,
      sortOrder: db.services.length + 1,
      createdAt: ts,
      updatedAt: ts,
    };
    db.services.push(svc);
    pushActivity(actor, "created_service", `Added service "${svc.name}"`, null, null);
    emitPreviewChange("service_updated");
    return svc;
  }

  const svc = db.services.find((s) => s.id === input.id);
  if (!svc) throw new Error("Service not found");
  svc.departmentKey = input.departmentKey;
  svc.name = input.name.trim();
  svc.description = input.description.trim();
  if (input.isEnabled !== undefined) svc.isEnabled = input.isEnabled;
  svc.updatedAt = ts;
  pushActivity(actor, "updated_service", `Updated service "${svc.name}"`, null, null);
  emitPreviewChange("service_updated");
  return svc;
}

export function previewMarkNotificationsRead(userId: string, notificationId?: string): void {
  const db = getPreviewDb();
  for (const n of db.notifications) {
    if (n.userId === userId && (!notificationId || n.id === notificationId)) {
      n.isRead = true;
    }
  }
  emitPreviewChange("notifications_read");
}

export function previewGlobalSearch(
  user: Profile,
  query: string
): {
  projects: EnrichedProject[];
  clients: Client[];
  assets: AssetItem[];
  prompts: PromptRecord[];
} {
  const q = query.trim().toLowerCase();
  if (!q) return { projects: [], clients: [], assets: [], prompts: [] };

  const db = getPreviewDb();
  const snapshot = previewGetWorkspaceSnapshot(user);
  const authorizedProjectIds = new Set(snapshot.projects.map((p) => p.id));
  const isClient = user.roleKey === "client";

  const projects = snapshot.projects.filter(
    (p) =>
      p.title.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      (p.client?.businessName.toLowerCase().includes(q) ?? false)
  );

  const clients = snapshot.clients.filter(
    (c) =>
      c.businessName.toLowerCase().includes(q) ||
      c.contactPerson.toLowerCase().includes(q)
  );

  const assets = db.assets.filter(
    (a) =>
      authorizedProjectIds.has(a.projectId) &&
      (!isClient || a.isClientVisible) &&
      (a.title.toLowerCase().includes(q) || (a.toolName?.toLowerCase().includes(q) ?? false))
  );

  const prompts = isClient
    ? []
    : db.prompts.filter(
        (p) =>
          authorizedProjectIds.has(p.projectId) &&
          (p.title.toLowerCase().includes(q) ||
            p.aiTool.toLowerCase().includes(q) ||
            p.promptText.toLowerCase().includes(q))
      );

  return { projects: projects.slice(0, 6), clients: clients.slice(0, 5), assets: assets.slice(0, 6), prompts: prompts.slice(0, 6) };
}

