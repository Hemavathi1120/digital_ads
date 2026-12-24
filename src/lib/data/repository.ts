import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getClientApprovalPath } from "@/lib/auth/crypto";
import { emitLiveChange } from "@/lib/realtime/live-bus";
import {
  previewAcceptInvitation,
  previewAddComment,
  previewDeleteComment,
  previewUpdateComment,
  previewClaimClientResponsibility,
  previewClaimProject,
  previewClaimProjectTicket,
  previewClaimWorkItem,
  previewComputeRecommendedTeamMembers,
  previewConfigureProjectDepartments,
  previewCreateAsset,
  previewCreateClient,
  previewCreateProject,
  previewCreatePrompt,
  previewCreateRepeatCampaign,
  previewCreateReport,
  previewCreateTask,
  previewDeleteClient,
  previewDeleteProject,
  previewGetClientMemoryVault,
  previewGetProjectDetail,
  previewGetWorkspaceSnapshot,
  previewGlobalSearch,
  previewMarkNotificationsRead,
  previewReviewDeliverable,
  previewSmeForwardToClient,
  previewSmeInviteUser,
  previewSmeManageService,
  previewSmeRevokeInvitation,
  previewSmeDeleteUser,
  previewSmeTransferClientOwnership,
  previewSmeUpdateUser,
  previewSubmitDeliverable,
  previewDeleteDeliverable,
  previewUpdateClient,
  previewUpdateProject,
  previewUpdateTask,
  previewUpdateWorkItem,
  previewClientApproval,
} from "./preview-repo";
import {
  supabaseClaimClientResponsibility,
  supabaseClaimProject,
  supabaseClaimWorkItem,
  supabaseComputeRecommendedTeamMembers,
  supabaseGetClientMemoryVault,
  supabaseGetProjectDetail,
  supabaseGetWorkspaceSnapshot,
  supabaseInviteUser,
} from "./supabase-repo";
import {
  sbAddComment,
  sbDeleteComment,
  sbUpdateComment,
  sbClaimProjectTicket,
  sbClientApproval,
  sbConfigureProjectDepartments,
  sbCreateAsset,
  sbCreateClient,
  sbCreateProject,
  sbCreatePrompt,
  sbCreateRepeatCampaign,
  sbCreateReport,
  sbCreateTask,
  sbDeleteClient,
  sbDeleteProject,
  sbMarkNotificationsRead,
  sbReviewDeliverable,
  sbSmeForwardToClient,
  sbSmeManageService,
  sbSmeTransferClientOwnership,
  sbSmeUpdateUser,
  sbSmeDeleteUser,
  sbSubmitDeliverable,
  sbDeleteDeliverable,
  sbUpdateClient,
  sbUpdateProject,
  sbUpdateTask,
  sbUpdateWorkItem,
} from "./supabase-mutations";
import {
  AssetCategory,
  Client,
  ClientFileRef,
  ClientPublicationStatus,
  DepartmentKey,
  NotificationItem,
  Profile,
  ProjectDetailSnapshot,
  ProjectPriority,
  ProjectStatus,
  RepeatReusedContext,
  RoleKey,
  TaskStatus,
  WorkspaceSnapshot,
} from "@/types/domain";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function withLiveEmit<T>(
  eventType: string,
  projectId: string | null | undefined,
  work: Promise<T> | T
): Promise<T> {
  const result = await work;
  emitLiveChange(eventType, projectId);
  return result;
}

export async function getNotificationsForUser(user: Profile): Promise<NotificationItem[]> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return [];
    const { data } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(40);
    return (data ?? []).map((n) => ({
      id: String(n.id),
      userId: String(n.user_id),
      projectId: (n.project_id as string | null) ?? null,
      workItemId: (n.work_item_id as string | null) ?? null,
      title: String(n.title),
      message: String(n.message),
      type: n.type as NotificationItem["type"],
      isRead: Boolean(n.is_read),
      link: (n.link as string | null) ?? null,
      createdAt: String(n.created_at),
    }));
  }
  return previewGetWorkspaceSnapshot(user).notifications;
}

export async function getWorkspaceSnapshot(user: Profile): Promise<WorkspaceSnapshot> {
  if (isSupabaseConfigured()) {
    return supabaseGetWorkspaceSnapshot(user);
  }
  return previewGetWorkspaceSnapshot(user);
}

