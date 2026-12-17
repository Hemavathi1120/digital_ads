import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  previewAcceptInvitation,
  previewAddComment,
  previewClaimProject,
  previewCreateAsset,
  previewCreateClient,
  previewCreateProject,
  previewCreatePrompt,
  previewCreateReport,
  previewCreateTask,
  previewGetProjectDetail,
  previewGetWorkspaceSnapshot,
  previewGlobalSearch,
  previewMarkNotificationsRead,
  previewReviewDeliverable,
  previewSmeForwardToClient,
  previewSmeInviteUser,
  previewSmeManageService,
  previewSmeRevokeInvitation,
  previewSmeUpdateUser,
  previewSubmitDeliverable,
  previewUpdateClient,
  previewUpdateProject,
  previewUpdateTask,
  previewClientApproval,
} from "./preview-repo";
import {
  supabaseClaimProject,
  supabaseGetProjectDetail,
  supabaseGetWorkspaceSnapshot,
  supabaseInviteUser,
} from "./supabase-repo";
import {
  sbAddComment,
  sbClientApproval,
  sbCreateAsset,
  sbCreateClient,
  sbCreateProject,
  sbCreatePrompt,
  sbCreateReport,
  sbCreateTask,
  sbMarkNotificationsRead,
  sbReviewDeliverable,
  sbSmeForwardToClient,
  sbSmeManageService,
  sbSmeUpdateUser,
  sbSubmitDeliverable,
  sbUpdateClient,
  sbUpdateProject,
  sbUpdateTask,
} from "./supabase-mutations";
import {
  AssetCategory,
  Client,
  ClientFileRef,
  DepartmentKey,
  Profile,
  ProjectDetailSnapshot,
  ProjectPriority,
  ProjectStatus,
  RoleKey,
  TaskStatus,
  WorkspaceSnapshot,
} from "@/types/domain";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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
  if (isSupabaseConfigured()) {
    return supabaseGetProjectDetail(projectId, user);
  }
  return previewGetProjectDetail(projectId, user);
}

export async function claimProjectAtomic(projectId: string, user: Profile) {
  if (isSupabaseConfigured()) {
    return supabaseClaimProject(projectId, user);
  }
  return previewClaimProject(projectId, user);
}

export async function updateProjectWorkflow(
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
) {
  if (isSupabaseConfigured()) {
    return sbUpdateProject(projectId, user, patch);
  }
  return previewUpdateProject(projectId, user, patch);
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
    assignedMemberIds: string[];
  }
) {
  if (isSupabaseConfigured()) {
    return sbCreateClient(user, input);
  }
  return previewCreateClient(user, input);
}

export async function updateClientRecord(
  user: Profile,
  clientId: string,
  input: Partial<Omit<Client, "id" | "createdAt">>
) {
  if (isSupabaseConfigured()) {
    return sbUpdateClient(user, clientId, input);
  }
  return previewUpdateClient(user, clientId, input);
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
  }
) {
  if (isSupabaseConfigured()) {
    return sbCreateProject(user, input);
  }
  return previewCreateProject(user, input);
}

export async function createTaskRecord(
  projectId: string,
  user: Profile,
  input: { title: string; description: string; assignedTo?: string | null; dueDate?: string | null }
) {
  if (isSupabaseConfigured()) {
    return sbCreateTask(projectId, user, input);
  }
  return previewCreateTask(projectId, user, input);
}

export async function updateTaskStatus(taskId: string, user: Profile, status: TaskStatus) {
  if (isSupabaseConfigured()) {
    return sbUpdateTask(taskId, user, status);
  }
  return previewUpdateTask(taskId, user, status);
}

export async function createAssetRecord(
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
) {
  if (isSupabaseConfigured()) {
    return sbCreateAsset(projectId, user, input);
  }
  return previewCreateAsset(projectId, user, input);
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
  }
) {
  if (isSupabaseConfigured()) {
    return sbCreatePrompt(projectId, user, input);
  }
  return previewCreatePrompt(projectId, user, input);
}

export async function submitDeliverableVersion(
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
) {
  if (isSupabaseConfigured()) {
    return sbSubmitDeliverable(projectId, user, input);
  }
  return previewSubmitDeliverable(projectId, user, input);
}

export async function reviewDeliverable(
  projectId: string,
  user: Profile,
  input: { deliverableId: string; decision: "approved" | "revision_required"; feedback: string }
) {
  if (isSupabaseConfigured()) {
    return sbReviewDeliverable(projectId, user, input);
  }
  return previewReviewDeliverable(projectId, user, input);
}

export async function forwardDeliverableToClient(
  projectId: string,
  user: Profile,
  input: { deliverableId: string; notes?: string }
) {
  if (isSupabaseConfigured()) {
    return sbSmeForwardToClient(projectId, user, input);
  }
  return previewSmeForwardToClient(projectId, user, input);
}

export async function clientApproveDeliverable(
  projectId: string,
  user: Profile,
  input: { deliverableId: string; decision: "approved" | "revision_required"; notes: string }
) {
  if (isSupabaseConfigured()) {
    return sbClientApproval(projectId, user, input);
  }
  return previewClientApproval(projectId, user, input);
}

export async function addCommentRecord(
  projectId: string,
  user: Profile,
  input: { body: string; isInternal: boolean; deliverableId?: string | null }
) {
  if (isSupabaseConfigured()) {
    return sbAddComment(projectId, user, input);
  }
  return previewAddComment(projectId, user, input);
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
  }
) {
  if (isSupabaseConfigured()) {
    return sbCreateReport(projectId, user, input);
  }
  return previewCreateReport(projectId, user, input);
}

export async function smeInviteUser(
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
) {
  if (isSupabaseConfigured()) {
    return supabaseInviteUser(actor, input);
  }
  return previewSmeInviteUser(actor, input);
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
    roleKey?: RoleKey;
    departmentKey?: DepartmentKey | null;
    isApproved?: boolean;
    isActive?: boolean;
    clientIds?: string[];
  }
) {
  if (isSupabaseConfigured()) {
    return sbSmeUpdateUser(actor, userId, patch);
  }
  return previewSmeUpdateUser(actor, userId, patch);
}

export async function smeRevokeInvitation(actor: Profile, invitationId: string) {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) throw new Error("Supabase not configured");
    await supabase
      .from("approved_users_invitations")
      .update({ status: "revoked" })
      .eq("id", invitationId);
    return;
  }
  previewSmeRevokeInvitation(actor, invitationId);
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
  if (isSupabaseConfigured()) {
    return sbSmeManageService(actor, action, input);
  }
  return previewSmeManageService(actor, action, input);
}

export async function markNotificationsRead(userId: string, notificationId?: string) {
  if (isSupabaseConfigured()) {
    return sbMarkNotificationsRead(userId, notificationId);
  }
  return previewMarkNotificationsRead(userId, notificationId);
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
    const promptsRes =
      supabase && user.roleKey !== "client"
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

