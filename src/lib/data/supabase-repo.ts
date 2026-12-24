import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  ActivityLog,
  ApprovalRecord,
  ApprovedUserInvitation,
  AssetCategory,
  AssetItem,
  ClientFileRef,
  ClientPublicationStatus,
  CommentItem,
  Deliverable,
  DeliverableVersion,
  Department,
  DepartmentKey,
  EnrichedClient,
  EnrichedProject,
  EnrichedWorkItem,
  NotificationItem,
  Profile,
  ProjectDepartment,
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
  WorkspaceSnapshot,
} from "@/types/domain";

function userDepartments(user: Profile): DepartmentKey[] {
  if (user.departmentKeys?.length > 0) return user.departmentKeys;
  return user.departmentKey ? [user.departmentKey] : [];
}

function mapProfile(
  r: Record<string, unknown>,
  departmentKeys: DepartmentKey[],
  clientId?: string | null
): Profile {
  const rawRole = String(r.role_key || "");
  const roleKey: RoleKey =
    rawRole === "sme" || rawRole === "art_director" ? "art_director" : "team_member";
  const legacyDept = (r.department_key as DepartmentKey | null) ?? null;
  const normalized =
    departmentKeys.length > 0 ? departmentKeys : legacyDept ? [legacyDept] : [];
  return {
    id: String(r.id),
    email: String(r.email),
    fullName: String(r.full_name),
    avatarUrl: (r.avatar_url as string | null) ?? null,
    roleKey,
    departmentKey: normalized[0] ?? legacyDept,
    departmentKeys: normalized,
    isApproved: Boolean(r.is_approved),
    isActive: Boolean(r.is_active),
    clientId: clientId ?? null,
    invitedBy: (r.invited_by as string | null) ?? null,
    lastLoginAt: (r.last_login_at as string | null) ?? null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapClient(
  r: Record<string, unknown>,
  assignedMemberIds: string[],
  profiles: Profile[]
): EnrichedClient {
  const adId = (r.responsible_art_director_id as string | null) ?? null;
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
    additionalInstructions: String(r.additional_instructions || ""),
    deadline: (r.deadline as string | null) ?? null,
    priority: (r.priority as ProjectPriority) ?? "medium",
    publicationStatus: (r.publication_status as ClientPublicationStatus) ?? "published",
    publishedAt: (r.published_at as string | null) ?? null,
    responsibleArtDirectorId: adId,
    artDirectorClaimedAt: (r.art_director_claimed_at as string | null) ?? null,
    responsibleArtDirector: adId ? profiles.find((p) => p.id === adId) ?? null : null,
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
  const profileReader = createSupabaseAdminClient() ?? supabase;

  const [
    profilesRes,
    userDeptsRes,
    invitationsRes,
    deptsRes,
    servicesRes,
    clientsRes,
    clientMembersRes,
    projectsRes,
    projServicesRes,
    projMembersRes,
    projDeptsRes,
    workItemsRes,
    workCollabsRes,
    notificationsRes,
    activityRes,
    claimHistoryRes,
  ] = await Promise.all([
    profileReader.from("profiles").select("*").order("created_at", { ascending: true }),
    profileReader.from("user_departments").select("user_id, department_key"),
    user.roleKey === "art_director"
      ? supabase.from("approved_users_invitations").select("*").order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    supabase.from("departments").select("*").order("name"),
    supabase.from("services").select("*").order("sort_order"),
    supabase.from("clients").select("*").order("created_at", { ascending: false }),
    supabase.from("client_members").select("client_id, user_id"),
    supabase.from("projects").select("*").order("last_activity_at", { ascending: false }),
    supabase.from("project_services").select("project_id, service_id"),
    profileReader.from("project_members").select("project_id, user_id, member_role"),
    profileReader.from("project_departments").select("*"),
    profileReader.from("work_items").select("*").order("created_at", { ascending: false }),
    supabase.from("work_collaborators").select("work_item_id, user_id"),
    supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(40),
    supabase.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(80),
    profileReader
      .from("activity_logs")
      .select("project_id, actor_id, actor_name, action, details, created_at")
      .in("action", [
        "claimed_project",
        "released_project",
        "submitted_deliverable",
        "uploaded_asset",
        "logged_prompt",
      ])
      .order("created_at", { ascending: false }),
  ]);

  const udRows = (userDeptsRes.error ? [] : userDeptsRes.data ?? []) as Array<{
    user_id: string;
    department_key: DepartmentKey;
  }>;
  const cmRows = (clientMembersRes.data ?? []) as Array<{ client_id: string; user_id: string }>;

  const profiles = (profilesRes.data ?? [])
    .filter((r) => String(r.role_key || "") !== "client")
    .map((r) => {
      const firstClient = cmRows.find((cm) => cm.user_id === r.id)?.client_id ?? null;
      const dKeys = udRows.filter((u) => u.user_id === r.id).map((u) => u.department_key);
      return mapProfile(r as Record<string, unknown>, dKeys, firstClient);
    });

  const allClients = (clientsRes.data ?? []).map((c) => {
    const members = cmRows.filter((cm) => cm.client_id === c.id).map((cm) => cm.user_id);
    return mapClient(c as Record<string, unknown>, members, profiles);
  });

  const services = (servicesRes.data ?? []).map((s) => mapService(s as Record<string, unknown>));
  const psRows = (projServicesRes.data ?? []) as Array<{ project_id: string; service_id: string }>;
  const pmRows = (projMembersRes.data ?? []) as Array<{
    project_id: string;
    user_id: string;
    member_role: string;
  }>;
  const pdRows = (projDeptsRes.error ? [] : projDeptsRes.data ?? []) as Array<Record<string, unknown>>;
  const wiRows = (workItemsRes.error ? [] : workItemsRes.data ?? []) as Array<Record<string, unknown>>;
  const wcRows = (workCollabsRes.error ? [] : workCollabsRes.data ?? []) as Array<{
    work_item_id: string;
    user_id: string;
  }>;

  const rawProjects = (projectsRes.data ?? []) as Array<Record<string, unknown>>;
  const depts = userDepartments(user);

  // Filter clients: Art Director sees all; Team Member sees clients with published status or any published project
  const clients = allClients.filter((c) => {
    if (user.roleKey === "art_director") return true;
    return (
      c.publicationStatus === "published" ||
      rawProjects.some(
        (p) =>
          String(p.client_id) === c.id &&
          String(p.publication_status || "published") === "published"
      )
    );
  });

  const visibleClientIds = new Set(clients.map((c) => c.id));

  const projectDepartments: ProjectDepartment[] = pdRows.map((d) => ({
    id: String(d.id),
    projectId: String(d.project_id),
    clientId: String(d.client_id),
    departmentKey: d.department_key as DepartmentKey,
    instructions: String(d.instructions || ""),
    expectedDeliverables: String(d.expected_deliverables || ""),
    deadline: (d.deadline as string | null) ?? null,
    serviceIds: (d.service_ids as string[]) ?? [],
    isPublished: Boolean(d.is_published),
    publishedAt: (d.published_at as string | null) ?? null,
    createdAt: String(d.created_at),
    updatedAt: String(d.updated_at),
  }));

  const workItems: EnrichedWorkItem[] = wiRows
    .filter((w) => {
      if (!visibleClientIds.has(String(w.client_id))) return false;
      if (user.roleKey === "team_member") {
        return Boolean(w.is_published) && depts.includes(w.department_key as DepartmentKey);
      }
      return true;
    })
    .map((w) => {
      const id = String(w.id);
      const proj = rawProjects.find((p) => String(p.id) === String(w.project_id));
      const client = clients.find((c) => c.id === String(w.client_id)) ?? null;
      const collabIds = wcRows.filter((wc) => wc.work_item_id === id).map((wc) => wc.user_id);
      const svcIds = (w.service_ids as string[]) ?? [];
      const ownerId = (w.owner_id as string | null) ?? null;
      const adId = proj?.is_repeat_campaign
        ? (proj?.responsible_art_director_id as string | null) ?? null
        : (proj?.responsible_art_director_id as string | null) ??
          client?.responsibleArtDirectorId ??
          null;
      return {
        id,
        projectId: String(w.project_id),
        clientId: String(w.client_id),
        departmentKey: w.department_key as DepartmentKey,
        title: String(w.title),
        instructions: String(w.instructions || ""),
        expectedDeliverables: String(w.expected_deliverables || ""),
        serviceIds: svcIds,
        priority: (w.priority as ProjectPriority) ?? "medium",
        deadline: (w.deadline as string | null) ?? null,
        status: w.status as ProjectStatus,
        progress: Number(w.progress ?? 0),
        ownerId,
        claimedAt: (w.claimed_at as string | null) ?? null,
        collaboratorIds: collabIds,
        blockingReason: (w.blocking_reason as string | null) ?? null,
        isPublished: Boolean(w.is_published),
        publishedAt: (w.published_at as string | null) ?? null,
        lastActivityAt: String(w.last_activity_at),
        createdAt: String(w.created_at),
        updatedAt: String(w.updated_at),
        owner: ownerId ? profiles.find((u) => u.id === ownerId) ?? null : null,
        collaborators: collabIds
          .map((cid) => profiles.find((u) => u.id === cid))
          .filter((u): u is Profile => Boolean(u)),
        services: svcIds
          .map((sid) => services.find((s) => s.id === sid))
          .filter((s): s is ServiceItem => Boolean(s)),
        clientName: client?.businessName ?? "Client",
        projectTitle: String(proj?.title ?? "Project"),
        responsibleArtDirector: adId ? profiles.find((u) => u.id === adId) ?? null : null,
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

  const claimHistoryRows = (claimHistoryRes.error ? [] : claimHistoryRes.data ?? []) as Array<{
    project_id: string | null;
    actor_id: string | null;
    actor_name: string | null;
    action: string;
    details: string | null;
    created_at: string;
  }>;

  const projects: EnrichedProject[] = rawProjects
    .filter((p) => {
      if (user.roleKey === "art_director") return true;
      return String(p.publication_status || "published") === "published";
    })
    .map((p) => {
      const pid = String(p.id);
      const client = clients.find((c) => c.id === String(p.client_id)) ?? null;
      const serviceIds = psRows.filter((x) => x.project_id === pid).map((x) => x.service_id);
      const collaboratorIds = pmRows
        .filter((x) => x.project_id === pid && x.member_role === "collaborator")
        .map((x) => x.user_id);
      const isRepeat = Boolean(p.is_repeat_campaign);
      const adId = (p.responsible_art_director_id as string | null) ?? client?.responsibleArtDirectorId ?? null;
      const adProfile = adId ? profiles.find((u) => u.id === adId) ?? null : null;
      const rawOwnerId = (p.owner_id as string | null) ?? null;
      const fallbackOwnerId =
        pmRows.find((x) => x.project_id === pid && x.member_role === "owner")?.user_id ??
        wiRows.find((w) => String(w.project_id) === pid && Boolean(w.owner_id))?.owner_id ??
        null;
      let ownerId = rawOwnerId ?? (fallbackOwnerId ? String(fallbackOwnerId) : null);
      let owner = ownerId ? profiles.find((u) => u.id === ownerId) ?? null : null;
      let ownerNameFallback: string | null = null;

      if (!owner && String(p.status) !== "available") {
        let claimLog: (typeof claimHistoryRows)[number] | null = null;
        let workLog: (typeof claimHistoryRows)[number] | null = null;
        for (const row of claimHistoryRows) {
          if (row.project_id !== pid) continue;
          if (row.action === "released_project") break;
          if (row.action === "claimed_project" && !claimLog) {
            claimLog = row;
            break;
          }
          if (!workLog) {
            workLog = row;
          }
        }
        const matchedLog = claimLog ?? workLog;
        if (matchedLog) {
          if (!ownerId && matchedLog.actor_id) {
            ownerId = String(matchedLog.actor_id);
            owner = profiles.find((u) => u.id === ownerId) ?? null;
          }
          const actorName = String(matchedLog.actor_name || "").trim();
          if (actorName) ownerNameFallback = actorName;
        }
      }

      return {
        id: pid,
        clientId: String(p.client_id),
        parentProjectId: (p.parent_project_id as string | null) ?? null,
        campaignNumber: Number(p.campaign_number ?? 1),
        isRepeatCampaign: isRepeat,
        reusedContext: (p.reused_context as RepeatReusedContext | null) ?? null,
        title: String(p.title),
        description: String(p.description || ""),
        requirements: String(p.requirements || ""),
        additionalInstructions: String(p.additional_instructions || ""),
        priority: p.priority as ProjectPriority,
        status: p.status as ProjectStatus,
        publicationStatus: (p.publication_status as ClientPublicationStatus) ?? client?.publicationStatus ?? "published",
        publishedAt: (p.published_at as string | null) ?? client?.publishedAt ?? null,
        workPublishedAt: (p.work_published_at as string | null) ?? null,
        responsibleArtDirectorId: adId,
        artDirectorClaimedAt: (p.art_director_claimed_at as string | null) ?? client?.artDirectorClaimedAt ?? null,
        progress: Number(p.progress ?? 0),
        deadline: (p.deadline as string | null) ?? null,
        ownerId,
        claimedAt: (p.claimed_at as string | null) ?? null,
        createdBy: (p.created_by as string | null) ?? null,
        blockingReason: (p.blocking_reason as string | null) ?? null,
        lastActivityAt: String(p.last_activity_at),
        serviceIds,
        collaboratorIds,
        createdAt: String(p.created_at),
        updatedAt: String(p.updated_at),
        client,
        owner,
        ownerNameFallback,
        responsibleArtDirector: adProfile,
        collaborators: collaboratorIds
          .map((id) => profiles.find((u) => u.id === id))
          .filter((u): u is Profile => Boolean(u)),
        services: serviceIds
          .map((id) => services.find((s) => s.id === id))
          .filter((s): s is ServiceItem => Boolean(s)),
        departments: projectDepartments.filter(
          (d) =>
            d.projectId === pid &&
            (user.roleKey !== "team_member" ||
              d.isPublished ||
              String(p.publication_status || "published") === "published")
        ),
        workItems: workItems.filter((w) => w.projectId === pid),
      };
    });

  const invitations: ApprovedUserInvitation[] = (invitationsRes.data ?? []).map((i) => ({
    id: String(i.id),
    email: String(i.email),
    fullName: String(i.full_name),
    roleKey: i.role_key as RoleKey,
    departmentKey: (i.department_key as DepartmentKey | null) ?? null,
    departmentKeys: i.department_key ? [i.department_key as DepartmentKey] : [],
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
    workItemId: (n.work_item_id as string | null) ?? null,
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
    workItemId: (a.work_item_id as string | null) ?? null,
    departmentKey: (a.department_key as DepartmentKey | null) ?? null,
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
    workItems,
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

  const [tasksRes, assetsRes, promptsRes, delivRes, versRes, commentsRes, reviewsRes, approvalsRes, reportsRes] =
    await Promise.all([
      supabase.from("tasks").select("*").eq("project_id", projectId).order("sort_order"),
      supabase.from("assets").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
      supabase.from("prompts").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
      supabase.from("deliverables").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
      supabase.from("deliverable_versions").select("*").eq("project_id", projectId).order("version_number"),
      supabase.from("comments").select("*").eq("project_id", projectId).order("created_at"),
      supabase.from("reviews").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
      supabase.from("approvals").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
      supabase.from("reports").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
    ]);

  const versions = (versRes.data ?? []).map(
    (v): DeliverableVersion => ({
      id: String(v.id),
      deliverableId: String(v.deliverable_id),
      projectId: String(v.project_id),
      workItemId: (v.work_item_id as string | null) ?? null,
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
    workItemId: (d.work_item_id as string | null) ?? null,
    departmentKey: (d.department_key as DepartmentKey | null) ?? null,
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
      workItemId: (t.work_item_id as string | null) ?? null,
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
    assets: (assetsRes.data ?? []).map((a): AssetItem => {
      const rawUrl = (a.file_url as string | null) ?? null;
      const sp = (a.storage_path as string | null) ?? null;
      const resolvedUrl =
        sp && rawUrl && rawUrl.includes("/storage/v1/object/sign/")
          ? `/api/storage/file?bucket=project-assets&path=${encodeURIComponent(sp)}`
          : rawUrl;
      return {
        id: String(a.id),
        projectId: String(a.project_id),
        clientId: String(a.client_id),
        workItemId: (a.work_item_id as string | null) ?? null,
        departmentKey: (a.department_key as DepartmentKey | null) ?? null,
        title: String(a.title),
        category: a.category as AssetCategory,
        fileUrl: resolvedUrl,
        storagePath: sp,
        externalUrl: (a.external_url as string | null) ?? null,
        toolName: (a.tool_name as string | null) ?? null,
        mimeType: (a.mime_type as string | null) ?? null,
        fileSize: (a.file_size as number | null) ?? null,
        uploadedBy: (a.uploaded_by as string | null) ?? null,
        isClientVisible: Boolean(a.is_client_visible),
        createdAt: String(a.created_at),
      };
    }),
    prompts: (promptsRes.data ?? []).map((p): PromptRecord => ({
        id: String(p.id),
        projectId: String(p.project_id),
        workItemId: (p.work_item_id as string | null) ?? null,
        departmentKey: (p.department_key as DepartmentKey | null) ?? null,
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
      workItemId: (c.work_item_id as string | null) ?? null,
      deliverableId: (c.deliverable_id as string | null) ?? null,
      authorId: String(c.author_id),
      body: String(c.body),
      isInternal: Boolean(c.is_internal),
      createdAt: String(c.created_at),
    })),
    reviews: (reviewsRes.data ?? []).map((r): ReviewItem => ({
      id: String(r.id),
      projectId: String(r.project_id),
      workItemId: (r.work_item_id as string | null) ?? null,
      deliverableId: (r.deliverable_id as string | null) ?? null,
      versionId: (r.version_id as string | null) ?? null,
      reviewerId: String(r.reviewer_id),
      reviewerRole:
        String(r.reviewer_role) === "sme" ? "art_director" : (r.reviewer_role as RoleKey),
      decision: r.decision as ReviewItem["decision"],
      feedback: String(r.feedback || ""),
      createdAt: String(r.created_at),
    })),
    approvals: (approvalsRes.data ?? []).map((a): ApprovalRecord => ({
      id: String(a.id),
      projectId: String(a.project_id),
      workItemId: (a.work_item_id as string | null) ?? null,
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
        workItemId: (r.work_item_id as string | null) ?? null,
        departmentKey: (r.department_key as DepartmentKey | null) ?? null,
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

export async function supabaseClaimClientResponsibility(clientId: string, user: Profile) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await supabase.rpc("claim_client_responsibility", {
    p_client_id: clientId,
    p_user_id: user.id,
  });
  if (error) {
    if (error.message.includes("already claimed") || error.message.includes("not published")) {
      throw new Error("CONFLICT: " + error.message);
    }
    throw new Error(error.message);
  }
  return data;
}

export async function supabaseClaimWorkItem(workItemId: string, user: Profile) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await supabase.rpc("claim_work_item", {
    p_work_item_id: workItemId,
    p_user_id: user.id,
  });
  if (error) {
    if (error.message.includes("already claimed") || error.message.includes("unavailable")) {
      throw new Error("CONFLICT: This work item has already been claimed by another team member");
    }
    throw new Error(error.message);
  }
  const admin = createSupabaseAdminClient();
  if (admin && data) {
    const claimed = data as { project_id: string; title: string };
    const { data: proj } = await admin
      .from("projects")
      .select("responsible_art_director_id")
      .eq("id", claimed.project_id)
      .single();
    if (proj?.responsible_art_director_id) {
      await admin.from("notifications").insert({
        user_id: proj.responsible_art_director_id,
        project_id: claimed.project_id,
        work_item_id: workItemId,
        title: "Work Item Claimed",
        message: `${user.fullName} claimed "${claimed.title}".`,
        type: "info",
        link: `/projects/${claimed.project_id}`,
      });
    }
  }
  return data;
}

export async function supabaseClaimProject(projectId: string, user: Profile) {
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  // Atomic conditional update ensures two users can never claim the same project simultaneously
  const ts = new Date().toISOString();
  const { data, error } = await supabase
    .from("projects")
    .update({
      owner_id: user.id,
      status: "claimed",
      claimed_at: ts,
      progress: 20,
      last_activity_at: ts,
      updated_at: ts,
    })
    .eq("id", projectId)
    .eq("publication_status", "published")
    .eq("status", "available")
    .is("owner_id", null)
    .select("*")
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) {
    throw new Error("CONFLICT: This project has already been claimed by another member");
  }

  await supabase.from("project_members").upsert({
    project_id: projectId,
    user_id: user.id,
    member_role: "owner",
    added_by: user.id,
  });

  await supabase.from("activity_logs").insert({
    project_id: projectId,
    client_id: data.client_id,
    actor_id: user.id,
    actor_name: user.fullName,
    action: "claimed_project",
    details: `${user.fullName} took responsibility for "${data.title}"`,
  });

  const { data: ads } = await supabase
    .from("profiles")
    .select("id")
    .in("role_key", ["art_director", "sme"])
    .eq("is_approved", true)
    .eq("is_active", true);

  if (ads && ads.length > 0) {
    await supabase.from("notifications").insert(
      ads.map((ad) => ({
        user_id: ad.id,
        project_id: projectId,
        title: "Project Claimed",
        message: `${user.fullName} took responsibility for "${data.title}".`,
        type: "info",
        link: `/projects/${projectId}`,
      }))
    );
  }
  return data;
}

export async function supabaseInviteUser(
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
  const admin = createSupabaseAdminClient();
  if (!admin) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is required to invite and provision Supabase users");
  }
  const normalizedEmail = input.email.trim().toLowerCase();
  const depts: DepartmentKey[] =
    input.roleKey === "team_member"
      ? input.departmentKeys && input.departmentKeys.length > 0
        ? input.departmentKeys
        : input.departmentKey
        ? [input.departmentKey]
        : ["content_creator"]
      : [];

  let userId: string;
  let inviteStatus: "pending" | "accepted" = "pending";

  if (input.provisionImmediately) {
    const password = input.initialPassword?.trim() || "";
    if (password.length < 8) {
      throw new Error("Initial password must be at least 8 characters");
    }
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: input.fullName.trim(), role_key: input.roleKey },
    });
    if (createErr || !created.user) {
      throw new Error(createErr?.message || "Failed to provision Supabase user");
    }
    userId = created.user.id;
    inviteStatus = "accepted";
  } else {
    const { data: inviteData, error: inviteErr } = await admin.auth.admin.inviteUserByEmail(
      normalizedEmail,
      {
        data: { full_name: input.fullName.trim(), role_key: input.roleKey },
      }
    );
    if (inviteErr || !inviteData.user) {
      throw new Error(inviteErr?.message || "Failed to send Supabase invitation");
    }
    userId = inviteData.user.id;
  }

  const { error: profileErr } = await admin.from("profiles").upsert({
    id: userId,
    email: normalizedEmail,
    full_name: input.fullName.trim(),
    avatar_url: input.avatarUrl ?? null,
    role_key: input.roleKey,
    department_key: depts[0] ?? null,
    is_approved: true,
    is_active: true,
    invited_by: actor.id,
  });
  if (profileErr) throw new Error(profileErr.message);

  if (depts.length > 0) {
    await admin
      .from("user_departments")
      .upsert(depts.map((dk) => ({ user_id: userId, department_key: dk })));
  }

  const { data: invRow } = await admin
    .from("approved_users_invitations")
    .upsert({
      email: normalizedEmail,
      full_name: input.fullName.trim(),
      role_key: input.roleKey,
      department_key: depts[0] ?? null,
      client_id: input.clientId ?? null,
      invited_by: actor.id,
      status: inviteStatus,
    })
    .select("*")
    .single();

  const targets = new Set(input.clientIds ?? []);
  if (input.clientId) targets.add(input.clientId);
  for (const cid of targets) {
    await admin.from("client_members").upsert({
      client_id: cid,
      user_id: userId,
      access_role: "member",
    });
  }

  await admin.from("activity_logs").insert({
    actor_id: actor.id,
    actor_name: actor.fullName,
    action: "invited_user",
    details: `${input.provisionImmediately ? "Provisioned" : "Invited"} ${input.fullName} (${normalizedEmail}) as ${input.roleKey}`,
  });

  return invRow;
}

export async function supabaseGetClientMemoryVault(
  user: Profile,
  clientId?: string | null
): Promise<{
  clients: EnrichedClient[];
  campaigns: EnrichedProject[];
  assets: AssetItem[];
  prompts: PromptRecord[];
  deliverables: Deliverable[];
  reviews: ReviewItem[];
  approvals: ApprovalRecord[];
  reports: ReportItem[];
  profiles: Profile[];
}> {
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const snap = await supabaseGetWorkspaceSnapshot(user);
  const authorizedClients = snap.clients.filter((c) => !clientId || c.id === clientId);
  const authorizedProjects = snap.projects.filter((p) => !clientId || p.clientId === clientId);
  const projectIds = authorizedProjects.map((p) => p.id);

  if (projectIds.length === 0) {
    return {
      clients: authorizedClients,
      campaigns: [],
      assets: [],
      prompts: [],
      deliverables: [],
      reviews: [],
      approvals: [],
      reports: [],
      profiles: snap.profiles,
    };
  }

  const [assetsRes, promptsRes, delivRes, versRes, reviewsRes, approvalsRes, reportsRes] =
    await Promise.all([
      supabase.from("assets").select("*").in("project_id", projectIds).order("created_at", { ascending: false }),
      supabase.from("prompts").select("*").in("project_id", projectIds).order("created_at", { ascending: false }),
      supabase.from("deliverables").select("*").in("project_id", projectIds).order("created_at", { ascending: false }),
      supabase.from("deliverable_versions").select("*").in("project_id", projectIds).order("version_number"),
      supabase.from("reviews").select("*").in("project_id", projectIds).order("created_at", { ascending: false }),
      supabase.from("approvals").select("*").in("project_id", projectIds).order("created_at", { ascending: false }),
      supabase.from("reports").select("*").in("project_id", projectIds).order("created_at", { ascending: false }),
    ]);

  const versions: DeliverableVersion[] = (versRes.data ?? []).map((v) => ({
    id: String(v.id),
    deliverableId: String(v.deliverable_id),
    projectId: String(v.project_id),
    workItemId: (v.work_item_id as string | null) ?? null,
    versionNumber: Number(v.version_number),
    fileUrl: (v.file_url as string | null) ?? null,
    externalUrl: (v.external_url as string | null) ?? null,
    notes: String(v.notes || ""),
    submittedBy: (v.submitted_by as string | null) ?? null,
    createdAt: String(v.created_at),
  }));

  const deliverables: Deliverable[] = (delivRes.data ?? []).map((d) => ({
    id: String(d.id),
    projectId: String(d.project_id),
    workItemId: (d.work_item_id as string | null) ?? null,
    departmentKey: (d.department_key as DepartmentKey | null) ?? null,
    title: String(d.title),
    description: String(d.description || ""),
    currentVersionId: (d.current_version_id as string | null) ?? null,
    status: d.status as Deliverable["status"],
    createdBy: (d.created_by as string | null) ?? null,
    createdAt: String(d.created_at),
    updatedAt: String(d.updated_at),
    versions: versions.filter((v) => v.deliverableId === d.id),
  }));

  const assets: AssetItem[] = (assetsRes.data ?? []).map((a) => {
    const rawUrl = (a.file_url as string | null) ?? null;
    const sp = (a.storage_path as string | null) ?? null;
    const resolvedUrl =
      sp && rawUrl && rawUrl.includes("/storage/v1/object/sign/")
        ? `/api/storage/file?bucket=project-assets&path=${encodeURIComponent(sp)}`
        : rawUrl;
    return {
      id: String(a.id),
      projectId: String(a.project_id),
      clientId: String(a.client_id),
      workItemId: (a.work_item_id as string | null) ?? null,
      departmentKey: (a.department_key as DepartmentKey | null) ?? null,
      title: String(a.title),
      category: a.category as AssetCategory,
      fileUrl: resolvedUrl,
      storagePath: sp,
      externalUrl: (a.external_url as string | null) ?? null,
      toolName: (a.tool_name as string | null) ?? null,
      mimeType: (a.mime_type as string | null) ?? null,
      fileSize: (a.file_size as number | null) ?? null,
      uploadedBy: (a.uploaded_by as string | null) ?? null,
      isClientVisible: Boolean(a.is_client_visible),
      createdAt: String(a.created_at),
    };
  });

  const prompts: PromptRecord[] = (promptsRes.data ?? []).map((p) => ({
      id: String(p.id),
      projectId: String(p.project_id),
      workItemId: (p.work_item_id as string | null) ?? null,
      departmentKey: (p.department_key as DepartmentKey | null) ?? null,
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
    }));

  const reviews: ReviewItem[] = (reviewsRes.data ?? []).map((r) => ({
    id: String(r.id),
    projectId: String(r.project_id),
    workItemId: (r.work_item_id as string | null) ?? null,
    deliverableId: (r.deliverable_id as string | null) ?? null,
    versionId: (r.version_id as string | null) ?? null,
    reviewerId: String(r.reviewer_id),
    reviewerRole:
      String(r.reviewer_role) === "sme" ? "art_director" : (r.reviewer_role as RoleKey),
    decision: r.decision as ReviewItem["decision"],
    feedback: String(r.feedback || ""),
    createdAt: String(r.created_at),
  }));

  const approvals: ApprovalRecord[] = (approvalsRes.data ?? []).map((a) => ({
    id: String(a.id),
    projectId: String(a.project_id),
    workItemId: (a.work_item_id as string | null) ?? null,
    deliverableId: (a.deliverable_id as string | null) ?? null,
    versionId: (a.version_id as string | null) ?? null,
    stage: a.stage as ApprovalRecord["stage"],
    actorId: String(a.actor_id ?? ""),
    decision: a.decision as ApprovalRecord["decision"],
    notes: String(a.notes || ""),
    createdAt: String(a.created_at),
  }));

  const reports: ReportItem[] = (reportsRes.data ?? []).map((r) => ({
      id: String(r.id),
      projectId: String(r.project_id),
      clientId: String(r.client_id),
      workItemId: (r.work_item_id as string | null) ?? null,
      departmentKey: (r.department_key as DepartmentKey | null) ?? null,
      title: String(r.title),
      platform: String(r.platform),
      metrics: (r.metrics as Record<string, string | number>) ?? {},
      reportUrl: (r.report_url as string | null) ?? null,
      summary: String(r.summary || ""),
      createdBy: (r.created_by as string | null) ?? null,
      isClientVisible: Boolean(r.is_client_visible),
      createdAt: String(r.created_at),
    }));

  return {
    clients: authorizedClients,
    campaigns: authorizedProjects,
    assets,
    prompts,
    deliverables,
    reviews,
    approvals,
    reports,
    profiles: snap.profiles,
  };
}

export async function supabaseComputeRecommendedTeamMembers(
  user: Profile,
  clientId: string,
  parentProjectId?: string | null
): Promise<RecommendedTeamMember[]> {
  const snap = await supabaseGetWorkspaceSnapshot(user);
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
      const priorOnClient = clientWork.filter(
        (w) => w.departmentKey === dk && w.ownerId === m.id
      );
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

      if (priorOnClient.length > 0) {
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
  }

  return recs.sort(
    (a, b) =>
      b.completedDeliverables - a.completedDeliverables ||
      b.priorClientCampaigns - a.priorClientCampaigns ||
      a.activeWipCount - b.activeWipCount
  );
}