export async function getProjectDetail(
  projectId: string,
  user: Profile
): Promise<ProjectDetailSnapshot | null> {
  const detail = isSupabaseConfigured()
    ? await supabaseGetProjectDetail(projectId, user)
    : previewGetProjectDetail(projectId, user);
  if (!detail) return null;

  const isApproved =
    detail.project.status === "internally_approved" ||
    detail.project.status === "sent_to_client" ||
    detail.project.status === "client_approved" ||
    detail.project.status === "completed" ||
    detail.deliverables.some(
      (d) =>
        d.status === "internally_approved" ||
        d.status === "sent_to_client" ||
        d.status === "client_approved"
    );

  return {
    ...detail,
    clientApprovalUrl: isApproved ? getClientApprovalPath(projectId) : null,
  };
}

export async function claimClientResponsibilityAtomic(clientId: string, user: Profile) {
  return withLiveEmit(
    "client_claimed",
    null,
    isSupabaseConfigured()
      ? supabaseClaimClientResponsibility(clientId, user)
      : previewClaimClientResponsibility(clientId, user)
  );
}

export async function claimProjectTicketAtomic(projectId: string, user: Profile) {
  return withLiveEmit(
    "project_claimed",
    projectId,
    isSupabaseConfigured()
      ? sbClaimProjectTicket(projectId, user)
      : previewClaimProjectTicket(projectId, user)
  );
}

export async function getClientMemoryVault(user: Profile, clientId?: string | null) {
  if (isSupabaseConfigured()) {
    return supabaseGetClientMemoryVault(user, clientId);
  }
  return previewGetClientMemoryVault(user, clientId);
}

export async function getRecommendedTeamMembers(
  user: Profile,
  clientId: string,
  parentProjectId?: string | null
) {
  if (isSupabaseConfigured()) {
    return supabaseComputeRecommendedTeamMembers(user, clientId, parentProjectId);
  }
  return previewComputeRecommendedTeamMembers(user, clientId, parentProjectId);
}

export async function createRepeatCampaignRecord(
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
) {
  return withLiveEmit(
    "project_created",
    null,
    isSupabaseConfigured()
      ? sbCreateRepeatCampaign(user, input)
      : previewCreateRepeatCampaign(user, input)
  );
}

export async function smeTransferClientOwnership(
  actor: Profile,
  clientId: string,
  newArtDirectorId: string | null
) {
  return withLiveEmit(
    "client_transferred",
    null,
    isSupabaseConfigured()
      ? sbSmeTransferClientOwnership(actor, clientId, newArtDirectorId)
      : previewSmeTransferClientOwnership(actor, clientId, newArtDirectorId)
  );
}

export async function configureProjectDepartments(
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
) {
  if (isSupabaseConfigured()) {
    return withLiveEmit(
      "project_updated",
      projectId,
      sbConfigureProjectDepartments(projectId, user, input)
    );
  }
  return withLiveEmit(
    "project_updated",
    projectId,
    previewConfigureProjectDepartments(projectId, user, input)
  );
}

export async function claimWorkItemAtomic(workItemId: string, user: Profile) {
  return withLiveEmit(
    "work_item_claimed",
    null,
    isSupabaseConfigured()
      ? supabaseClaimWorkItem(workItemId, user)
      : previewClaimWorkItem(workItemId, user)
  );
}

export async function updateWorkItemRecord(
  workItemId: string,
  user: Profile,
  patch: {
    status?: ProjectStatus;
    progress?: number;
    blockingReason?: string | null;
    ownerId?: string | null;
    collaboratorIds?: string[];
  }
) {
  return withLiveEmit(
    "work_item_updated",
    null,
    isSupabaseConfigured()
      ? sbUpdateWorkItem(workItemId, user, patch)
      : previewUpdateWorkItem(workItemId, user, patch)
  );
}

export async function claimProjectAtomic(projectId: string, user: Profile) {
  return withLiveEmit(
    "project_claimed",
    projectId,
    isSupabaseConfigured()
      ? supabaseClaimProject(projectId, user)
      : previewClaimProject(projectId, user)
  );
}

export async function updateProjectWorkflow(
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
) {
  return withLiveEmit(
    "project_updated",
    projectId,
    isSupabaseConfigured()
      ? sbUpdateProject(projectId, user, patch)
      : previewUpdateProject(projectId, user, patch)
  );
}

export async function deleteProjectRecord(projectId: string, user: Profile) {
  return withLiveEmit(
    "project_deleted",
    projectId,
    isSupabaseConfigured()
      ? sbDeleteProject(projectId, user)
      : previewDeleteProject(projectId, user)
  );
}

