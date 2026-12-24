import crypto from "node:crypto";
import { emitPreviewChange, getPreviewDb } from "./preview-store";
import { hashPassword } from "@/lib/auth/crypto";
import {
  ActivityLog,
  ApprovedUserInvitation,
  AssetCategory,
  AssetItem,
  Client,
  ClientFileRef,
  ClientPublicationStatus,
  CommentItem,
  Deliverable,
  DeliverableVersion,
  DepartmentKey,
  EnrichedClient,
  EnrichedProject,
  EnrichedWorkItem,
  NotificationItem,
  Profile,
  Project,
  ProjectDetailSnapshot,
  ProjectPriority,
  ProjectStatus,
  PromptRecord,
  RecommendedTeamMember,
  RepeatReusedContext,
  ReportItem,
  ReviewItem,
  RoleKey,
  ServiceItem,
  TaskItem,
  TaskStatus,
  WorkItem,
  WorkspaceSnapshot,
} from "@/types/domain";

function userDepartments(user: Profile): DepartmentKey[] {
  if (user.departmentKeys?.length > 0) return user.departmentKeys;
  return user.departmentKey ? [user.departmentKey] : [];
}

function enrichClients(clients = getPreviewDb().clients): EnrichedClient[] {
  const db = getPreviewDb();
  return clients.map((c) => ({
    ...c,
    responsibleArtDirector: c.responsibleArtDirectorId
      ? db.profiles.find((p) => p.id === c.responsibleArtDirectorId) ?? null
      : null,
  }));
}

function enrichWorkItems(items = getPreviewDb().workItems): EnrichedWorkItem[] {
  const db = getPreviewDb();
  return items.map((w) => {
    const client = db.clients.find((c) => c.id === w.clientId) ?? null;
    const project = db.projects.find((p) => p.id === w.projectId) ?? null;
    const owner = w.ownerId ? db.profiles.find((u) => u.id === w.ownerId) ?? null : null;
    const collaborators = w.collaboratorIds
      .map((id) => db.profiles.find((u) => u.id === id))
      .filter((u): u is Profile => Boolean(u));
    const services = w.serviceIds
      .map((id) => db.services.find((s) => s.id === id))
      .filter((s): s is ServiceItem => Boolean(s));
    const responsibleArtDirector = project?.responsibleArtDirectorId
      ? db.profiles.find((u) => u.id === project.responsibleArtDirectorId) ?? null
      : null;
    return {
      ...w,
      owner,
      collaborators,
      services,
      clientName: client?.businessName ?? "Client",
      projectTitle: project?.title ?? "Project",
      responsibleArtDirector,
      clientBrief: client
        ? {
            contactPerson: client.contactPerson,
            website: client.website,
            logoUrl: client.logoUrl,
            requirements: client.requirements,
            additionalInstructions: client.additionalInstructions,
            brandAssets: client.brandAssets,
            referenceFiles: client.referenceFiles,
          }
        : null,
    };
  });
}

function enrichProjects(
  projects = getPreviewDb().projects,
  visibleWorkItems?: EnrichedWorkItem[]
): EnrichedProject[] {
  const db = getPreviewDb();
  const allClients = enrichClients(db.clients);
  const allWork = visibleWorkItems ?? enrichWorkItems(db.workItems);
  return projects.map((p) => {
    const client = allClients.find((c) => c.id === p.clientId) ?? null;
    const responsibleArtDirector = p.responsibleArtDirectorId
      ? db.profiles.find((u) => u.id === p.responsibleArtDirectorId) ?? null
      : null;
    const owner = p.ownerId
      ? db.profiles.find((u) => u.id === p.ownerId) ?? null
      : null;
    const collaborators = p.collaboratorIds
      .map((id) => db.profiles.find((u) => u.id === id))
      .filter((u): u is Profile => Boolean(u));
    const services = p.serviceIds
      .map((id) => db.services.find((s) => s.id === id))
      .filter((s): s is ServiceItem => Boolean(s));
    const departments = db.projectDepartments.filter((d) => d.projectId === p.id);
    const workItems = allWork.filter((w) => w.projectId === p.id);
    return {
      ...p,
      client,
      owner,
      responsibleArtDirector,
      collaborators,
      services,
      departments,
      workItems,
    };
  });
}

function recalculateProjectRollup(projectId: string) {
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) return;
  const publishedItems = db.workItems.filter(
    (w) => w.projectId === projectId && w.isPublished
  );
  if (publishedItems.length === 0) return;

  project.progress = Math.round(
    publishedItems.reduce((sum, w) => sum + w.progress, 0) / publishedItems.length
  );

  const statuses = publishedItems.map((w) => w.status);
  if (statuses.every((s) => s === "completed" || s === "client_approved")) {
    project.status = "completed";
    project.progress = 100;
  } else if (statuses.some((s) => s === "sent_to_client")) {
    project.status = "sent_to_client";
  } else if (statuses.every((s) => s === "internally_approved" || s === "completed" || s === "client_approved")) {
    project.status = "internally_approved";
  } else if (statuses.some((s) => s === "revision_required")) {
    project.status = "revision_required";
  } else if (statuses.some((s) => s === "art_director_review" || s === "submitted")) {
    project.status = "art_director_review";
  } else if (statuses.some((s) => s === "in_progress")) {
    project.status = "in_progress";
  } else if (statuses.some((s) => s === "claimed")) {
    project.status = "claimed";
  } else {
    project.status = "available";
  }
  project.updatedAt = new Date().toISOString();
}

function canAccessClient(user: Profile, client: Client): boolean {
  if (user.roleKey === "art_director") return true;
  // Approved team members can view ALL published project briefs regardless of department
  return client.publicationStatus === "published";
}

function isResponsibleArtDirectorOrSme(user: Profile, _projectId: string): boolean {
  return user.roleKey === "art_director" && user.isApproved && user.isActive;
}

function canEditWorkItem(user: Profile, workItem: WorkItem): boolean {
  if (isResponsibleArtDirectorOrSme(user, workItem.projectId)) return true;
  if (user.roleKey !== "team_member") return false;
  return workItem.ownerId === user.id || workItem.collaboratorIds.includes(user.id);
}

function canEditProject(user: Profile, projectId: string, workItemId?: string | null): boolean {
  if (isResponsibleArtDirectorOrSme(user, projectId)) return true;
  if (user.roleKey !== "team_member") return false;
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (project && (project.ownerId === user.id || project.collaboratorIds.includes(user.id))) {
    return true;
  }
  if (workItemId) {
    const wi = db.workItems.find((w) => w.id === workItemId && w.projectId === projectId);
    return Boolean(wi && canEditWorkItem(user, wi));
  }
  return false;
}

