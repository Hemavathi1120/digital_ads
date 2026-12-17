import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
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
  Department,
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

function mapProfile(r: Record<string, unknown>, clientId?: string | null): Profile {
  return {
    id: String(r.id),
    email: String(r.email),
    fullName: String(r.full_name),
    avatarUrl: (r.avatar_url as string | null) ?? null,
    roleKey: r.role_key as RoleKey,
    departmentKey: (r.department_key as DepartmentKey | null) ?? null,
    isApproved: Boolean(r.is_approved),
    isActive: Boolean(r.is_active),
    clientId: clientId ?? null,
    invitedBy: (r.invited_by as string | null) ?? null,
    lastLoginAt: (r.last_login_at as string | null) ?? null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapClient(r: Record<string, unknown>, assignedMemberIds: string[]): Client {
  return {
    id: String(r.id),
    businessName: String(r.business_name),
    contactPerson: String(r.contact_person),
    email: String(r.email),
    phone: String(r.phone || ""),
    address: String(r.address || ""),
    website: (r.website as string | null) ?? null,
    logoUrl: (r.logo_url as string | null) ?? null,
    brandAssets: (r.brand_assets as ClientFileRef[]) ?? [],
    referenceFiles: (r.reference_files as ClientFileRef[]) ?? [],
    requirements: String(r.requirements || ""),
    createdBy: (r.created_by as string | null) ?? null,
    isActive: Boolean(r.is_active),
    assignedMemberIds,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapService(r: Record<string, unknown>): ServiceItem {
  return {
    id: String(r.id),
    departmentKey: r.department_key as DepartmentKey,
    name: String(r.name),
    description: String(r.description || ""),
    isEnabled: Boolean(r.is_enabled),
    sortOrder: Number(r.sort_order ?? 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export async function supabaseGetWorkspaceSnapshot(user: Profile): Promise<WorkspaceSnapshot> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");

  const [
    profilesRes,
    invitationsRes,
    deptsRes,
    servicesRes,
    clientsRes,
    clientMembersRes,
    projectsRes,
    projServicesRes,
    projMembersRes,
    notificationsRes,
    activityRes,
  ] = await Promise.all([
    supabase.from("profiles").select("*").order("created_at", { ascending: true }),
    user.roleKey === "sme"
      ? supabase.from("approved_users_invitations").select("*").order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    supabase.from("departments").select("*").order("name"),
    supabase.from("services").select("*").order("sort_order"),
    supabase.from("clients").select("*").order("created_at", { ascending: false }),
    supabase.from("client_members").select("client_id, user_id"),
    supabase.from("projects").select("*").order("last_activity_at", { ascending: false }),
    supabase.from("project_services").select("project_id, service_id"),
    supabase.from("project_members").select("project_id, user_id, member_role"),
    supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(40),
    supabase.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(60),
  ]);

  const cmRows = (clientMembersRes.data ?? []) as Array<{ client_id: string; user_id: string }>;
  const profiles = (profilesRes.data ?? []).map((r) => {
    const firstClient = cmRows.find((cm) => cm.user_id === r.id)?.client_id ?? null;
    return mapProfile(r as Record<string, unknown>, firstClient);
  });

  const clients = (clientsRes.data ?? []).map((c) => {
    const members = cmRows.filter((cm) => cm.client_id === c.id).map((cm) => cm.user_id);
    return mapClient(c as Record<string, unknown>, members);
  });

  const services = (servicesRes.data ?? []).map((s) => mapService(s as Record<string, unknown>));
  const psRows = (projServicesRes.data ?? []) as Array<{ project_id: string; service_id: string }>;
  const pmRows = (projMembersRes.data ?? []) as Array<{
    project_id: string;
    user_id: string;
    member_role: string;
  }>;

  const projects: EnrichedProject[] = (projectsRes.data ?? []).map((p) => {
    const serviceIds = psRows.filter((x) => x.project_id === p.id).map((x) => x.service_id);
    const collaboratorIds = pmRows
      .filter((x) => x.project_id === p.id && x.member_role === "collaborator")
      .map((x) => x.user_id);
    return {
      id: String(p.id),
      clientId: String(p.client_id),
      title: String(p.title),
      description: String(p.description || ""),
      requirements: String(p.requirements || ""),
      priority: p.priority as ProjectPriority,
      status: p.status as ProjectStatus,
      progress: Number(p.progress ?? 0),
      deadline: (p.deadline as string | null) ?? null,
      ownerId: (p.owner_id as string | null) ?? null,
      claimedAt: (p.claimed_at as string | null) ?? null,
      createdBy: (p.created_by as string | null) ?? null,
      blockingReason: (p.blocking_reason as string | null) ?? null,
      lastActivityAt: String(p.last_activity_at),
      serviceIds,
      collaboratorIds,
      createdAt: String(p.created_at),
      updatedAt: String(p.updated_at),
      client: clients.find((c) => c.id === p.client_id) ?? null,
      owner: p.owner_id ? profiles.find((u) => u.id === p.owner_id) ?? null : null,
      collaborators: collaboratorIds
        .map((id) => profiles.find((u) => u.id === id))
        .filter((u): u is Profile => Boolean(u)),
      services: serviceIds
        .map((id) => services.find((s) => s.id === id))
        .filter((s): s is ServiceItem => Boolean(s)),
    };
  });

  const invitations: ApprovedUserInvitation[] = (invitationsRes.data ?? []).map((i) => ({
    id: String(i.id),
    email: String(i.email),
    fullName: String(i.full_name),
    roleKey: i.role_key as RoleKey,
    departmentKey: (i.department_key as DepartmentKey | null) ?? null,
    clientId: (i.client_id as string | null) ?? null,
    invitedBy: (i.invited_by as string | null) ?? null,
    status: i.status as ApprovedUserInvitation["status"],
    inviteToken: String(i.invite_token),
    expiresAt: String(i.expires_at),
    createdAt: String(i.created_at),
  }));

  const departments: Department[] = (deptsRes.data ?? []).map((d) => ({
    id: String(d.id),
    key: d.key as DepartmentKey,
    name: String(d.name),
    description: String(d.description || ""),
    isActive: Boolean(d.is_active),
    createdAt: String(d.created_at),
  }));

  const notifications: NotificationItem[] = (notificationsRes.data ?? []).map((n) => ({
    id: String(n.id),
    userId: String(n.user_id),
    projectId: (n.project_id as string | null) ?? null,
    title: String(n.title),
    message: String(n.message),
    type: n.type as NotificationItem["type"],
    isRead: Boolean(n.is_read),
    link: (n.link as string | null) ?? null,
    createdAt: String(n.created_at),
  }));

  const activityLogs: ActivityLog[] = (activityRes.data ?? []).map((a) => ({
    id: String(a.id),
    projectId: (a.project_id as string | null) ?? null,
    clientId: (a.client_id as string | null) ?? null,
    actorId: (a.actor_id as string | null) ?? null,
    actorName: String(a.actor_name),
    action: String(a.action),
    details: String(a.details || ""),
    createdAt: String(a.created_at),
  }));

  return {
    mode: "supabase",
    currentUser: user,
    profiles,
    invitations,
    departments,
    services,
    clients,
    projects,
    notifications,
    activityLogs,
  };
}

export async function supabaseGetProjectDetail(
  projectId: string,
  user: Profile
): Promise<ProjectDetailSnapshot | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const snap = await supabaseGetWorkspaceSnapshot(user);
  const project = snap.projects.find((p) => p.id === projectId);
  if (!project) return null;

  const isClient = user.roleKey === "client";
  const [tasksRes, assetsRes, promptsRes, delivRes, versRes, commentsRes, reviewsRes, approvalsRes, reportsRes] =
    await Promise.all([
      isClient
        ? Promise.resolve({ data: [] })
        : supabase.from("tasks").select("*").eq("project_id", projectId).order("sort_order"),
      supabase.from("assets").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
      isClient
        ? Promise.resolve({ data: [] })
        : supabase.from("prompts").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
      supabase.from("deliverables").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
      supabase.from("deliverable_versions").select("*").eq("project_id", projectId).order("version_number"),
      supabase.from("comments").select("*").eq("project_id", projectId).order("created_at"),
      isClient
        ? Promise.resolve({ data: [] })
        : supabase.from("reviews").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
      supabase.from("approvals").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
      supabase.from("reports").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
    ]);

  const versions = (versRes.data ?? []).map(
    (v): DeliverableVersion => ({
      id: String(v.id),
      deliverableId: String(v.deliverable_id),
      projectId: String(v.project_id),
      versionNumber: Number(v.version_number),
      fileUrl: (v.file_url as string | null) ?? null,
      externalUrl: (v.external_url as string | null) ?? null,
      notes: String(v.notes || ""),
      submittedBy: (v.submitted_by as string | null) ?? null,
      createdAt: String(v.created_at),
    })
  );

  const deliverables: Deliverable[] = (delivRes.data ?? []).map((d) => ({
    id: String(d.id),
    projectId: String(d.project_id),
    title: String(d.title),
    description: String(d.description || ""),
    currentVersionId: (d.current_version_id as string | null) ?? null,
    status: d.status as Deliverable["status"],
    createdBy: (d.created_by as string | null) ?? null,
    createdAt: String(d.created_at),
    updatedAt: String(d.updated_at),
    versions: versions.filter((v) => v.deliverableId === d.id),
  }));

  return {
    project,
    tasks: (tasksRes.data ?? []).map((t): TaskItem => ({
      id: String(t.id),
      projectId: String(t.project_id),
      title: String(t.title),
      description: String(t.description || ""),
      status: t.status as TaskStatus,
      assignedTo: (t.assigned_to as string | null) ?? null,
      dueDate: (t.due_date as string | null) ?? null,
      sortOrder: Number(t.sort_order ?? 0),
      createdBy: (t.created_by as string | null) ?? null,
      createdAt: String(t.created_at),
      updatedAt: String(t.updated_at),
    })),
    assets: (assetsRes.data ?? []).map((a): AssetItem => ({
      id: String(a.id),
      projectId: String(a.project_id),
      clientId: String(a.client_id),
      title: String(a.title),
      category: a.category as AssetCategory,
      fileUrl: (a.file_url as string | null) ?? null,
      storagePath: (a.storage_path as string | null) ?? null,
      externalUrl: (a.external_url as string | null) ?? null,
      toolName: (a.tool_name as string | null) ?? null,
      mimeType: (a.mime_type as string | null) ?? null,
      fileSize: (a.file_size as number | null) ?? null,
      uploadedBy: (a.uploaded_by as string | null) ?? null,
      isClientVisible: Boolean(a.is_client_visible),
      createdAt: String(a.created_at),
    })),
    prompts: (promptsRes.data ?? []).map((p): PromptRecord => ({
      id: String(p.id),
      projectId: String(p.project_id),
      title: String(p.title),
      promptText: String(p.prompt_text),
      aiTool: String(p.ai_tool),
      model: String(p.model || ""),
      settings: (p.settings as Record<string, string | number | boolean>) ?? {},
      outputSummary: String(p.output_summary || ""),
      outputUrl: (p.output_url as string | null) ?? null,
      version: Number(p.version ?? 1),
      createdBy: (p.created_by as string | null) ?? null,
      createdAt: String(p.created_at),
    })),
    deliverables,
    comments: (commentsRes.data ?? []).map((c): CommentItem => ({
      id: String(c.id),
      projectId: String(c.project_id),
      deliverableId: (c.deliverable_id as string | null) ?? null,
      authorId: String(c.author_id),
      body: String(c.body),
      isInternal: Boolean(c.is_internal),
      createdAt: String(c.created_at),
    })),
    reviews: (reviewsRes.data ?? []).map((r): ReviewItem => ({
      id: String(r.id),
      projectId: String(r.project_id),
      deliverableId: (r.deliverable_id as string | null) ?? null,
      versionId: (r.version_id as string | null) ?? null,
      reviewerId: String(r.reviewer_id),
      reviewerRole: r.reviewer_role as RoleKey,
      decision: r.decision as ReviewItem["decision"],
      feedback: String(r.feedback || ""),
      createdAt: String(r.created_at),
    })),
    approvals: (approvalsRes.data ?? []).map((a): ApprovalRecord => ({
      id: String(a.id),
      projectId: String(a.project_id),
      deliverableId: (a.deliverable_id as string | null) ?? null,
      versionId: (a.version_id as string | null) ?? null,
      stage: a.stage as ApprovalRecord["stage"],
      actorId: String(a.actor_id),
      decision: a.decision as ApprovalRecord["decision"],
      notes: String(a.notes || ""),
      createdAt: String(a.created_at),
    })),
    reports: (reportsRes.data ?? []).map((r): ReportItem => ({
      id: String(r.id),
      projectId: String(r.project_id),
      clientId: String(r.client_id),
      title: String(r.title),
      platform: String(r.platform),
      metrics: (r.metrics as Record<string, string | number>) ?? {},
      reportUrl: (r.report_url as string | null) ?? null,
      summary: String(r.summary || ""),
      createdBy: (r.created_by as string | null) ?? null,
      isClientVisible: Boolean(r.is_client_visible),
      createdAt: String(r.created_at),
    })),
    activityLogs: snap.activityLogs.filter((l) => l.projectId === projectId),
  };
}

export async function supabaseClaimProject(projectId: string, user: Profile) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await supabase.rpc("claim_project", {
    p_project_id: projectId,
    p_user_id: user.id,
  });
  if (error) {
    if (error.message.includes("already claimed") || error.message.includes("unavailable")) {
      throw new Error("CONFLICT: This project has already been claimed by another member");
    }
    throw new Error(error.message);
  }
  return data;
}

export async function supabaseInviteUser(
  actor: Profile,
  input: {
    email: string;
    fullName: string;
    roleKey: RoleKey;
    departmentKey: DepartmentKey | null;
    clientId?: string | null;
    clientIds?: string[];
  }
) {
  const admin = createSupabaseAdminClient();
  if (!admin) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is required to invite and provision Supabase users");
  }
  const normalizedEmail = input.email.trim().toLowerCase();
  const { data: inviteData, error: inviteErr } = await admin.auth.admin.inviteUserByEmail(
    normalizedEmail,
    {
      data: { full_name: input.fullName.trim(), role_key: input.roleKey },
    }
  );
  if (inviteErr || !inviteData.user) {
    throw new Error(inviteErr?.message || "Failed to send Supabase invitation");
  }

  const userId = inviteData.user.id;
  await admin.from("profiles").upsert({
    id: userId,
    email: normalizedEmail,
    full_name: input.fullName.trim(),
    role_key: input.roleKey,
    department_key: input.roleKey === "team_member" ? input.departmentKey : null,
    is_approved: true,
    is_active: true,
    invited_by: actor.id,
  });

  const { data: invRow } = await admin
    .from("approved_users_invitations")
    .upsert({
      email: normalizedEmail,
      full_name: input.fullName.trim(),
      role_key: input.roleKey,
      department_key: input.roleKey === "team_member" ? input.departmentKey : null,
      client_id: input.clientId ?? null,
      invited_by: actor.id,
      status: "pending",
    })
    .select("*")
    .single();

  const targets = new Set(input.clientIds ?? []);
  if (input.clientId) targets.add(input.clientId);
  for (const cid of targets) {
    await admin.from("client_members").upsert({
      client_id: cid,
      user_id: userId,
      access_role: input.roleKey === "client" ? "client_owner" : "member",
    });
  }

  await admin.from("activity_logs").insert({
    actor_id: actor.id,
    actor_name: actor.fullName,
    action: "invited_user",
    details: `Invited ${input.fullName} (${normalizedEmail}) as ${input.roleKey}`,
  });

  return invRow;
}