export async function createClientRecord(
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
) {
  return withLiveEmit(
    "client_created",
    null,
    isSupabaseConfigured()
      ? sbCreateClient(user, input)
      : previewCreateClient(user, input)
  );
}

export async function updateClientRecord(
  user: Profile,
  clientId: string,
  input: Partial<Omit<Client, "id" | "createdAt">> & { preferredDepartments?: DepartmentKey[] }
) {
  return withLiveEmit(
    "client_updated",
    null,
    isSupabaseConfigured()
      ? sbUpdateClient(user, clientId, input)
      : previewUpdateClient(user, clientId, input)
  );
}

export async function deleteClientRecord(clientId: string, user: Profile) {
  return withLiveEmit(
    "client_deleted",
    null,
    isSupabaseConfigured()
      ? sbDeleteClient(clientId, user)
      : previewDeleteClient(clientId, user)
  );
}

export async function createProjectRecord(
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
) {
  return withLiveEmit(
    "project_created",
    null,
    isSupabaseConfigured()
      ? sbCreateProject(user, input)
      : previewCreateProject(user, input)
  );
}

export async function createTaskRecord(
  projectId: string,
  user: Profile,
  input: { title: string; description: string; workItemId?: string | null; assignedTo?: string | null; dueDate?: string | null }
) {
  return withLiveEmit(
    "task_created",
    projectId,
    isSupabaseConfigured()
      ? sbCreateTask(projectId, user, input)
      : previewCreateTask(projectId, user, input)
  );
}

export async function updateTaskStatus(taskId: string, user: Profile, status: TaskStatus) {
  return withLiveEmit(
    "task_updated",
    null,
    isSupabaseConfigured()
      ? sbUpdateTask(taskId, user, status)
      : previewUpdateTask(taskId, user, status)
  );
}

export async function createAssetRecord(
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
) {
  return withLiveEmit(
    "asset_created",
    projectId,
    isSupabaseConfigured()
      ? sbCreateAsset(projectId, user, input)
      : previewCreateAsset(projectId, user, input)
  );
}

export async function createPromptRecord(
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
) {
  return withLiveEmit(
    "prompt_created",
    projectId,
    isSupabaseConfigured()
      ? sbCreatePrompt(projectId, user, input)
      : previewCreatePrompt(projectId, user, input)
  );
}

export async function submitDeliverableVersion(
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
) {
  return withLiveEmit(
    "deliverable_submitted",
    projectId,
    isSupabaseConfigured()
      ? sbSubmitDeliverable(projectId, user, input)
      : previewSubmitDeliverable(projectId, user, input)
  );
}

export async function deleteDeliverableRecord(
  projectId: string,
  deliverableId: string,
  user: Profile
) {
  return withLiveEmit(
    "deliverable_deleted",
    projectId,
    isSupabaseConfigured()
      ? sbDeleteDeliverable(projectId, deliverableId, user)
      : previewDeleteDeliverable(projectId, deliverableId, user)
  );
}

export async function reviewDeliverable(
  projectId: string,
  user: Profile,
  input: { deliverableId: string; decision: "approved" | "revision_required"; feedback: string }
) {
  if (isSupabaseConfigured()) {
    return withLiveEmit(
      "deliverable_reviewed",
      projectId,
      sbReviewDeliverable(projectId, user, input)
    );
  }
  return withLiveEmit(
    "deliverable_reviewed",
    projectId,
    previewReviewDeliverable(projectId, user, input)
  );
}

export async function forwardDeliverableToClient(
  projectId: string,
  user: Profile,
  input: { deliverableId: string; notes?: string }
) {
  if (isSupabaseConfigured()) {
    return withLiveEmit(
      "deliverable_forwarded",
      projectId,
      sbSmeForwardToClient(projectId, user, input)
    );
  }
  return withLiveEmit(
    "deliverable_forwarded",
    projectId,
    previewSmeForwardToClient(projectId, user, input)
  );
}

export async function clientApproveDeliverable(
  projectId: string,
  user: Profile,
  input: { deliverableId: string; decision: "approved" | "revision_required"; notes: string }
) {
  if (isSupabaseConfigured()) {
    return withLiveEmit(
      "client_approved",
      projectId,
      sbClientApproval(projectId, user, input)
    );
  }
  return withLiveEmit(
    "client_approved",
    projectId,
    previewClientApproval(projectId, user, input)
  );
}