function pushActivity(
  actor: Profile,
  action: string,
  details: string,
  projectId: string | null,
  clientId: string | null,
  workItemId: string | null = null,
  departmentKey: DepartmentKey | null = null
) {
  const db = getPreviewDb();
  const entry: ActivityLog = {
    id: crypto.randomUUID(),
    projectId,
    clientId,
    workItemId,
    departmentKey,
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
  link: string | null,
  workItemId: string | null = null
) {
  const db = getPreviewDb();
  db.notifications.unshift({
    id: crypto.randomUUID(),
    userId,
    projectId,
    workItemId,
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
  const authorizedClients = enrichClients(
    db.clients.filter(
      (c) =>
        canAccessClient(user, c) ||
        db.projects.some((p) => p.clientId === c.id && p.publicationStatus === "published")
    )
  );
  const authorizedClientIds = new Set(authorizedClients.map((c) => c.id));

  const depts = userDepartments(user);
  const visibleWorkItemsRaw = db.workItems.filter((w) => {
    if (!authorizedClientIds.has(w.clientId)) return false;
    if (user.roleKey === "art_director") return true;
    return w.isPublished;
  });
  const workItems = enrichWorkItems(visibleWorkItemsRaw);

  const authorizedProjects = enrichProjects(
    db.projects.filter(
      (p) =>
        authorizedClientIds.has(p.clientId) &&
        (user.roleKey === "art_director" || p.publicationStatus === "published")
    ),
    workItems
  );
  const authorizedProjectIds = new Set(authorizedProjects.map((p) => p.id));

  const profiles = db.profiles.map((p) => ({
    ...p,
    departmentKeys: userDepartments(p),
  }));

  const invitations = user.roleKey === "art_director" ? db.invitations : [];

  const notifications = db.notifications
    .filter((n) => n.userId === user.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const activityLogs = db.activityLogs
    .filter((a) => {
      if (user.roleKey === "art_director") return true;
      return !a.projectId || authorizedProjectIds.has(a.projectId);
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    mode: "preview",
    currentUser: { ...user, departmentKeys: depts },
    profiles,
    invitations,
    departments: db.departments,
    services: db.services,
    clients: authorizedClients,
    projects: authorizedProjects,
    workItems,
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
  if (!client) return null;
  if (user.roleKey !== "art_director" && project.publicationStatus !== "published") {
    return null;
  }

  const visibleWorkItems = enrichWorkItems(
    db.workItems.filter((w) => w.projectId === projectId)
  );

  const [enriched] = enrichProjects([project], visibleWorkItems);

  const deliverables = db.deliverables.filter((d) => d.projectId === projectId);
  const assets = db.assets.filter((a) => a.projectId === projectId);
  const prompts = db.prompts.filter((p) => p.projectId === projectId);
  const tasks = db.tasks.filter((t) => t.projectId === projectId);
  const comments = db.comments
    .filter((c) => c.projectId === projectId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const reports = db.reports.filter((r) => r.projectId === projectId);
  const approvals = db.approvals
    .filter((a) => a.projectId === projectId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const activityLogs = db.activityLogs
    .filter((l) => l.projectId === projectId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    project: enriched,
    tasks,
    assets,
    prompts,
    deliverables,
    comments,
    reviews: db.reviews
      .filter((r) => r.projectId === projectId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    approvals,
    reports,
    activityLogs,
  };
}

// Atomic Art Director claim on a published client brief
export function previewClaimClientResponsibility(
  clientId: string,
  user: Profile
): EnrichedClient {
  if (user.roleKey !== "art_director") {
    throw new Error("Only an approved Art Director can claim client responsibility");
  }
  const db = getPreviewDb();
  const client = db.clients.find((c) => c.id === clientId);
  if (!client) throw new Error("Client brief not found");
  if (client.publicationStatus !== "published") {
    throw new Error("Client brief has not been published by the SME yet");
  }
  if (client.responsibleArtDirectorId !== null) {
    throw new Error("CONFLICT: Another Art Director has already claimed responsibility for this client");
  }

  const ts = new Date().toISOString();
  client.responsibleArtDirectorId = user.id;
  client.artDirectorClaimedAt = ts;
  client.updatedAt = ts;

  const project = db.projects.find((p) => p.clientId === client.id);
  if (project) {
    project.responsibleArtDirectorId = user.id;
    project.artDirectorClaimedAt = ts;
    if (project.status === "available") project.status = "claimed";
    project.progress = Math.max(project.progress, 15);
    project.updatedAt = ts;
    project.lastActivityAt = ts;
  }

  pushActivity(
    user,
    "claimed_client_responsibility",
    `${user.fullName} claimed Art Director responsibility for "${client.businessName}"`,
    project?.id ?? null,
    client.id
  );

  emitPreviewChange("client_claimed");
  return enrichClients([client])[0];
}

export function previewSmeTransferClientOwnership(
  actor: Profile,
  clientId: string,
  newArtDirectorId: string | null
): EnrichedClient {
  if (actor.roleKey !== "art_director") {
    throw new Error("Only an Art Director can release or transfer ownership");
  }
  const db = getPreviewDb();
  const client = db.clients.find((c) => c.id === clientId);
  if (!client) throw new Error("Client not found");

  const ts = new Date().toISOString();
  client.responsibleArtDirectorId = newArtDirectorId;
  client.artDirectorClaimedAt = newArtDirectorId ? ts : null;
  client.updatedAt = ts;

  const project = db.projects.find((p) => p.clientId === clientId);
  if (project) {
    project.responsibleArtDirectorId = newArtDirectorId;
    project.artDirectorClaimedAt = newArtDirectorId ? ts : null;
    project.updatedAt = ts;
  }

  const targetAd = newArtDirectorId
    ? db.profiles.find((p) => p.id === newArtDirectorId)
    : null;
  pushActivity(
    actor,
    newArtDirectorId ? "transferred_art_director" : "released_art_director",
    newArtDirectorId
      ? `Transferred Art Director responsibility on "${client.businessName}" to ${targetAd?.fullName ?? "Art Director"}`
      : `Released Art Director responsibility on "${client.businessName}" back to Available Clients`,
    project?.id ?? null,
    client.id
  );

  if (targetAd) {
    pushNotification(
      targetAd.id,
      "Client Ownership Assigned",
      `${actor.fullName} assigned "${client.businessName}" to you.`,
      "info",
      project?.id ?? null,
      project ? `/projects/${project.id}` : "/art-director"
    );
  }

  emitPreviewChange("client_ownership_updated");
  return enrichClients([client])[0];
}

// Art Director configures departments and publishes work items ONLY to selected departments
export function previewConfigureProjectDepartments(
  projectId: string,
  user: Profile,
  input: {
    departments: Array<{
      departmentKey: DepartmentKey;
      instructions: string;
      expectedDeliverables: string;
      deadline: string | null;
      serviceIds: string[];
      workTitle?: string;
    }>;
    publishWork: boolean;
  }
): EnrichedProject {
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");
  if (!isResponsibleArtDirectorOrSme(user, projectId)) {
    throw new Error("Only the responsible Art Director or SME can configure project departments");
  }

  const ts = new Date().toISOString();
  const selectedKeys = new Set(input.departments.map((d) => d.departmentKey));

  // Track additions/removals for activity log
  const existingKeys = new Set(
    db.projectDepartments
      .filter((d) => d.projectId === projectId)
      .map((d) => d.departmentKey)
  );
  const removedKeys = Array.from(existingKeys).filter((k) => !selectedKeys.has(k));

  // Remove unselected departments (and unpublished work items of unselected departments)
  db.projectDepartments = db.projectDepartments.filter(
    (d) => !(d.projectId === projectId && !selectedKeys.has(d.departmentKey))
  );
  db.workItems = db.workItems.filter(
    (w) => !(w.projectId === projectId && !selectedKeys.has(w.departmentKey) && !w.ownerId)
  );

  for (const cfg of input.departments) {
    let pd = db.projectDepartments.find(
      (d) => d.projectId === projectId && d.departmentKey === cfg.departmentKey
    );
    if (!pd) {
      pd = {
        id: crypto.randomUUID(),
        projectId,
        clientId: project.clientId,
        departmentKey: cfg.departmentKey,
        instructions: cfg.instructions,
        expectedDeliverables: cfg.expectedDeliverables,
        deadline: cfg.deadline,
        serviceIds: cfg.serviceIds,
        isPublished: input.publishWork,
        publishedAt: input.publishWork ? ts : null,
        createdAt: ts,
        updatedAt: ts,
      };
      db.projectDepartments.push(pd);
    } else {
      pd.instructions = cfg.instructions;
      pd.expectedDeliverables = cfg.expectedDeliverables;
      pd.deadline = cfg.deadline;
      pd.serviceIds = cfg.serviceIds;
      if (input.publishWork && !pd.isPublished) {
        pd.isPublished = true;
        pd.publishedAt = ts;
      }
      pd.updatedAt = ts;
    }

    let wi = db.workItems.find(
      (w) => w.projectId === projectId && w.departmentKey === cfg.departmentKey
    );
    const defaultTitle =
      cfg.workTitle?.trim() ||
      `${project.title.split("—")[0].trim()} — ${cfg.departmentKey.replace("_", " ")} Deliverables`;

    if (!wi) {
      wi = {
        id: crypto.randomUUID(),
        projectId,
        clientId: project.clientId,
        departmentKey: cfg.departmentKey,
        title: defaultTitle,
        instructions: cfg.instructions,
        expectedDeliverables: cfg.expectedDeliverables,
        serviceIds: cfg.serviceIds,
        priority: project.priority,
        deadline: cfg.deadline || project.deadline,
        status: "available",
        progress: 10,
        ownerId: null,
        claimedAt: null,
        collaboratorIds: [],
        blockingReason: null,
        isPublished: input.publishWork,
        publishedAt: input.publishWork ? ts : null,
        lastActivityAt: ts,
        createdAt: ts,
        updatedAt: ts,
      };
      db.workItems.push(wi);
    } else {
      if (cfg.workTitle?.trim()) wi.title = cfg.workTitle.trim();
      wi.instructions = cfg.instructions;
      wi.expectedDeliverables = cfg.expectedDeliverables;
      wi.serviceIds = cfg.serviceIds;
      wi.deadline = cfg.deadline || wi.deadline;
      if (input.publishWork && !wi.isPublished) {
        wi.isPublished = true;
        wi.publishedAt = ts;
      }
      wi.updatedAt = ts;
    }
  }

  project.serviceIds = Array.from(
    new Set(input.departments.flatMap((d) => d.serviceIds))
  );
  if (input.publishWork && !project.workPublishedAt) {
    project.workPublishedAt = ts;
  }
  recalculateProjectRollup(projectId);

  const deptListText = Array.from(selectedKeys)
    .map((k) => k.replace("_", " "))
    .join(", ");
  pushActivity(
    user,
    input.publishWork ? "published_departmental_work" : "configured_departments",
    `${input.publishWork ? "Published work" : "Configured departments"} (${deptListText})${
      removedKeys.length ? `; removed ${removedKeys.join(", ")}` : ""
    }`,
    projectId,
    project.clientId
  );

  if (input.publishWork) {
    // Notify ONLY approved team members belonging to the selected departments
    for (const member of db.profiles.filter((p) => p.roleKey === "team_member" && p.isActive)) {
      const mDepts = userDepartments(member);
      if (mDepts.some((dk) => selectedKeys.has(dk))) {
        pushNotification(
          member.id,
          "New Department Work Published",
          `${user.fullName} published work for "${project.title}" in your department.`,
          "info",
          projectId,
          `/team`
        );
      }
    }
  }

  emitPreviewChange("departments_configured");
  return enrichProjects([project])[0];
}

// Atomic Team Member Claim on a specific departmental Work Item
export function previewClaimWorkItem(workItemId: string, user: Profile): EnrichedWorkItem {
  if (user.roleKey !== "team_member") {
    throw new Error("Only approved Team Members can claim departmental work items");
  }
  const db = getPreviewDb();
  const wi = db.workItems.find((w) => w.id === workItemId);
  if (!wi) throw new Error("Work item not found");
  if (!wi.isPublished) throw new Error("Work item is not published yet");

  const depts = userDepartments(user);
  if (!depts.includes(wi.departmentKey)) {
    throw new Error("Forbidden: You do not belong to the required department for this work item");
  }
  if (wi.status !== "available" || wi.ownerId !== null) {
    throw new Error("CONFLICT: This work item has already been claimed by another team member");
  }

  const ts = new Date().toISOString();
  wi.ownerId = user.id;
  wi.status = "claimed";
  wi.claimedAt = ts;
  wi.progress = Math.max(wi.progress, 15);
  wi.updatedAt = ts;
  wi.lastActivityAt = ts;

  recalculateProjectRollup(wi.projectId);

  pushActivity(
    user,
    "claimed_work_item",
    `${user.fullName} claimed "${wi.title}" (${wi.departmentKey.replace("_", " ")})`,
    wi.projectId,
    wi.clientId,
    wi.id,
    wi.departmentKey
  );

  const project = db.projects.find((p) => p.id === wi.projectId);
  if (project?.responsibleArtDirectorId) {
    pushNotification(
      project.responsibleArtDirectorId,
      "Work Item Claimed",
      `${user.fullName} claimed "${wi.title}".`,
      "info",
      wi.projectId,
      `/projects/${wi.projectId}`,
      wi.id
    );
  }

  emitPreviewChange("work_item_claimed");
  return enrichWorkItems([wi])[0];
}

export function previewUpdateWorkItem(
  workItemId: string,
  user: Profile,
  patch: {
    status?: ProjectStatus;
    progress?: number;
    blockingReason?: string | null;
    ownerId?: string | null;
    collaboratorIds?: string[];
  }
): EnrichedWorkItem {
  const db = getPreviewDb();
  const wi = db.workItems.find((w) => w.id === workItemId);
  if (!wi) throw new Error("Work item not found");
  if (!canEditWorkItem(user, wi)) {
    throw new Error("Only the work item owner, authorized collaborators, or responsible Art Director can modify it");
  }

  const isDirectorOrSme = isResponsibleArtDirectorOrSme(user, wi.projectId);
  const ts = new Date().toISOString();

  if (patch.ownerId !== undefined && isDirectorOrSme) {
    wi.ownerId = patch.ownerId;
    if (!patch.ownerId) {
      wi.status = "available";
      wi.claimedAt = null;
    } else if (wi.status === "available") {
      wi.status = "claimed";
      wi.claimedAt = ts;
      wi.progress = Math.max(wi.progress, 15);
    }
    pushActivity(
      user,
      patch.ownerId ? "reassigned_work_item" : "released_work_item",
      patch.ownerId
        ? `Reassigned "${wi.title}"`
        : `Released "${wi.title}" back to department marketplace`,
      wi.projectId,
      wi.clientId,
      wi.id,
      wi.departmentKey
    );
  }

  if (patch.collaboratorIds !== undefined && isDirectorOrSme) {
    wi.collaboratorIds = patch.collaboratorIds.filter((id) => id !== wi.ownerId);
  }

  if (patch.status !== undefined) {
    wi.status = patch.status;
    if (patch.status === "in_progress" && wi.progress < 35) wi.progress = 35;
    pushActivity(
      user,
      "work_status_changed",
      `Updated "${wi.title}" to ${patch.status.replace(/_/g, " ")}`,
      wi.projectId,
      wi.clientId,
      wi.id,
      wi.departmentKey
    );
  }

  if (patch.progress !== undefined) {
    wi.progress = Math.min(100, Math.max(0, Math.round(patch.progress)));
  }
  if (patch.blockingReason !== undefined) {
    wi.blockingReason = patch.blockingReason || null;
  }

  wi.updatedAt = ts;
  wi.lastActivityAt = ts;
  recalculateProjectRollup(wi.projectId);
  emitPreviewChange("work_item_updated");
  return enrichWorkItems([wi])[0];
}

export function previewClaimProject(projectId: string, user: Profile): EnrichedProject {
  if (user.roleKey !== "team_member" && user.roleKey !== "art_director") {
    throw new Error("Only approved team members can claim projects");
  }
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");
  if (project.publicationStatus !== "published") {
    throw new Error("Project is still a draft and not available to claim");
  }
  if (project.ownerId !== null || project.status !== "available") {
    throw new Error("CONFLICT: This project has already been claimed by another team member");
  }

  const ts = new Date().toISOString();
  project.ownerId = user.id;
  project.claimedAt = ts;
  project.status = "claimed";
  project.progress = Math.max(project.progress, 25);
  project.updatedAt = ts;
  project.lastActivityAt = ts;

  pushActivity(
    user,
    "claimed_project",
    `${user.fullName} took responsibility for "${project.title}"`,
    project.id,
    project.clientId
  );

  for (const ad of db.profiles.filter((p) => p.roleKey === "art_director" && p.isActive && p.id !== user.id)) {
    pushNotification(
      ad.id,
      "Project Claimed",
      `${user.fullName} took responsibility for "${project.title}".`,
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
    title?: string;
    requirements?: string;
    additionalInstructions?: string;
    status?: ProjectStatus;
    progress?: number;
    blockingReason?: string | null;
    ownerId?: string | null;
    collaboratorIds?: string[];
    priority?: ProjectPriority;
    deadline?: string | null;
    clientFeedback?: string | null;
    publicationStatus?: ClientPublicationStatus;
    preferredDepartments?: DepartmentKey[];
  }
): EnrichedProject {
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");
  if (!canEditProject(user, projectId)) {
    throw new Error("Forbidden");
  }
  const ts = new Date().toISOString();
  const wasDraft = project.publicationStatus === "draft";

  if (patch.title !== undefined && user.roleKey === "art_director") {
    project.title = patch.title.trim();
  }
  if (patch.requirements !== undefined && user.roleKey === "art_director") {
    project.requirements = patch.requirements;
    project.description = patch.requirements.slice(0, 140);
  }
  if (patch.additionalInstructions !== undefined && user.roleKey === "art_director") {
    project.additionalInstructions = patch.additionalInstructions;
  }
  if (patch.publicationStatus !== undefined && user.roleKey === "art_director") {
    project.publicationStatus = patch.publicationStatus;
    if (wasDraft && patch.publicationStatus === "published") {
      project.publishedAt = ts;
      project.workPublishedAt = ts;
      project.progress = Math.max(project.progress, 15);
      const client = db.clients.find((c) => c.id === project.clientId);
      if (client && client.publicationStatus !== "published") {
        client.publicationStatus = "published";
        client.publishedAt = ts;
        client.updatedAt = ts;
      }
      for (const pd of db.projectDepartments.filter((d) => d.projectId === project.id)) {
        pd.isPublished = true;
        pd.publishedAt = ts;
        pd.updatedAt = ts;
      }
      for (const member of db.profiles.filter((p) => p.roleKey === "team_member" && p.isActive)) {
        pushNotification(
          member.id,
          "New Project Published",
          `${user.fullName} published "${project.title}".`,
          "info",
          project.id,
          `/projects/${project.id}`
        );
      }
    }
  }
  if (patch.preferredDepartments !== undefined && user.roleKey === "art_director") {
    syncPreviewPreferredDepartments(
      db,
      project.id,
      project.clientId,
      patch.preferredDepartments,
      project.publicationStatus === "published",
      ts
    );
  }

  if (patch.ownerId !== undefined && user.roleKey === "art_director") {
    project.ownerId = patch.ownerId || null;
    project.claimedAt = patch.ownerId ? project.claimedAt ?? ts : null;
    if (!patch.ownerId) {
      project.status = "available";
      project.progress = 15;
    } else if (project.status === "available") {
      project.status = "claimed";
      project.progress = Math.max(project.progress, 25);
    }
    pushActivity(
      user,
      patch.ownerId ? "reassigned_project" : "released_project",
      patch.ownerId ? `Reassigned "${project.title}"` : `Released "${project.title}" back to Available`,
      project.id,
      project.clientId
    );
  }
  if (patch.collaboratorIds !== undefined && user.roleKey === "art_director") {
    project.collaboratorIds = patch.collaboratorIds;
  }
  if (patch.status !== undefined) {
    project.status = patch.status;
    if (patch.status === "completed") project.progress = 100;
    else if (patch.status === "in_progress" && project.progress < 45) project.progress = 45;
  }
  if (patch.progress !== undefined) project.progress = Math.min(100, Math.max(0, patch.progress));
  if (patch.blockingReason !== undefined) project.blockingReason = patch.blockingReason;
  if (patch.priority !== undefined) project.priority = patch.priority;
  if (patch.deadline !== undefined) project.deadline = patch.deadline;
  if (patch.clientFeedback?.trim()) {
    db.comments.push({
      id: crypto.randomUUID(),
      projectId,
      workItemId: null,
      deliverableId: null,
      authorId: user.id,
      body: `[Client Feedback] ${patch.clientFeedback.trim()}`,
      isInternal: true,
      createdAt: ts,
    });
  }
  project.updatedAt = ts;
  project.lastActivityAt = ts;
  emitPreviewChange("project_updated");
  return enrichProjects([project])[0];
}

function cascadeDeletePreviewProjects(db: ReturnType<typeof getPreviewDb>, projectIds: Set<string>) {
  if (projectIds.size === 0) return;
  db.projects = db.projects.filter((p) => !projectIds.has(p.id));
  for (const child of db.projects) {
    if (child.parentProjectId && projectIds.has(child.parentProjectId)) {
      child.parentProjectId = null;
    }
  }
  db.projectDepartments = db.projectDepartments.filter((d) => !projectIds.has(d.projectId));
  db.workItems = db.workItems.filter((w) => !projectIds.has(w.projectId));
  db.tasks = db.tasks.filter((t) => !projectIds.has(t.projectId));
  db.assets = db.assets.filter((a) => !projectIds.has(a.projectId));
  db.prompts = db.prompts.filter((p) => !projectIds.has(p.projectId));
  db.deliverables = db.deliverables.filter((d) => !projectIds.has(d.projectId));
  db.comments = db.comments.filter((c) => !projectIds.has(c.projectId));
  db.reviews = db.reviews.filter((r) => !projectIds.has(r.projectId));
  db.approvals = db.approvals.filter((a) => !projectIds.has(a.projectId));
  db.reports = db.reports.filter((r) => !projectIds.has(r.projectId));
  db.notifications = db.notifications.filter((n) => !n.projectId || !projectIds.has(n.projectId));
}

export function previewDeleteProject(projectId: string, user: Profile) {
  if (user.roleKey !== "art_director") {
    throw new Error("Only an Art Director can delete projects");
  }
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");

  cascadeDeletePreviewProjects(db, new Set([projectId]));
  pushActivity(user, "deleted_project", `Deleted project "${project.title}"`, null, project.clientId);
  emitPreviewChange("project_deleted");
  return { deletedId: project.id, clientId: project.clientId };
}

function syncPreviewPreferredDepartments(
  db: ReturnType<typeof getPreviewDb>,
  projectId: string,
  clientId: string,
  preferredDepartments: DepartmentKey[],
  isPublished: boolean,
  ts: string
) {
  db.projectDepartments = db.projectDepartments.filter((d) => d.projectId !== projectId);
  for (const departmentKey of Array.from(new Set(preferredDepartments))) {
    db.projectDepartments.push({
      id: crypto.randomUUID(),
      projectId,
      clientId,
      departmentKey,
      instructions: "",
      expectedDeliverables: "",
      deadline: null,
      serviceIds: [],
      isPublished,
      publishedAt: isPublished ? ts : null,
      createdAt: ts,
      updatedAt: ts,
    });
  }
}

// Art Director Client/Project Creation (Draft or Published)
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
    additionalInstructions?: string;
    deadline?: string | null;
    priority?: ProjectPriority;
    publicationStatus?: ClientPublicationStatus;
    assignedMemberIds: string[];
    preferredDepartments?: DepartmentKey[];
  }
): EnrichedClient {
  if (user.roleKey !== "art_director") {
    throw new Error("Only an Art Director can create projects");
  }
  const db = getPreviewDb();
  const ts = new Date().toISOString();
  const pubStatus: ClientPublicationStatus = input.publicationStatus ?? "draft";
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
    additionalInstructions: (input.additionalInstructions ?? "").trim(),
    deadline: input.deadline ?? null,
    priority: input.priority ?? "medium",
    publicationStatus: pubStatus,
    publishedAt: pubStatus === "published" ? ts : null,
    responsibleArtDirectorId: user.id,
    artDirectorClaimedAt: ts,
    createdBy: user.id,
    isActive: true,
    assignedMemberIds: input.assignedMemberIds,
    createdAt: ts,
    updatedAt: ts,
  };
  db.clients.unshift(client);

  // Create linked Project container for this client brief
  const project = {
    id: crypto.randomUUID(),
    clientId: client.id,
    title: `${client.businessName} — Agency Engagement`,
    description: client.requirements.slice(0, 140),
    requirements: client.requirements,
    additionalInstructions: client.additionalInstructions,
    priority: client.priority,
    status: "available" as ProjectStatus,
    publicationStatus: pubStatus,
    publishedAt: pubStatus === "published" ? ts : null,
    workPublishedAt: pubStatus === "published" ? ts : null,
    responsibleArtDirectorId: user.id,
    artDirectorClaimedAt: ts,
    progress: pubStatus === "published" ? 15 : 0,
    deadline: client.deadline,
    ownerId: null,
    claimedAt: null,
    createdBy: user.id,
    blockingReason: null,
    lastActivityAt: ts,
    serviceIds: [],
    collaboratorIds: [],
    createdAt: ts,
    updatedAt: ts,
  };
  db.projects.unshift(project);

  if (input.preferredDepartments && input.preferredDepartments.length > 0) {
    syncPreviewPreferredDepartments(
      db,
      project.id,
      client.id,
      input.preferredDepartments,
      pubStatus === "published",
      ts
    );
  }

  pushActivity(
    user,
    pubStatus === "published" ? "published_client" : "saved_client_draft",
    `${pubStatus === "published" ? "Published" : "Saved draft"} project brief "${client.businessName}"`,
    project.id,
    client.id
  );

  if (pubStatus === "published") {
    for (const member of db.profiles.filter((p) => p.roleKey === "team_member" && p.isActive)) {
      pushNotification(
        member.id,
        "New Project Published",
        `${user.fullName} published "${client.businessName}". Open Projects to review and take responsibility.`,
        "info",
        project.id,
        `/projects/${project.id}`
      );
    }
  }

  emitPreviewChange("client_created");
  return enrichClients([client])[0];
}

export function previewUpdateClient(
  user: Profile,
  clientId: string,
  input: Partial<Omit<Client, "id" | "createdAt">> & { preferredDepartments?: DepartmentKey[] }
): EnrichedClient {
  if (user.roleKey !== "art_director") {
    throw new Error("Only an Art Director can edit or publish project briefs");
  }
  const db = getPreviewDb();
  const client = db.clients.find((c) => c.id === clientId);
  if (!client) throw new Error("Client not found");

  const wasDraft = client.publicationStatus === "draft";
  const ts = new Date().toISOString();
  const { preferredDepartments, ...clientPatch } = input;
  Object.assign(client, clientPatch, { updatedAt: ts });

  const clientProjects = db.projects.filter((p) => p.clientId === clientId);
  if (wasDraft && client.publicationStatus === "published") {
    client.publishedAt = ts;
    for (const p of clientProjects) {
      if (p.publicationStatus === "draft") {
        p.publicationStatus = "published";
        p.publishedAt = ts;
        p.workPublishedAt = ts;
        p.progress = Math.max(p.progress, 15);
        p.updatedAt = ts;
        for (const pd of db.projectDepartments.filter((d) => d.projectId === p.id)) {
          pd.isPublished = true;
          pd.publishedAt = ts;
          pd.updatedAt = ts;
        }
      }
    }
  }
  if (preferredDepartments !== undefined) {
    for (const p of clientProjects) {
      syncPreviewPreferredDepartments(
        db,
        p.id,
        client.id,
        preferredDepartments,
        p.publicationStatus === "published",
        ts
      );
    }
  }
  const project = clientProjects[0];

  if (wasDraft && client.publicationStatus === "published") {
    pushActivity(
      user,
      "published_client",
      `Published project brief "${client.businessName}" to all approved Team Members`,
      project?.id ?? null,
      client.id
    );
    for (const member of db.profiles.filter((p) => p.roleKey === "team_member" && p.isActive)) {
      pushNotification(
        member.id,
        "New Project Published",
        `${user.fullName} published "${client.businessName}".`,
        "info",
        project?.id ?? null,
        project ? `/projects/${project.id}` : `/team`
      );
    }
  } else {
    pushActivity(user, "updated_client", `Updated brand details for "${client.businessName}"`, project?.id ?? null, client.id);
  }

  emitPreviewChange("client_updated");
  return enrichClients([client])[0];
}

export function previewDeleteClient(clientId: string, user: Profile) {
  if (user.roleKey !== "art_director") {
    throw new Error("Only an Art Director can delete clients");
  }
  const db = getPreviewDb();
  const client = db.clients.find((c) => c.id === clientId);
  if (!client) throw new Error("Client not found");

  const clientProjectIds = new Set(
    db.projects.filter((p) => p.clientId === clientId).map((p) => p.id)
  );
  cascadeDeletePreviewProjects(db, clientProjectIds);
  db.clients = db.clients.filter((c) => c.id !== clientId);
  db.assets = db.assets.filter((a) => a.clientId !== clientId);
  db.reports = db.reports.filter((r) => r.clientId !== clientId);
  db.invitations = db.invitations.filter((i) => i.clientId !== clientId);

  pushActivity(
    user,
    "deleted_client",
    `Deleted client "${client.businessName}" and all linked campaigns`,
    null,
    null
  );
  emitPreviewChange("client_deleted");
  return { deletedId: client.id, businessName: client.businessName };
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
    preferredDepartments?: DepartmentKey[];
  }
): EnrichedProject {
  if (user.roleKey !== "art_director") {
    throw new Error("Unauthorized");
  }
  const db = getPreviewDb();
  const client = db.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Client not found");
  const ts = new Date().toISOString();
  const project = {
    id: crypto.randomUUID(),
    clientId: client.id,
    title: input.title.trim(),
    description: input.description.trim(),
    requirements: input.requirements.trim(),
    additionalInstructions: client.additionalInstructions,
    priority: input.priority,
    status: "available" as ProjectStatus,
    publicationStatus: client.publicationStatus,
    publishedAt: client.publishedAt,
    workPublishedAt: null,
    responsibleArtDirectorId: client.responsibleArtDirectorId,
    artDirectorClaimedAt: client.artDirectorClaimedAt,
    progress: 10,
    deadline: input.deadline,
    ownerId: input.ownerId || null,
    claimedAt: null,
    createdBy: user.id,
    blockingReason: null,
    lastActivityAt: ts,
    serviceIds: input.serviceIds,
    collaboratorIds: [],
    createdAt: ts,
    updatedAt: ts,
  };
  db.projects.unshift(project);
  if (input.preferredDepartments && input.preferredDepartments.length > 0) {
    syncPreviewPreferredDepartments(
      db,
      project.id,
      client.id,
      input.preferredDepartments,
      client.publicationStatus === "published",
      ts
    );
  }
  emitPreviewChange("project_created");
  return enrichProjects([project])[0];
}

export function previewCreateTask(
  projectId: string,
  user: Profile,
  input: { title: string; description: string; workItemId?: string | null; assignedTo?: string | null; dueDate?: string | null }
): TaskItem {
  if (!canEditProject(user, projectId, input.workItemId)) throw new Error("Forbidden");
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");

  const ts = new Date().toISOString();
  const task: TaskItem = {
    id: crypto.randomUUID(),
    projectId,
    workItemId: input.workItemId ?? null,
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
  pushActivity(user, "created_task", `Added task "${task.title}"`, projectId, project.clientId, task.workItemId ?? null);
  emitPreviewChange("task_created");
  return task;
}

export function previewUpdateTask(taskId: string, user: Profile, status: TaskStatus): TaskItem {
  const db = getPreviewDb();
  const task = db.tasks.find((t) => t.id === taskId);
  if (!task) throw new Error("Task not found");
  if (!canEditProject(user, task.projectId, task.workItemId)) throw new Error("Forbidden");
  task.status = status;
  task.updatedAt = new Date().toISOString();
  if (task.workItemId) {
    const wi = db.workItems.find((w) => w.id === task.workItemId);
    if (wi && wi.status === "in_progress") {
      const wiTasks = db.tasks.filter((t) => t.workItemId === wi.id);
      const done = wiTasks.filter((t) => t.status === "done").length;
      if (wiTasks.length > 0) {
        wi.progress = Math.max(wi.progress, Math.round(30 + (done / wiTasks.length) * 45));
      }
      recalculateProjectRollup(wi.projectId);
    }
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
    workItemId?: string | null;
    departmentKey?: DepartmentKey | null;
    fileUrl?: string | null;
    storagePath?: string | null;
    externalUrl?: string | null;
    toolName?: string | null;
    mimeType?: string | null;
    fileSize?: number | null;
    isClientVisible?: boolean;
  }
): AssetItem {
  if (!canEditProject(user, projectId, input.workItemId)) throw new Error("Forbidden");
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");

  const wi = input.workItemId ? db.workItems.find((w) => w.id === input.workItemId) : null;
  const asset: AssetItem = {
    id: crypto.randomUUID(),
    projectId,
    clientId: project.clientId,
    workItemId: input.workItemId ?? null,
    departmentKey: input.departmentKey ?? wi?.departmentKey ?? null,
    title: input.title.trim(),
    category: input.category,
    fileUrl: input.fileUrl ?? null,
    storagePath: input.storagePath ?? null,
    externalUrl: input.externalUrl ?? null,
    toolName: input.toolName ?? null,
    mimeType: input.mimeType ?? null,
    fileSize: input.fileSize ?? null,
    uploadedBy: user.id,
    isClientVisible: Boolean(input.isClientVisible),
    createdAt: new Date().toISOString(),
  };
  db.assets.unshift(asset);
  pushActivity(user, "uploaded_asset", `Added asset "${asset.title}"`, projectId, project.clientId, asset.workItemId ?? null, asset.departmentKey ?? null);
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
    workItemId?: string | null;
    departmentKey?: DepartmentKey | null;
  }
): PromptRecord {
  if (!canEditProject(user, projectId, input.workItemId)) throw new Error("Forbidden");
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");
  const wi = input.workItemId ? db.workItems.find((w) => w.id === input.workItemId) : null;

  const existingSameTitle = db.prompts.filter(
    (p) => p.projectId === projectId && p.title.trim().toLowerCase() === input.title.trim().toLowerCase()
  );
  const maxVersion = existingSameTitle.reduce((max, p) => Math.max(max, p.version || 1), 0);

  const prompt: PromptRecord = {
    id: crypto.randomUUID(),
    projectId,
    workItemId: input.workItemId ?? null,
    departmentKey: input.departmentKey ?? wi?.departmentKey ?? null,
    title: input.title.trim(),
    promptText: input.promptText.trim(),
    aiTool: input.aiTool,
    model: input.model.trim(),
    settings: input.settings,
    outputSummary: input.outputSummary.trim(),
    outputUrl: input.outputUrl || null,
    version: maxVersion + 1,
    createdBy: user.id,
    createdAt: new Date().toISOString(),
  };
  db.prompts.unshift(prompt);
  pushActivity(user, "logged_prompt", `Logged ${prompt.aiTool} prompt "${prompt.title}" (v${prompt.version})`, projectId, project.clientId, prompt.workItemId ?? null, prompt.departmentKey ?? null);
  emitPreviewChange("prompt_created");
  return prompt;
}

export function previewSubmitDeliverable(
  projectId: string,
  user: Profile,
  input: {
    deliverableId?: string | null;
    workItemId?: string | null;
    title: string;
    description: string;
    fileUrl?: string | null;
    storagePath?: string | null;
    externalUrl?: string | null;
    notes: string;
    isDraft?: boolean;
  }
): Deliverable {
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");

  let deliverable = input.deliverableId
    ? db.deliverables.find((d) => d.id === input.deliverableId && d.projectId === projectId)
    : undefined;

  const targetWorkItemId = input.workItemId ?? deliverable?.workItemId ?? null;
  if (!canEditProject(user, projectId, targetWorkItemId)) {
    throw new Error("Only the project owner or Art Director can save or submit deliverables");
  }

  const ts = new Date().toISOString();
  const nextDelivStatus = input.isDraft ? "draft" : "submitted";

  if (!deliverable) {
    deliverable = {
      id: crypto.randomUUID(),
      projectId,
      workItemId: null,
      departmentKey: null,
      title: input.title.trim(),
      description: input.description.trim(),
      currentVersionId: null,
      status: nextDelivStatus,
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
    workItemId: null,
    versionNumber: nextVersionNumber,
    fileUrl: input.fileUrl || null,
    externalUrl: input.externalUrl || null,
    notes: input.notes.trim(),
    submittedBy: user.id,
    createdAt: ts,
  };
  deliverable.versions.push(version);
  deliverable.currentVersionId = version.id;
  deliverable.status = nextDelivStatus;
  deliverable.updatedAt = ts;

  project.status = input.isDraft ? "in_progress" : "submitted";
  project.progress = Math.max(project.progress, input.isDraft ? 55 : 80);
  project.blockingReason = null;
  project.updatedAt = ts;
  project.lastActivityAt = ts;

  pushActivity(
    user,
    input.isDraft ? "saved_deliverable_draft" : "submitted_deliverable",
    input.isDraft
      ? `Saved draft v${nextVersionNumber} of "${deliverable.title}"`
      : `Submitted v${nextVersionNumber} of "${deliverable.title}" for Art Director review`,
    projectId,
    project.clientId
  );

  if (!input.isDraft) {
    for (const ad of db.profiles.filter((p) => p.roleKey === "art_director" && p.isActive)) {
      pushNotification(
        ad.id,
        "Deliverable Ready for Review",
        `${user.fullName} submitted "${deliverable.title}" v${nextVersionNumber}.`,
        "info",
        projectId,
        `/projects/${projectId}`
      );
    }
  }

  emitPreviewChange("deliverable_submitted");
  return deliverable;
}

export function previewDeleteDeliverable(
  projectId: string,
  deliverableId: string,
  user: Profile
) {
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");

  const idx = db.deliverables.findIndex(
    (d) => d.id === deliverableId && d.projectId === projectId
  );
  if (idx < 0) throw new Error("Deliverable not found");
  const target = db.deliverables[idx];

  const isCreator = target.createdBy === user.id;
  if (!isCreator && !canEditProject(user, projectId, target.workItemId)) {
    throw new Error("Only the creator, project owner, or Art Director can delete this submission");
  }

  db.deliverables.splice(idx, 1);
  db.reviews = db.reviews.filter((r) => r.deliverableId !== deliverableId);
  db.approvals = db.approvals.filter((a) => a.deliverableId !== deliverableId);

  const remaining = db.deliverables.filter((d) => d.projectId === projectId);
  const ts = new Date().toISOString();
  if (remaining.length === 0 && project.status !== "completed") {
    project.status = project.ownerId ? "in_progress" : "available";
    project.progress = project.ownerId ? 40 : 15;
    project.blockingReason = null;
  } else if (remaining.length > 0 && project.status !== "completed") {
    if (remaining.some((d) => d.status === "client_approved")) {
      project.status = "client_approved";
    } else if (remaining.some((d) => d.status === "internally_approved")) {
      project.status = "internally_approved";
    } else if (remaining.some((d) => d.status === "revision_required")) {
      project.status = "revision_required";
    } else if (remaining.some((d) => d.status === "submitted")) {
      project.status = "submitted";
    } else {
      project.status = "in_progress";
    }
  }
  project.updatedAt = ts;
  project.lastActivityAt = ts;

  pushActivity(
    user,
    "deleted_deliverable",
    `Deleted submission "${target.title}"`,
    projectId,
    project.clientId
  );
  emitPreviewChange("deliverable_deleted");
  return { ok: true };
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
  if (user.roleKey !== "art_director") {
    throw new Error("Only an Art Director can review deliverables");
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
    workItemId: deliverable.workItemId ?? null,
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
    project.progress = Math.max(project.progress, 90);
    project.blockingReason = null;
    project.updatedAt = ts;
    project.lastActivityAt = ts;

    db.approvals.unshift({
      id: crypto.randomUUID(),
      projectId,
      workItemId: deliverable.workItemId ?? null,
      deliverableId: deliverable.id,
      versionId: deliverable.currentVersionId,
      stage: "art_director",
      actorId: user.id,
      decision: "approved",
      notes: input.feedback.trim() || "Approved by Art Director",
      createdAt: ts,
    });

    pushActivity(
      user,
      "internally_approved",
      `Approved "${deliverable.title}"`,
      projectId,
      project.clientId
    );

    if (project.ownerId) {
      pushNotification(
        project.ownerId,
        "Deliverable Approved",
        `${user.fullName} approved "${deliverable.title}".`,
        "success",
        projectId,
        `/projects/${projectId}`
      );
    }
  } else {
    deliverable.status = "revision_required";
    project.status = "revision_required";
    project.progress = Math.min(project.progress, 65);
    project.blockingReason = input.feedback.trim() || "Revision requested by Art Director";
    project.updatedAt = ts;
    project.lastActivityAt = ts;

    pushActivity(
      user,
      "requested_revision",
      `Requested changes on "${deliverable.title}": ${input.feedback.trim()}`,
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
  if (user.roleKey !== "art_director") {
    throw new Error("Only an Art Director can manage delivery");
  }
  const db = getPreviewDb();
  const deliverable = db.deliverables.find(
    (d) => d.id === input.deliverableId && d.projectId === projectId
  );
  if (!deliverable) throw new Error("Deliverable not found");
  return deliverable;
}

export function previewClientApproval(
  projectId: string,
  _user: Profile,
  input: {
    deliverableId: string;
    decision: "approved" | "revision_required";
    notes: string;
  }
): Deliverable {
  const db = getPreviewDb();
  const deliverable = db.deliverables.find(
    (d) => d.id === input.deliverableId && d.projectId === projectId
  );
  if (!deliverable) throw new Error("Deliverable not found");
  return deliverable;
}

export function previewAddComment(
  projectId: string,
  user: Profile,
  input: { body: string; isInternal: boolean; deliverableId?: string | null; workItemId?: string | null }
): CommentItem {
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");
  const client = db.clients.find((c) => c.id === project.clientId);
  if (!client || !canAccessClient(user, client)) throw new Error("Forbidden");

  const comment: CommentItem = {
    id: crypto.randomUUID(),
    projectId,
    workItemId: input.workItemId ?? null,
    deliverableId: input.deliverableId ?? null,
    authorId: user.id,
    body: input.body.trim(),
    isInternal: Boolean(input.isInternal),
    createdAt: new Date().toISOString(),
  };
  db.comments.push(comment);
  pushActivity(
    user,
    "commented",
    `${user.fullName} posted a comment`,
    projectId,
    project.clientId,
    comment.workItemId ?? null
  );
  emitPreviewChange("comment_added");
  return comment;
}

export function previewUpdateComment(
  projectId: string,
  commentId: string,
  user: Profile,
  body: string
): CommentItem {
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");
  const client = db.clients.find((c) => c.id === project.clientId);
  if (!client || !canAccessClient(user, client)) throw new Error("Forbidden");

  const target = db.comments.find((c) => c.id === commentId && c.projectId === projectId);
  if (!target) throw new Error("Message not found");
  if (target.authorId !== user.id) throw new Error("You can only edit your own messages");

  target.body = body.trim();
  emitPreviewChange("comment_updated");
  return target;
}

export function previewDeleteComment(
  projectId: string,
  commentId: string,
  user: Profile
) {
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");
  const client = db.clients.find((c) => c.id === project.clientId);
  if (!client || !canAccessClient(user, client)) throw new Error("Forbidden");

  const idx = db.comments.findIndex((c) => c.id === commentId && c.projectId === projectId);
  if (idx < 0) throw new Error("Message not found");
  const target = db.comments[idx];
  if (target.authorId !== user.id && user.roleKey !== "art_director") {
    throw new Error("Forbidden");
  }

  db.comments.splice(idx, 1);
  emitPreviewChange("comment_deleted");
  return { ok: true };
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
    workItemId?: string | null;
    departmentKey?: DepartmentKey | null;
  }
): ReportItem {
  if (!canEditProject(user, projectId, input.workItemId)) throw new Error("Forbidden");
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Project not found");
  const wi = input.workItemId ? db.workItems.find((w) => w.id === input.workItemId) : null;

  const report: ReportItem = {
    id: crypto.randomUUID(),
    projectId,
    clientId: project.clientId,
    workItemId: input.workItemId ?? null,
    departmentKey: input.departmentKey ?? wi?.departmentKey ?? null,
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
  pushActivity(user, "added_report", `Published ${report.platform} report "${report.title}"`, projectId, project.clientId, report.workItemId ?? null, report.departmentKey ?? null);
  emitPreviewChange("report_created");
  return report;
}

export function previewSmeInviteUser(
  actor: Profile,
  input: {
    email: string;
    fullName: string;
    avatarUrl?: string | null;
    roleKey: RoleKey;
    departmentKey: DepartmentKey | null;
    departmentKeys?: DepartmentKey[];
    clientId?: string | null;
    clientIds?: string[];
    provisionImmediately?: boolean;
    initialPassword?: string;
  }
): { invitation: ApprovedUserInvitation; profile?: Profile } {
  if (actor.roleKey !== "art_director") {
    throw new Error("Only an Art Director can invite or provision users");
  }
  const db = getPreviewDb();
  const normalizedEmail = input.email.trim().toLowerCase();

  if (db.profiles.some((p) => p.email.toLowerCase() === normalizedEmail)) {
    throw new Error("A user with this email already exists");
  }

  const depts: DepartmentKey[] =
    input.roleKey === "team_member"
      ? input.departmentKeys && input.departmentKeys.length > 0
        ? input.departmentKeys
        : input.departmentKey
        ? [input.departmentKey]
        : ["content_creator"]
      : [];

  const ts = new Date().toISOString();
  const inviteToken = crypto.randomBytes(16).toString("hex");
  const invitation: ApprovedUserInvitation = {
    id: crypto.randomUUID(),
    email: normalizedEmail,
    fullName: input.fullName.trim(),
    roleKey: input.roleKey,
    departmentKey: depts[0] ?? null,
    departmentKeys: depts,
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
      avatarUrl: input.avatarUrl ?? null,
      roleKey: input.roleKey,
      departmentKey: depts[0] ?? null,
      departmentKeys: depts,
      clientId: null,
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
  const depts =
    inv.departmentKeys?.length > 0
      ? inv.departmentKeys
      : inv.departmentKey
      ? [inv.departmentKey]
      : [];
  const profile: Profile = {
    id: crypto.randomUUID(),
    email: inv.email.toLowerCase(),
    fullName: fullName?.trim() || inv.fullName,
    avatarUrl: null,
    roleKey: inv.roleKey,
    departmentKey: depts[0] ?? null,
    departmentKeys: depts,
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
    avatarUrl?: string | null;
    roleKey?: RoleKey;
    departmentKey?: DepartmentKey | null;
    departmentKeys?: DepartmentKey[];
    isApproved?: boolean;
    isActive?: boolean;
    clientIds?: string[];
    newPassword?: string;
  }
): Profile {
  if (actor.roleKey !== "art_director") {
    throw new Error("Only an Art Director can modify user access");
  }
  const db = getPreviewDb();
  const target = db.profiles.find((p) => p.id === userId);
  if (!target) throw new Error("User not found");
  if (target.id === actor.id && patch.isActive === false) {
    throw new Error("You cannot deactivate your own active Art Director account");
  }

  if (patch.newPassword?.trim()) {
    const pw = patch.newPassword.trim();
    if (pw.length < 8) throw new Error("Password must be at least 8 characters");
    db.passwords[userId] = hashPassword(pw);
  }

  if (patch.avatarUrl !== undefined) target.avatarUrl = patch.avatarUrl;
  if (patch.roleKey !== undefined) target.roleKey = patch.roleKey;
  if (patch.departmentKeys !== undefined) {
    target.departmentKeys = patch.departmentKeys;
    target.departmentKey = patch.departmentKeys[0] ?? null;
  } else if (patch.departmentKey !== undefined) {
    target.departmentKey = patch.departmentKey;
    target.departmentKeys = patch.departmentKey ? [patch.departmentKey] : [];
  }
  if (target.roleKey !== "team_member") {
    target.departmentKey = null;
    target.departmentKeys = [];
  }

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
  if (actor.roleKey !== "art_director") throw new Error("Forbidden");
  const db = getPreviewDb();
  const inv = db.invitations.find((i) => i.id === invitationId);
  if (!inv) throw new Error("Invitation not found");
  inv.status = "revoked";
  pushActivity(actor, "revoked_invitation", `Revoked invitation for ${inv.email}`, null, null);
  emitPreviewChange("invitation_revoked");
}

export function previewSmeDeleteUser(actor: Profile, userId: string): void {
  if (actor.roleKey !== "art_director") {
    throw new Error("Only an Art Director can delete members");
  }
  if (userId === actor.id) {
    throw new Error("You cannot delete your own active Art Director account");
  }
  const db = getPreviewDb();
  const target = db.profiles.find((p) => p.id === userId);
  if (!target) throw new Error("Member not found");

  db.profiles = db.profiles.filter((p) => p.id !== userId);
  db.invitations = db.invitations.filter(
    (i) => i.email.toLowerCase() !== target.email.toLowerCase()
  );
  db.notifications = db.notifications.filter((n) => n.userId !== userId);
  for (const p of db.projects) {
    if (p.ownerId === userId) p.ownerId = null;
    p.collaboratorIds = p.collaboratorIds.filter((id) => id !== userId);
  }
  for (const w of db.workItems) {
    if (w.ownerId === userId) w.ownerId = null;
    w.collaboratorIds = w.collaboratorIds.filter((id) => id !== userId);
  }
  pushActivity(
    actor,
    "deleted_user",
    `Deleted member ${target.fullName} (${target.email})`,
    null,
    null
  );
  emitPreviewChange("user_deleted");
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
  if (actor.roleKey !== "art_director") throw new Error("Only an Art Director can manage the service catalogue");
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
  clients: EnrichedClient[];
  assets: AssetItem[];
  prompts: PromptRecord[];
} {
  const q = query.trim().toLowerCase();
  if (!q) return { projects: [], clients: [], assets: [], prompts: [] };

  const db = getPreviewDb();
  const snapshot = previewGetWorkspaceSnapshot(user);
  const authorizedProjectIds = new Set(snapshot.projects.map((p) => p.id));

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
      (a.title.toLowerCase().includes(q) || (a.toolName?.toLowerCase().includes(q) ?? false))
  );

  const prompts = db.prompts.filter(
    (p) =>
      authorizedProjectIds.has(p.projectId) &&
      (p.title.toLowerCase().includes(q) ||
        p.aiTool.toLowerCase().includes(q) ||
        p.promptText.toLowerCase().includes(q))
  );

  return {
    projects: projects.slice(0, 6),
    clients: clients.slice(0, 5),
    assets: assets.slice(0, 6),
    prompts: prompts.slice(0, 6),
  };
}

export function previewClaimProjectTicket(projectId: string, user: Profile) {
  if (user.roleKey !== "art_director" || !user.isApproved || !user.isActive) {
    throw new Error("Only an approved active Art Director can claim ticket responsibility");
  }
  const db = getPreviewDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (!project || project.publicationStatus !== "published") {
    throw new Error("Published ticket not found");
  }
  if (project.responsibleArtDirectorId) {
    throw new Error("Ticket is already claimed by another Art Director");
  }
  const ts = new Date().toISOString();
  project.responsibleArtDirectorId = user.id;
  project.artDirectorClaimedAt = ts;
  if (project.status === "available") project.status = "claimed";
  project.progress = Math.max(project.progress, 15);
  project.lastActivityAt = ts;
  project.updatedAt = ts;

  const client = db.clients.find((c) => c.id === project.clientId);
  if (client && !client.responsibleArtDirectorId) {
    client.responsibleArtDirectorId = user.id;
    client.artDirectorClaimedAt = ts;
    client.updatedAt = ts;
  }

  pushActivity(
    user,
    "claimed_client_responsibility",
    `${user.fullName} claimed exclusive Art Director responsibility for "${project.title}"`,
    project.id,
    project.clientId
  );
  emitPreviewChange("client_claimed");
  return project;
}

export function previewGetClientMemoryVault(user: Profile, clientId?: string | null) {
  const db = getPreviewDb();
  const snap = previewGetWorkspaceSnapshot(user);
  const authorizedClients = snap.clients.filter((c) => !clientId || c.id === clientId);
  const campaigns = snap.projects.filter((p) => !clientId || p.clientId === clientId);
  const projectIds = new Set(campaigns.map((p) => p.id));

  return {
    clients: authorizedClients,
    campaigns,
    assets: db.assets.filter((a) => projectIds.has(a.projectId)),
    prompts: db.prompts.filter((p) => projectIds.has(p.projectId)),
    deliverables: db.deliverables.filter((d) => projectIds.has(d.projectId)),
    reviews: db.reviews.filter((r) => projectIds.has(r.projectId)),
    approvals: db.approvals.filter((a) => projectIds.has(a.projectId)),
    reports: db.reports.filter((r) => projectIds.has(r.projectId)),
    profiles: snap.profiles,
  };
}

export function previewComputeRecommendedTeamMembers(
  user: Profile,
  clientId: string,
  parentProjectId?: string | null
): RecommendedTeamMember[] {
  const snap = previewGetWorkspaceSnapshot(user);
  const clientWork = snap.workItems.filter((w) => w.clientId === clientId);
  const activeMembers = snap.profiles.filter(
    (p) => p.roleKey === "team_member" && p.isActive && p.isApproved
  );

  const recs: RecommendedTeamMember[] = [];
  const depts: DepartmentKey[] = ["content_creator", "web_developer", "marketing"];
  for (const dk of depts) {
    const eligible = activeMembers.filter((m) => {
      const mDepts =
        m.departmentKeys?.length > 0
          ? m.departmentKeys
          : m.departmentKey
          ? [m.departmentKey]
          : [];
      return mDepts.includes(dk);
    });
    for (const m of eligible) {
      const priorOnClient = clientWork.filter((w) => w.departmentKey === dk && w.ownerId === m.id);
      if (priorOnClient.length === 0) continue;
      const workedOnParent = parentProjectId
        ? priorOnClient.some((w) => w.projectId === parentProjectId)
        : false;
      const completedDeliverables = priorOnClient.filter(
        (w) =>
          w.status === "completed" ||
          w.status === "client_approved" ||
          w.status === "internally_approved"
      ).length;
      const activeWipCount = snap.workItems.filter(
        (w) => w.ownerId === m.id && w.status !== "completed" && w.status !== "client_approved"
      ).length;
      recs.push({
        userId: m.id,
        fullName: m.fullName,
        email: m.email,
        departmentKey: dk,
        priorClientCampaigns: priorOnClient.length,
        completedDeliverables,
        activeWipCount,
        reason: workedOnParent
          ? `Worked on source campaign (${completedDeliverables} approved, ${activeWipCount} active WIP)`
          : `Handled ${priorOnClient.length} brief(s) for this client (${activeWipCount} active WIP)`,
      });
    }
  }
  return recs.sort(
    (a, b) =>
      b.completedDeliverables - a.completedDeliverables ||
      b.priorClientCampaigns - a.priorClientCampaigns ||
      a.activeWipCount - b.activeWipCount
  );
}

export function previewCreateRepeatCampaign(
  user: Profile,
  input: {
    clientId: string;
    sourceProjectId?: string | null;
    title?: string;
    requirements: string;
    additionalInstructions?: string;
    priority?: ProjectPriority;
    deadline?: string | null;
    publicationStatus: ClientPublicationStatus;
    reusedContext?: RepeatReusedContext;
    preferredDepartments?: DepartmentKey[];
  }
): Project {
  if (user.roleKey !== "art_director") {
    throw new Error("Only an Art Director can create repeat campaigns");
  }
  const db = getPreviewDb();
  const client = db.clients.find((c) => c.id === input.clientId);
  const source = input.sourceProjectId
    ? db.projects.find((p) => p.id === input.sourceProjectId)
    : undefined;
  if (!client) throw new Error("Client not found");
  if (input.sourceProjectId && !source) throw new Error("Source campaign not found");

  const ts = new Date().toISOString();
  const nextNum = db.projects.filter((p) => p.clientId === client.id).length + 1;
  const pubStatus = input.publicationStatus ?? "draft";
  const newProjId = crypto.randomUUID();
  const reused = input.reusedContext ?? {};

  const newProj: Project = {
    id: newProjId,
    clientId: client.id,
    parentProjectId: source?.id ?? null,
    campaignNumber: nextNum,
    isRepeatCampaign: Boolean(source),
    reusedContext: reused,
    title: input.title?.trim() || `${client.businessName} — Campaign #${nextNum}`,
    description: input.requirements.slice(0, 140),
    requirements: input.requirements,
    additionalInstructions: [
      input.additionalInstructions?.trim(),
      reused.reusedFeedbackSummary
        ? `Previous Campaign Feedback Context:\n${reused.reusedFeedbackSummary}`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    priority: input.priority ?? "medium",
    status: "available",
    publicationStatus: pubStatus,
    publishedAt: pubStatus === "published" ? ts : null,
    workPublishedAt: null,
    responsibleArtDirectorId: null,
    artDirectorClaimedAt: null,
    progress: pubStatus === "published" ? 10 : 0,
    deadline: input.deadline ?? null,
    ownerId: null,
    claimedAt: null,
    createdBy: user.id,
    blockingReason: null,
    lastActivityAt: ts,
    serviceIds: [],
    collaboratorIds: [],
    createdAt: ts,
    updatedAt: ts,
  };
  db.projects.unshift(newProj);

  if (pubStatus === "published" && client.publicationStatus !== "published") {
    client.publicationStatus = "published";
    client.publishedAt = ts;
    client.updatedAt = ts;
  }

  if (input.preferredDepartments && input.preferredDepartments.length > 0) {
    syncPreviewPreferredDepartments(
      db,
      newProjId,
      client.id,
      input.preferredDepartments,
      pubStatus === "published",
      ts
    );
  }

  for (const pid of reused.reusedPromptIds ?? []) {
    const srcPrompt = db.prompts.find((p) => p.id === pid);
    if (srcPrompt) {
      db.prompts.unshift({
        ...srcPrompt,
        id: crypto.randomUUID(),
        projectId: newProjId,
        workItemId: null,
        title: `[Ref from Campaign #${source?.campaignNumber ?? 1}] ${srcPrompt.title}`,
        version: 1,
        createdBy: user.id,
        createdAt: ts,
      });
    }
  }

  for (const aid of reused.reusedAssetIds ?? []) {
    const srcAsset = db.assets.find((a) => a.id === aid);
    if (srcAsset) {
      db.assets.unshift({
        ...srcAsset,
        id: crypto.randomUUID(),
        projectId: newProjId,
        workItemId: null,
        title: `[Ref from Campaign #${source?.campaignNumber ?? 1}] ${srcAsset.title}`,
        isClientVisible: false,
        uploadedBy: user.id,
        createdAt: ts,
      });
    }
  }

  if (pubStatus === "published") {
    for (const member of db.profiles.filter((p) => p.roleKey === "team_member" && p.isActive)) {
      pushNotification(
        member.id,
        "New Project Published",
        `${user.fullName} published "${newProj.title}".`,
        "info",
        newProjId,
        `/projects/${newProjId}`
      );
    }
  }

  pushActivity(
    user,
    pubStatus === "published" ? "published_repeat_campaign" : "created_repeat_campaign",
    source
      ? `${pubStatus === "published" ? "Published" : "Saved draft"} repeat campaign "${newProj.title}" linked to "${source.title}"`
      : `${pubStatus === "published" ? "Published" : "Saved draft"} campaign "${newProj.title}" for "${client.businessName}"`,
    newProjId,
    client.id
  );
  emitPreviewChange("client_updated");
  return newProj;
}