export async function addCommentRecord(
  projectId: string,
  user: Profile,
  input: { body: string; isInternal: boolean; deliverableId?: string | null; workItemId?: string | null }
) {
  return withLiveEmit(
    "comment_created",
    projectId,
    isSupabaseConfigured()
      ? sbAddComment(projectId, user, input)
      : previewAddComment(projectId, user, input)
  );
}

export async function updateCommentRecord(
  projectId: string,
  commentId: string,
  user: Profile,
  body: string
) {
  return withLiveEmit(
    "comment_updated",
    projectId,
    isSupabaseConfigured()
      ? sbUpdateComment(projectId, commentId, user, body)
      : previewUpdateComment(projectId, commentId, user, body)
  );
}

export async function deleteCommentRecord(
  projectId: string,
  commentId: string,
  user: Profile
) {
  return withLiveEmit(
    "comment_deleted",
    projectId,
    isSupabaseConfigured()
      ? sbDeleteComment(projectId, commentId, user)
      : previewDeleteComment(projectId, commentId, user)
  );
}

export async function createReportRecord(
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
) {
  return withLiveEmit(
    "report_created",
    projectId,
    isSupabaseConfigured()
      ? sbCreateReport(projectId, user, input)
      : previewCreateReport(projectId, user, input)
  );
}

export async function smeInviteUser(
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
) {
  return withLiveEmit(
    "user_invited",
    null,
    isSupabaseConfigured()
      ? supabaseInviteUser(actor, input)
      : previewSmeInviteUser(actor, input)
  );
}

export async function acceptUserInvitation(token: string, password: string, fullName?: string) {
  if (isSupabaseConfigured()) {
    throw new Error("Supabase invitations complete via Supabase Auth email recovery link");
  }
  return previewAcceptInvitation(token, password, fullName);
}

export async function smeUpdateUser(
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
) {
  return withLiveEmit(
    "user_updated",
    null,
    isSupabaseConfigured()
      ? sbSmeUpdateUser(actor, userId, patch)
      : previewSmeUpdateUser(actor, userId, patch)
  );
}

export async function smeRevokeInvitation(actor: Profile, invitationId: string) {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) throw new Error("Supabase not configured");
    await supabase
      .from("approved_users_invitations")
      .update({ status: "revoked" })
      .eq("id", invitationId);
    emitLiveChange("invitation_revoked", null);
    return;
  }
  previewSmeRevokeInvitation(actor, invitationId);
  emitLiveChange("invitation_revoked", null);
}

export async function smeDeleteUser(actor: Profile, userId: string) {
  return withLiveEmit(
    "user_deleted",
    null,
    isSupabaseConfigured()
      ? sbSmeDeleteUser(actor, userId)
      : previewSmeDeleteUser(actor, userId)
  );
}

export async function smeManageService(
  actor: Profile,
  action: "create" | "update",
  input: {
    id?: string;
    departmentKey: DepartmentKey;
    name: string;
    description: string;
    isEnabled?: boolean;
  }
) {
  return withLiveEmit(
    "service_updated",
    null,
    isSupabaseConfigured()
      ? sbSmeManageService(actor, action, input)
      : previewSmeManageService(actor, action, input)
  );
}

export async function markNotificationsRead(userId: string, notificationId?: string) {
  return withLiveEmit(
    "notifications_read",
    null,
    isSupabaseConfigured()
      ? sbMarkNotificationsRead(userId, notificationId)
      : previewMarkNotificationsRead(userId, notificationId)
  );
}

export async function globalSearchWorkspace(user: Profile, query: string) {
  if (isSupabaseConfigured()) {
    const snap = await supabaseGetWorkspaceSnapshot(user);
    const q = query.trim().toLowerCase();
    if (!q) return { projects: [], clients: [], assets: [], prompts: [] };
    const supabase = await createSupabaseServerClient();
    const projects = snap.projects.filter(
      (p) => p.title.toLowerCase().includes(q) || (p.client?.businessName.toLowerCase().includes(q) ?? false)
    );
    const clients = snap.clients.filter((c) => c.businessName.toLowerCase().includes(q));
    const assetsRes = supabase
      ? await supabase.from("assets").select("*").ilike("title", `%${q}%`).limit(6)
      : { data: [] };
    const promptsRes = supabase
      ? await supabase.from("prompts").select("*").ilike("title", `%${q}%`).limit(6)
      : { data: [] };
    return {
      projects: projects.slice(0, 6),
      clients: clients.slice(0, 5),
      assets: assetsRes.data ?? [],
      prompts: promptsRes.data ?? [],
    };
  }
  return previewGlobalSearch(user, query);
}
