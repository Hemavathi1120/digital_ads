import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  AssetCategory,
  Client,
  ClientFileRef,
  ClientPublicationStatus,
  DepartmentKey,
  Profile,
  ProjectPriority,
  ProjectStatus,
  RepeatReusedContext,
  RoleKey,
  TaskStatus,
} from "@/types/domain";

async function notifyUsers(
  userIds: Array<string | null | undefined>,
  payload: {
    projectId?: string | null;
    workItemId?: string | null;
    title: string;
    message: string;
    type: "info" | "success" | "warning" | "approval" | "revision";
    link?: string | null;
  }
) {
  const unique = Array.from(new Set(userIds.filter((x): x is string => Boolean(x))));
  if (unique.length === 0) return;
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) return;
  await supabase.from("notifications").insert(
    unique.map((uid) => ({
      user_id: uid,
      project_id: payload.projectId ?? null,
      work_item_id: payload.workItemId ?? null,
      title: payload.title,
      message: payload.message,
      type: payload.type,
      link: payload.link ?? null,
    }))
  );
}

async function notifyRoleUsers(
  roles: RoleKey[],
  payload: {
    projectId?: string | null;
    workItemId?: string | null;
    title: string;
    message: string;
    type: "info" | "success" | "warning" | "approval" | "revision";
    link?: string | null;
  },
  excludeUserId?: string
) {
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) return;
  const queryRoles: string[] = roles.includes("art_director")
    ? Array.from(new Set([...roles, "sme"]))
    : roles;
  const { data } = await supabase
    .from("profiles")
    .select("id")
    .in("role_key", queryRoles)
    .eq("is_approved", true)
    .eq("is_active", true);
  const ids = (data ?? [])
    .map((r) => String(r.id))
    .filter((id) => id !== excludeUserId);
  await notifyUsers(ids, payload);
}

async function logSupabaseActivity(
  actor: Profile,
  action: string,
  details: string,
  projectId: string | null,
  clientId: string | null,
  workItemId: string | null = null,
  departmentKey: DepartmentKey | null = null
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return;
  await supabase.from("activity_logs").insert({
    project_id: projectId,
    client_id: clientId,
    work_item_id: workItemId,
    department_key: departmentKey,
    actor_id: actor.id,
    actor_name: actor.fullName,
    action,
    details,
  });
  if (projectId) {
    await supabase
      .from("projects")
      .update({ last_activity_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", projectId);
  }
}

async function recalculateSupabaseProjectRollup(projectId: string) {
  const admin = createSupabaseAdminClient();
  const supabase = admin ?? (await createSupabaseServerClient());
  if (!supabase) return;
  const { data: items } = await supabase
    .from("work_items")
    .select("status, progress, is_published")
    .eq("project_id", projectId)
    .eq("is_published", true);
  if (!items || items.length === 0) return;

  const avgProgress = Math.round(
    items.reduce((s, x) => s + Number(x.progress ?? 0), 0) / items.length
  );
  const statuses = items.map((x) => String(x.status));
  let nextStatus: ProjectStatus = "available";
  let finalProgress = avgProgress;

  if (statuses.every((s) => s === "completed" || s === "client_approved")) {
    nextStatus = "completed";
    finalProgress = 100;
  } else if (statuses.some((s) => s === "sent_to_client")) {
    nextStatus = "sent_to_client";
  } else if (statuses.every((s) => s === "internally_approved" || s === "completed" || s === "client_approved")) {
    nextStatus = "internally_approved";
  } else if (statuses.some((s) => s === "revision_required")) {
    nextStatus = "revision_required";
  } else if (statuses.some((s) => s === "art_director_review" || s === "submitted")) {
    nextStatus = "art_director_review";
  } else if (statuses.some((s) => s === "in_progress")) {
    nextStatus = "in_progress";
  } else if (statuses.some((s) => s === "claimed")) {
    nextStatus = "claimed";
  }

  await supabase
    .from("projects")
    .update({ status: nextStatus, progress: finalProgress, updated_at: new Date().toISOString() })
    .eq("id", projectId);
}

export async function sbSmeTransferClientOwnership(
  actor: Profile,
  clientId: string,
  newArtDirectorId: string | null
) {
  if (actor.roleKey !== "art_director") {
    throw new Error("Only Art Directors can transfer ownership");
  }
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const ts = new Date().toISOString();
  const { data: client, error } = await supabase
    .from("clients")
    .update({
      responsible_art_director_id: newArtDirectorId,
      art_director_claimed_at: newArtDirectorId ? ts : null,
      updated_at: ts,
    })
    .eq("id", clientId)
    .select("*")
    .single();
  if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }

  await supabase
    .from("projects")
    .update({
      responsible_art_director_id: newArtDirectorId,
      art_director_claimed_at: newArtDirectorId ? ts : null,
      updated_at: ts,
    })
    .eq("client_id", clientId);

  await logSupabaseActivity(
    actor,
    newArtDirectorId ? "transferred_art_director" : "released_art_director",
    newArtDirectorId
      ? `Transferred Art Director responsibility on "${client.business_name}"`
      : `Released Art Director responsibility on "${client.business_name}"`,
    null,
    clientId
  );
  return client;
}

function throwIfSchemaOrError(error: { code?: string; message: string } | null) {
  if (!error) return;
  if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
    throw new Error(
      `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
    );
  }
  throw new Error(error.message);
}

export async function sbConfigureProjectDepartments(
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
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const { data: project, error: projErr } = await supabase
    .from("projects")
    .select("*")
    .eq("id", projectId)
    .single();
  if (projErr) throwIfSchemaOrError(projErr);
  if (!project) throw new Error("Project not found");

  if (user.roleKey !== "art_director" && project.responsible_art_director_id !== user.id) {
    throw new Error("Only an Art Director can configure project departments");
  }

  const ts = new Date().toISOString();
  const selectedKeys = input.departments.map((d) => d.departmentKey);

  // Remove unselected departments
  const { data: existingDepts, error: listDeptErr } = await supabase
    .from("project_departments")
    .select("department_key")
    .eq("project_id", projectId);
  throwIfSchemaOrError(listDeptErr);

  for (const row of existingDepts ?? []) {
    const dk = row.department_key as DepartmentKey;
    if (!selectedKeys.includes(dk)) {
      const { error: delDeptErr } = await supabase
        .from("project_departments")
        .delete()
        .eq("project_id", projectId)
        .eq("department_key", dk);
      throwIfSchemaOrError(delDeptErr);

      const { error: delWiErr } = await supabase
        .from("work_items")
        .delete()
        .eq("project_id", projectId)
        .eq("department_key", dk)
        .is("owner_id", null);
      throwIfSchemaOrError(delWiErr);
    }
  }

  for (const cfg of input.departments) {
    const { error: upsertDeptErr } = await supabase.from("project_departments").upsert(
      {
        project_id: projectId,
        client_id: project.client_id,
        department_key: cfg.departmentKey,
        instructions: cfg.instructions,
        expected_deliverables: cfg.expectedDeliverables,
        deadline: cfg.deadline,
        service_ids: cfg.serviceIds,
        is_published: input.publishWork,
        published_at: input.publishWork ? ts : null,
        updated_at: ts,
      },
      { onConflict: "project_id,department_key" }
    );
    throwIfSchemaOrError(upsertDeptErr);

    const { data: existingWi, error: findWiErr } = await supabase
      .from("work_items")
      .select("id")
      .eq("project_id", projectId)
      .eq("department_key", cfg.departmentKey)
      .maybeSingle();
    throwIfSchemaOrError(findWiErr);

    const defaultTitle =
      cfg.workTitle?.trim() ||
      `${String(project.title).split("—")[0].trim()} — ${cfg.departmentKey.replace("_", " ")} Deliverables`;

    if (existingWi) {
      const { error: updWiErr } = await supabase
        .from("work_items")
        .update({
          title: cfg.workTitle?.trim() || undefined,
          instructions: cfg.instructions,
          expected_deliverables: cfg.expectedDeliverables,
          service_ids: cfg.serviceIds,
          deadline: cfg.deadline || project.deadline,
          is_published: input.publishWork ? true : undefined,
          published_at: input.publishWork ? ts : undefined,
          updated_at: ts,
        })
        .eq("id", existingWi.id);
      throwIfSchemaOrError(updWiErr);
    } else {
      const { error: insWiErr } = await supabase.from("work_items").insert({
        project_id: projectId,
        client_id: project.client_id,
        department_key: cfg.departmentKey,
        title: defaultTitle,
        instructions: cfg.instructions,
        expected_deliverables: cfg.expectedDeliverables,
        service_ids: cfg.serviceIds,
        priority: project.priority,
        deadline: cfg.deadline || project.deadline,
        status: "available",
        progress: 10,
        is_published: input.publishWork,
        published_at: input.publishWork ? ts : null,
      });
      throwIfSchemaOrError(insWiErr);
    }
  }

  if (input.publishWork && !project.work_published_at) {
    const { error: updProjErr } = await supabase
      .from("projects")
      .update({ work_published_at: ts, updated_at: ts })
      .eq("id", projectId);
    throwIfSchemaOrError(updProjErr);
  }

  await recalculateSupabaseProjectRollup(projectId);
  if (input.publishWork && selectedKeys.length > 0) {
    const [{ data: udRows }, { data: profRows }] = await Promise.all([
      supabase
        .from("user_departments")
        .select("user_id, department_key")
        .in("department_key", selectedKeys),
      supabase
        .from("profiles")
        .select("id, department_key")
        .eq("role_key", "team_member")
        .eq("is_approved", true)
        .eq("is_active", true),
    ]);
    const deptSet = new Set(selectedKeys);
    const eligibleIds = new Set<string>();
    for (const r of udRows ?? []) {
      if (deptSet.has(r.department_key as DepartmentKey)) eligibleIds.add(String(r.user_id));
    }
    for (const p of profRows ?? []) {
      if (p.department_key && deptSet.has(p.department_key as DepartmentKey)) {
        eligibleIds.add(String(p.id));
      }
    }
    await notifyUsers(Array.from(eligibleIds), {
      projectId,
      title: "New Departmental Work Available",
      message: `${user.fullName} published work on "${project.title}" for your department.`,
      type: "info",
      link: `/projects/${projectId}`,
    });
  }
  await logSupabaseActivity(
    user,
    input.publishWork ? "published_departmental_work" : "configured_departments",
    `${input.publishWork ? "Published work" : "Configured departments"} (${selectedKeys.join(", ")})`,
    projectId,
    project.client_id
  );
  return { ok: true };
}

export async function sbUpdateWorkItem(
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
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const { data: wi } = await supabase
    .from("work_items")
    .select("*")
    .eq("id", workItemId)
    .single();
  if (!wi) throw new Error("Work item not found");

  const ts = new Date().toISOString();
  const updateFields: Record<string, unknown> = { updated_at: ts, last_activity_at: ts };
  if (patch.status !== undefined) updateFields.status = patch.status;
  if (patch.progress !== undefined) updateFields.progress = patch.progress;
  if (patch.blockingReason !== undefined) updateFields.blocking_reason = patch.blockingReason;
  if (patch.ownerId !== undefined) {
    updateFields.owner_id = patch.ownerId;
    if (!patch.ownerId) {
      updateFields.status = "available";
      updateFields.claimed_at = null;
    }
  }

  const { data: updated, error } = await supabase
    .from("work_items")
    .update(updateFields)
    .eq("id", workItemId)
    .select("*")
    .single();
  if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }

  if (patch.collaboratorIds !== undefined) {
    await supabase.from("work_collaborators").delete().eq("work_item_id", workItemId);
    if (patch.collaboratorIds.length > 0) {
      await supabase.from("work_collaborators").insert(
        patch.collaboratorIds.map((uid) => ({
          work_item_id: workItemId,
          project_id: wi.project_id,
          user_id: uid,
          added_by: user.id,
        }))
      );
    }
  }

  await recalculateSupabaseProjectRollup(wi.project_id);
  await logSupabaseActivity(
    user,
    "work_status_changed",
    `Updated "${wi.title}"`,
    wi.project_id,
    wi.client_id,
    workItemId,
    wi.department_key as DepartmentKey
  );
  return updated;
}

export async function sbUpdateProject(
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
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");
  await assertCanEditProject(supabase, projectId, user);

  const { data: existingProj } = await supabase
    .from("projects")
    .select("id, client_id, publication_status, progress")
    .eq("id", projectId)
    .single();

  const ts = new Date().toISOString();
  const updateFields: Record<string, unknown> = {
    updated_at: ts,
    last_activity_at: ts,
  };
  if (patch.title !== undefined && user.roleKey === "art_director") {
    updateFields.title = patch.title.trim();
  }
  if (patch.requirements !== undefined && user.roleKey === "art_director") {
    updateFields.requirements = patch.requirements;
    updateFields.description = patch.requirements.slice(0, 140);
  }
  if (patch.additionalInstructions !== undefined && user.roleKey === "art_director") {
    updateFields.additional_instructions = patch.additionalInstructions;
  }
  if (patch.publicationStatus !== undefined && user.roleKey === "art_director") {
    updateFields.publication_status = patch.publicationStatus;
    if (existingProj?.publication_status === "draft" && patch.publicationStatus === "published") {
      updateFields.published_at = ts;
      updateFields.progress = Math.max(Number(existingProj.progress ?? 0), 10);
    }
  }
  if (patch.ownerId !== undefined) {
    if (user.roleKey !== "art_director") {
      throw new Error("Only an Art Director can reassign or release project ownership");
    }
    updateFields.owner_id = patch.ownerId || null;
    updateFields.claimed_at = patch.ownerId ? ts : null;
    if (patch.ownerId) {
      updateFields.status = patch.status ?? "claimed";
      updateFields.progress = patch.progress ?? 25;
    } else {
      updateFields.status = "available";
      updateFields.progress = 15;
    }
  }
  if (patch.status !== undefined) updateFields.status = patch.status;
  if (patch.progress !== undefined) updateFields.progress = patch.progress;
  if (patch.blockingReason !== undefined) updateFields.blocking_reason = patch.blockingReason;
  if (patch.priority !== undefined) updateFields.priority = patch.priority;
  if (patch.deadline !== undefined) updateFields.deadline = patch.deadline;

  if (patch.status === "completed") {
    updateFields.progress = 100;
    updateFields.blocking_reason = null;
  }

  const { data, error } = await supabase
    .from("projects")
    .update(updateFields)
    .eq("id", projectId)
    .select("*")
    .single();
  throwIfSchemaOrError(error);

  if (patch.preferredDepartments !== undefined && user.roleKey === "art_director") {
    await syncPreferredDepartments(
      supabase,
      projectId,
      data.client_id,
      patch.preferredDepartments,
      String(data.publication_status || "published") === "published",
      ts
    );
  }

  if (
    existingProj?.publication_status === "draft" &&
    data.publication_status === "published"
  ) {
    await supabase
      .from("clients")
      .update({ publication_status: "published", published_at: ts, updated_at: ts })
      .eq("id", data.client_id)
      .eq("publication_status", "draft");
    await supabase
      .from("project_departments")
      .update({ is_published: true, published_at: ts, updated_at: ts })
      .eq("project_id", projectId);
    await notifyRoleUsers(
      ["team_member"],
      {
        projectId,
        title: "New Published Project",
        message: `${user.fullName} published "${data.title}". Open Projects to take responsibility.`,
        type: "info",
        link: `/projects/${projectId}`,
      },
      user.id
    );
  }

  if (patch.clientFeedback?.trim()) {
    await supabase.from("comments").insert({
      project_id: projectId,
      author_id: user.id,
      body: `[Client Feedback] ${patch.clientFeedback.trim()}`,
      is_internal: true,
    });
  }

  if (patch.ownerId !== undefined) {
    if (patch.ownerId) {
      await supabase.from("project_members").upsert({
        project_id: projectId,
        user_id: patch.ownerId,
        member_role: "owner",
        added_by: user.id,
      });
      await notifyUsers([patch.ownerId], {
        projectId,
        title: "Project Assigned to You",
        message: `${user.fullName} assigned you as owner of "${data.title}".`,
        type: "info",
        link: `/projects/${projectId}`,
      });
    }
    await logSupabaseActivity(
      user,
      patch.ownerId ? "reassigned_project" : "released_project",
      patch.ownerId
        ? `Assigned ownership of "${data.title}"`
        : `Released ownership of "${data.title}" back to Available`,
      projectId,
      data.client_id
    );
  } else {
    await logSupabaseActivity(user, "project_updated", `Updated project "${data.title}"`, projectId, data.client_id);
  }
  return data;
}

export async function sbDeleteProject(projectId: string, user: Profile) {
  if (user.roleKey !== "art_director") {
    throw new Error("Only an Art Director can delete projects");
  }
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const { data: project, error: fetchErr } = await supabase
    .from("projects")
    .select("id, client_id, title")
    .eq("id", projectId)
    .maybeSingle();
  throwIfSchemaOrError(fetchErr);
  if (!project) throw new Error("Project not found");

  const { data: assets } = await supabase
    .from("assets")
    .select("storage_path")
    .eq("project_id", projectId);
  const paths = (assets ?? [])
    .map((a) => a.storage_path as string | null)
    .filter((p): p is string => Boolean(p));

  const { error: delErr } = await supabase.from("projects").delete().eq("id", projectId);
  throwIfSchemaOrError(delErr);

  if (paths.length > 0) {
    await supabase.storage.from("project-assets").remove(paths).catch(() => {});
  }

  await logSupabaseActivity(
    user,
    "deleted_project",
    `Deleted project "${project.title}"`,
    null,
    project.client_id
  );
  return { deletedId: project.id, clientId: project.client_id };
}

async function syncPreferredDepartments(
  supabase: NonNullable<ReturnType<typeof createSupabaseAdminClient>>,
  projectId: string,
  clientId: string,
  preferredDepartments: DepartmentKey[],
  isPublished: boolean,
  ts: string
) {
  const uniqueDepts = Array.from(new Set(preferredDepartments));
  await supabase.from("project_departments").delete().eq("project_id", projectId);
  if (uniqueDepts.length === 0) return;

  await supabase.from("project_departments").insert(
    uniqueDepts.map((departmentKey) => ({
      project_id: projectId,
      client_id: clientId,
      department_key: departmentKey,
      instructions: "",
      expected_deliverables: "",
      service_ids: [],
      is_published: isPublished,
      published_at: isPublished ? ts : null,
      updated_at: ts,
    }))
  );
}

export async function sbCreateClient(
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
  if (user.roleKey !== "art_director") {
    throw new Error("Only Art Directors can create client projects");
  }
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const pubStatus = input.publicationStatus ?? "draft";
  const ts = new Date().toISOString();

  const { data, error } = await supabase
    .from("clients")
    .insert({
      business_name: input.businessName,
      contact_person: input.contactPerson,
      email: input.email.toLowerCase(),
      phone: input.phone,
      address: input.address,
      website: input.website || null,
      logo_url: input.logoUrl || null,
      brand_assets: input.brandAssets ?? [],
      reference_files: input.referenceFiles ?? [],
      requirements: input.requirements,
      additional_instructions: input.additionalInstructions ?? "",
      deadline: input.deadline ?? null,
      priority: input.priority ?? "medium",
      publication_status: pubStatus,
      published_at: pubStatus === "published" ? ts : null,
      created_by: user.id,
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }

  // Create linked project brief
  const { data: proj } = await supabase
    .from("projects")
    .insert({
      client_id: data.id,
      title: `${data.business_name} — Agency Engagement`,
      description: input.requirements.slice(0, 140),
      requirements: input.requirements,
      additional_instructions: input.additionalInstructions ?? "",
      priority: input.priority ?? "medium",
      deadline: input.deadline ?? null,
      status: "available",
      publication_status: pubStatus,
      published_at: pubStatus === "published" ? ts : null,
      progress: pubStatus === "published" ? 10 : 0,
      created_by: user.id,
    })
    .select("*")
    .single();

  if (proj && input.preferredDepartments && input.preferredDepartments.length > 0) {
    await syncPreferredDepartments(
      supabase,
      proj.id,
      data.id,
      input.preferredDepartments,
      pubStatus === "published",
      ts
    );
  }

  if (input.assignedMemberIds.length > 0) {
    await supabase.from("client_members").insert(
      input.assignedMemberIds.map((uid) => ({
        client_id: data.id,
        user_id: uid,
        access_role: "member",
      }))
    );
  }
  if (pubStatus === "published") {
    await notifyRoleUsers(
      ["team_member"],
      {
        projectId: proj?.id ?? null,
        title: "New Published Project",
        message: `${user.fullName} published "${data.business_name}". Open Projects to take responsibility.`,
        type: "info",
        link: proj?.id ? `/projects/${proj.id}` : "/team",
      },
      user.id
    );
  }
  await logSupabaseActivity(
    user,
    pubStatus === "published" ? "published_client" : "saved_client_draft",
    `${pubStatus === "published" ? "Published" : "Saved draft"} client "${data.business_name}"`,
    proj?.id ?? null,
    data.id
  );
  return data;
}

export async function sbUpdateClient(
  user: Profile,
  clientId: string,
  input: Partial<Omit<Client, "id" | "createdAt">> & { preferredDepartments?: DepartmentKey[] }
) {
  if (user.roleKey !== "art_director") {
    throw new Error("Only Art Directors can edit or publish clients");
  }
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const { data: existing } = await supabase.from("clients").select("*").eq("id", clientId).single();
  const ts = new Date().toISOString();
  const updateFields: Record<string, unknown> = { updated_at: ts };
  if (input.businessName !== undefined) updateFields.business_name = input.businessName;
  if (input.contactPerson !== undefined) updateFields.contact_person = input.contactPerson;
  if (input.email !== undefined) updateFields.email = input.email;
  if (input.phone !== undefined) updateFields.phone = input.phone;
  if (input.address !== undefined) updateFields.address = input.address;
  if (input.website !== undefined) updateFields.website = input.website;
  if (input.logoUrl !== undefined) updateFields.logo_url = input.logoUrl;
  if (input.brandAssets !== undefined) updateFields.brand_assets = input.brandAssets;
  if (input.referenceFiles !== undefined) updateFields.reference_files = input.referenceFiles;
  if (input.requirements !== undefined) updateFields.requirements = input.requirements;
  if (input.additionalInstructions !== undefined) updateFields.additional_instructions = input.additionalInstructions;
  if (input.deadline !== undefined) updateFields.deadline = input.deadline;
  if (input.priority !== undefined) updateFields.priority = input.priority;
  if (input.publicationStatus !== undefined) {
    updateFields.publication_status = input.publicationStatus;
    if (existing?.publication_status === "draft" && input.publicationStatus === "published") {
      updateFields.published_at = ts;
    }
  }
  if (input.isActive !== undefined) updateFields.is_active = input.isActive;

  const { data, error } = await supabase
    .from("clients")
    .update(updateFields)
    .eq("id", clientId)
    .select("*")
    .single();
  if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }

  if (existing?.publication_status === "draft" && data.publication_status === "published") {
    await supabase
      .from("projects")
      .update({
        publication_status: "published",
        published_at: data.published_at ?? ts,
        updated_at: ts,
      })
      .eq("client_id", clientId)
      .eq("publication_status", "draft");
    await supabase
      .from("project_departments")
      .update({ is_published: true, published_at: ts, updated_at: ts })
      .eq("client_id", clientId);
  }

  if (input.preferredDepartments !== undefined) {
    const { data: clientProjects } = await supabase
      .from("projects")
      .select("id, publication_status")
      .eq("client_id", clientId);
    for (const lp of clientProjects ?? []) {
      await syncPreferredDepartments(
        supabase,
        String(lp.id),
        clientId,
        input.preferredDepartments,
        String(lp.publication_status || data.publication_status) === "published",
        ts
      );
    }
  }

  if (existing?.publication_status === "draft" && data.publication_status === "published") {
    await notifyRoleUsers(
      ["team_member"],
      {
        title: "Project Published",
        message: `${user.fullName} published "${data.business_name}" to all team members.`,
        type: "info",
        link: "/team",
      },
      user.id
    );
  }
  await logSupabaseActivity(
    user,
    existing?.publication_status === "draft" && data.publication_status === "published"
      ? "published_client"
      : "updated_client",
    `Updated client "${data.business_name}"`,
    null,
    clientId
  );
  return data;
}

export async function sbDeleteClient(clientId: string, user: Profile) {
  if (user.roleKey !== "art_director") {
    throw new Error("Only an Art Director can delete clients");
  }
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const { data: client, error: fetchErr } = await supabase
    .from("clients")
    .select("id, business_name")
    .eq("id", clientId)
    .maybeSingle();
  throwIfSchemaOrError(fetchErr);
  if (!client) throw new Error("Client not found");

  const { data: assets } = await supabase
    .from("assets")
    .select("storage_path")
    .eq("client_id", clientId);
  const paths = (assets ?? [])
    .map((a) => a.storage_path as string | null)
    .filter((p): p is string => Boolean(p));

  const { error: delErr } = await supabase.from("clients").delete().eq("id", clientId);
  throwIfSchemaOrError(delErr);

  if (paths.length > 0) {
    await supabase.storage.from("project-assets").remove(paths).catch(() => {});
  }

  await logSupabaseActivity(
    user,
    "deleted_client",
    `Deleted client "${client.business_name}" and all linked campaigns`,
    null,
    null
  );
  return { deletedId: client.id, businessName: client.business_name };
}

export async function sbCreateProject(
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
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");
  const ts = new Date().toISOString();
  const { data, error } = await supabase
    .from("projects")
    .insert({
      client_id: input.clientId,
      title: input.title,
      description: input.description,
      requirements: input.requirements,
      priority: input.priority,
      status: "available",
      progress: 10,
      deadline: input.deadline,
      created_by: user.id,
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }
  if (input.preferredDepartments && input.preferredDepartments.length > 0) {
    await syncPreferredDepartments(supabase, data.id, data.client_id, input.preferredDepartments, true, ts);
  }
  await logSupabaseActivity(user, "created_project", `Created project "${data.title}"`, data.id, data.client_id);
  return data;
}

async function assertCanEditProject(
  supabase: NonNullable<ReturnType<typeof createSupabaseAdminClient>>,
  projectId: string,
  user: Profile,
  workItemId?: string | null
) {
  if (user.roleKey === "art_director") return;
  const { data: proj } = await supabase
    .from("projects")
    .select("id, owner_id, publication_status")
    .eq("id", projectId)
    .single();
  if (!proj) throw new Error("Project not found");

  if (user.roleKey === "team_member") {
    if (proj.publication_status !== "published") {
      throw new Error("Draft projects are restricted to Art Directors");
    }
    if (proj.owner_id === user.id) return;
    const { data: pm } = await supabase
      .from("project_members")
      .select("user_id")
      .eq("project_id", projectId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (pm) return;
  }

  throw new Error(
    workItemId
      ? "Only the responsible project owner can modify production content"
      : "Take responsibility for this project before uploading or modifying production content"
  );
}

export async function sbCreateTask(
  projectId: string,
  user: Profile,
  input: { title: string; description: string; workItemId?: string | null; assignedTo?: string | null; dueDate?: string | null }
) {
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");
  await assertCanEditProject(supabase, projectId, user, input.workItemId);
  const { data, error } = await supabase
    .from("tasks")
    .insert({
      project_id: projectId,
      work_item_id: input.workItemId ?? null,
      title: input.title,
      description: input.description,
      status: "todo",
      assigned_to: input.assignedTo ?? user.id,
      due_date: input.dueDate ?? null,
      created_by: user.id,
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }
  await logSupabaseActivity(user, "created_task", `Added task "${data.title}"`, projectId, null, input.workItemId ?? null);
  return data;
}

export async function sbUpdateTask(taskId: string, user: Profile, status: TaskStatus) {
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");
  const { data: existingTask } = await supabase
    .from("tasks")
    .select("project_id, work_item_id")
    .eq("id", taskId)
    .single();
  if (!existingTask) throw new Error("Task not found");
  await assertCanEditProject(supabase, existingTask.project_id, user, existingTask.work_item_id);
  const { data, error } = await supabase
    .from("tasks")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", taskId)
    .select("*")
    .single();
  if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }
  await logSupabaseActivity(user, "updated_task", `Marked task "${data.title}" as ${status}`, data.project_id, null, data.work_item_id ?? null);
  return data;
}

export async function sbCreateAsset(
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
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");
  await assertCanEditProject(supabase, projectId, user, input.workItemId);
  const { data: proj } = await supabase.from("projects").select("client_id").eq("id", projectId).single();
  if (!proj) throw new Error("Project not found");

  const { data, error } = await supabase
    .from("assets")
    .insert({
      project_id: projectId,
      client_id: proj.client_id,
      work_item_id: input.workItemId ?? null,
      department_key: input.departmentKey ?? null,
      title: input.title,
      category: input.category,
      file_url: input.fileUrl ?? null,
      storage_path: input.storagePath ?? null,
      external_url: input.externalUrl ?? null,
      tool_name: input.toolName ?? null,
      mime_type: input.mimeType ?? null,
      file_size: input.fileSize ?? null,
      uploaded_by: user.id,
      is_client_visible: Boolean(input.isClientVisible),
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }
  await logSupabaseActivity(user, "uploaded_asset", `Added asset "${data.title}"`, projectId, proj.client_id, input.workItemId ?? null, input.departmentKey ?? null);
  return data;
}

export async function sbCreatePrompt(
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
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");
  await assertCanEditProject(supabase, projectId, user, input.workItemId);

  let resolvedDeptKey = input.departmentKey ?? null;
  if (!resolvedDeptKey && input.workItemId) {
    const { data: wi } = await supabase
      .from("work_items")
      .select("department_key")
      .eq("id", input.workItemId)
      .maybeSingle();
    resolvedDeptKey = (wi?.department_key as DepartmentKey) ?? null;
  }

  const normalizedTitle = input.title.trim().toLowerCase();
  const { data: existingPrompts } = await supabase
    .from("prompts")
    .select("title, version")
    .eq("project_id", projectId);

  const maxVersion = (existingPrompts ?? []).reduce((max, row) => {
    const rowTitle = String(row.title ?? "").trim().toLowerCase();
    if (rowTitle !== normalizedTitle) return max;
    return Math.max(max, Number(row.version ?? 1));
  }, 0);

  const { data, error } = await supabase
    .from("prompts")
    .insert({
      project_id: projectId,
      work_item_id: input.workItemId ?? null,
      department_key: resolvedDeptKey,
      title: input.title.trim(),
      prompt_text: input.promptText,
      ai_tool: input.aiTool,
      model: input.model,
      settings: input.settings,
      output_summary: input.outputSummary,
      output_url: input.outputUrl || null,
      version: maxVersion + 1,
      created_by: user.id,
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }
  await logSupabaseActivity(user, "logged_prompt", `Logged ${input.aiTool} prompt "${input.title}"`, projectId, null, input.workItemId ?? null, input.departmentKey ?? null);
  return data;
}

export async function sbSubmitDeliverable(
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
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");
  await assertCanEditProject(supabase, projectId, user, input.workItemId);

  let deliverableId = input.deliverableId;
  const workItemId = input.workItemId ?? null;
  const targetStatus = input.isDraft ? "draft" : "submitted";

  if (!deliverableId) {
    const { data: deliv, error: delivErr } = await supabase
      .from("deliverables")
      .insert({
        project_id: projectId,
        work_item_id: workItemId,
        title: input.title,
        description: input.description,
        status: targetStatus,
        created_by: user.id,
      })
      .select("*")
      .single();
    if (delivErr) throw new Error(delivErr.message);
    deliverableId = deliv.id;
  }

  const { count } = await supabase
    .from("deliverable_versions")
    .select("*", { count: "exact", head: true })
    .eq("deliverable_id", deliverableId);

  const nextVer = (count ?? 0) + 1;
  const { data: ver, error: verErr } = await supabase
    .from("deliverable_versions")
    .insert({
      deliverable_id: deliverableId,
      project_id: projectId,
      work_item_id: workItemId,
      version_number: nextVer,
      file_url: input.fileUrl || null,
      external_url: input.externalUrl || null,
      notes: input.notes,
      submitted_by: user.id,
    })
    .select("*")
    .single();
  if (verErr) throw new Error(verErr.message);

  const ts = new Date().toISOString();
  await supabase
    .from("deliverables")
    .update({ current_version_id: ver.id, status: targetStatus, updated_at: ts })
    .eq("id", deliverableId);

  const { data: projMeta } = await supabase
    .from("projects")
    .select("title, progress")
    .eq("id", projectId)
    .single();

  await supabase
    .from("projects")
    .update({
      status: input.isDraft ? "in_progress" : "submitted",
      progress: input.isDraft ? Math.max(Number(projMeta?.progress ?? 40), 50) : 80,
      blocking_reason: null,
      last_activity_at: ts,
      updated_at: ts,
    })
    .eq("id", projectId);

  if (!input.isDraft) {
    await notifyRoleUsers(
      ["art_director"],
      {
        projectId,
        workItemId,
        title: "Deliverable Submitted for Review",
        message: `${user.fullName} submitted v${nextVer} of "${input.title}" on "${projMeta?.title ?? "project"}".`,
        type: "approval",
        link: `/projects/${projectId}`,
      },
      user.id
    );
  }
  await logSupabaseActivity(
    user,
    input.isDraft ? "saved_deliverable_draft" : "submitted_deliverable",
    `${input.isDraft ? "Saved draft" : "Submitted"} v${nextVer} of "${input.title}"`,
    projectId,
    null,
    workItemId
  );
  return ver;
}

export async function sbDeleteDeliverable(
  projectId: string,
  deliverableId: string,
  user: Profile
) {
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const { data: deliv, error: fetchErr } = await supabase
    .from("deliverables")
    .select("id, project_id, work_item_id, title, created_by")
    .eq("id", deliverableId)
    .eq("project_id", projectId)
    .maybeSingle();

  if (fetchErr || !deliv) throw new Error("Submission not found");

  if (deliv.created_by !== user.id) {
    await assertCanEditProject(supabase, projectId, user, deliv.work_item_id);
  }

  // Detach current_version_id before removing versions & parent deliverable cleanly
  await supabase
    .from("deliverables")
    .update({ current_version_id: null })
    .eq("id", deliverableId);

  await supabase.from("approvals").delete().eq("deliverable_id", deliverableId);
  await supabase.from("reviews").delete().eq("deliverable_id", deliverableId);
  await supabase.from("deliverable_versions").delete().eq("deliverable_id", deliverableId);

  const { error: deleteErr } = await supabase
    .from("deliverables")
    .delete()
    .eq("id", deliverableId)
    .eq("project_id", projectId);

  if (deleteErr) throw new Error(deleteErr.message);

  const { data: proj } = await supabase
    .from("projects")
    .select("status, owner_id")
    .eq("id", projectId)
    .maybeSingle();

  const { data: remaining } = await supabase
    .from("deliverables")
    .select("status")
    .eq("project_id", projectId);

  const ts = new Date().toISOString();
  if (proj && proj.status !== "completed") {
    const remList = remaining ?? [];
    let nextStatus = proj.owner_id ? "in_progress" : "available";
    let nextProgress = proj.owner_id ? 40 : 15;
    if (remList.some((d) => d.status === "client_approved")) {
      nextStatus = "client_approved";
      nextProgress = 95;
    } else if (remList.some((d) => d.status === "internally_approved")) {
      nextStatus = "internally_approved";
      nextProgress = 90;
    } else if (remList.some((d) => d.status === "revision_required")) {
      nextStatus = "revision_required";
      nextProgress = 60;
    } else if (remList.some((d) => d.status === "submitted")) {
      nextStatus = "submitted";
      nextProgress = 80;
    }

    await supabase
      .from("projects")
      .update({
        status: nextStatus,
        progress: nextProgress,
        blocking_reason: nextStatus === "revision_required" ? undefined : null,
        last_activity_at: ts,
        updated_at: ts,
      })
      .eq("id", projectId);
  }

  await logSupabaseActivity(
    user,
    "deleted_deliverable",
    `Deleted submission "${deliv.title}"`,
    projectId,
    null,
    deliv.work_item_id ?? null
  );

  return { ok: true };
}

export async function sbReviewDeliverable(
  projectId: string,
  user: Profile,
  input: { deliverableId: string; decision: "approved" | "revision_required"; feedback: string }
) {
  if (user.roleKey !== "art_director") {
    throw new Error("Only Art Directors can review and approve deliverables");
  }
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const { data: project } = await supabase
    .from("projects")
    .select("owner_id, title")
    .eq("id", projectId)
    .single();

  const { data: deliv } = await supabase
    .from("deliverables")
    .select("current_version_id, title, work_item_id, created_by")
    .eq("id", input.deliverableId)
    .single();

  await supabase.from("reviews").insert({
    project_id: projectId,
    work_item_id: deliv?.work_item_id ?? null,
    deliverable_id: input.deliverableId,
    version_id: deliv?.current_version_id ?? null,
    reviewer_id: user.id,
    reviewer_role: user.roleKey,
    decision: input.decision,
    feedback: input.feedback,
  });

  const ts = new Date().toISOString();
  const nextDelivStatus = input.decision === "approved" ? "internally_approved" : "revision_required";
  await supabase
    .from("deliverables")
    .update({ status: nextDelivStatus, updated_at: ts })
    .eq("id", input.deliverableId);

  await supabase
    .from("projects")
    .update({
      status: nextDelivStatus,
      progress: input.decision === "approved" ? 90 : 60,
      blocking_reason: input.decision === "revision_required" ? input.feedback : null,
      last_activity_at: ts,
      updated_at: ts,
    })
    .eq("id", projectId);

  if (input.decision === "approved") {
    await supabase.from("approvals").insert({
      project_id: projectId,
      work_item_id: deliv?.work_item_id ?? null,
      deliverable_id: input.deliverableId,
      version_id: deliv?.current_version_id ?? null,
      stage: "art_director",
      actor_id: user.id,
      decision: "approved",
      notes: input.feedback,
    });
  }

  const ownerTarget = (project?.owner_id as string | null) ?? deliv?.created_by ?? null;
  await notifyUsers([ownerTarget], {
    projectId,
    title:
      input.decision === "approved"
        ? "Deliverable Approved by Art Director"
        : "Changes Requested by Art Director",
    message:
      input.decision === "approved"
        ? `${user.fullName} approved "${deliv?.title ?? project?.title}".`
        : `Revision requested on "${deliv?.title ?? project?.title}": ${input.feedback}`,
    type: input.decision === "approved" ? "approval" : "revision",
    link: `/projects/${projectId}`,
  });

  await logSupabaseActivity(
    user,
    input.decision === "approved" ? "approved_work" : "requested_revision",
    `${input.decision === "approved" ? "Approved" : "Requested changes on"} "${deliv?.title ?? "deliverable"}"`,
    projectId,
    null
  );
  return { ok: true };
}

export async function sbSmeForwardToClient(
  projectId: string,
  user: Profile,
  input: { deliverableId: string; notes?: string }
) {
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const { data: deliv } = await supabase
    .from("deliverables")
    .select("current_version_id, title, work_item_id")
    .eq("id", input.deliverableId)
    .single();

  await supabase
    .from("deliverables")
    .update({ status: "sent_to_client", updated_at: new Date().toISOString() })
    .eq("id", input.deliverableId);

  if (deliv?.work_item_id) {
    await supabase
      .from("work_items")
      .update({ status: "sent_to_client", progress: 95, updated_at: new Date().toISOString() })
      .eq("id", deliv.work_item_id);
  }

  await supabase.from("approvals").insert({
    project_id: projectId,
    work_item_id: deliv?.work_item_id ?? null,
    deliverable_id: input.deliverableId,
    version_id: deliv?.current_version_id ?? null,
    stage: "sme_forward",
    actor_id: user.id,
    decision: "forwarded",
    notes: input.notes || "Forwarded to client",
  });

  await recalculateSupabaseProjectRollup(projectId);
  const { data: projClient } = await supabase
    .from("projects")
    .select("client_id, title")
    .eq("id", projectId)
    .single();
  if (projClient?.client_id) {
    const { data: clientMembers } = await supabase
      .from("client_members")
      .select("user_id")
      .eq("client_id", projClient.client_id);
    await notifyUsers(
      (clientMembers ?? []).map((cm) => String(cm.user_id)),
      {
        projectId,
        title: "Deliverable Ready for Review",
        message: `"${deliv?.title ?? projClient.title}" has been forwarded for your approval.`,
        type: "approval",
        link: `/client/projects/${projectId}`,
      }
    );
  }
  await logSupabaseActivity(user, "forwarded_to_client", `Forwarded "${deliv?.title ?? "deliverable"}" to client`, projectId, null, deliv?.work_item_id ?? null);
  return { ok: true };
}

export async function sbClientApproval(
  projectId: string,
  user: Profile,
  input: { deliverableId: string; decision: "approved" | "revision_required"; notes: string }
) {
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const { data: deliv } = await supabase
    .from("deliverables")
    .select("current_version_id, title, work_item_id")
    .eq("id", input.deliverableId)
    .single();

  await supabase.from("approvals").insert({
    project_id: projectId,
    work_item_id: deliv?.work_item_id ?? null,
    deliverable_id: input.deliverableId,
    version_id: deliv?.current_version_id ?? null,
    stage: "client",
    actor_id: user.id,
    decision: input.decision,
    notes: input.notes,
  });

  await supabase
    .from("deliverables")
    .update({
      status: input.decision === "approved" ? "client_approved" : "revision_required",
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.deliverableId);

  if (deliv?.work_item_id) {
    await supabase
      .from("work_items")
      .update({
        status: input.decision === "approved" ? "completed" : "revision_required",
        progress: input.decision === "approved" ? 100 : 65,
        blocking_reason: input.decision === "revision_required" ? input.notes : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", deliv.work_item_id);
  }

  await recalculateSupabaseProjectRollup(projectId);
  const { data: projNotify } = await supabase
    .from("projects")
    .select("responsible_art_director_id, title")
    .eq("id", projectId)
    .single();
  let wiOwnerId: string | null = null;
  if (deliv?.work_item_id) {
    const { data: wiRow } = await supabase
      .from("work_items")
      .select("owner_id")
      .eq("id", deliv.work_item_id)
      .single();
    wiOwnerId = (wiRow?.owner_id as string | null) ?? null;
  }
  if (input.decision === "revision_required") {
    // Route revision strictly back through SME -> Art Director -> relevant work owner
    await notifyRoleUsers(
      ["art_director"],
      {
        projectId,
        workItemId: deliv?.work_item_id ?? null,
        title: "Client Requested Revision",
        message: `Revision on "${deliv?.title ?? projNotify?.title}": ${input.notes}`,
        type: "revision",
        link: `/projects/${projectId}`,
      },
      user.id
    );
    await notifyUsers([projNotify?.responsible_art_director_id, wiOwnerId], {
      projectId,
      workItemId: deliv?.work_item_id ?? null,
      title: "Client Revision Routed to Branch",
      message: `Client feedback on "${deliv?.title ?? "deliverable"}": ${input.notes}`,
      type: "revision",
      link: `/projects/${projectId}?tab=deliverables`,
    });
  } else {
    await notifyRoleUsers(
      ["art_director"],
      {
        projectId,
        workItemId: deliv?.work_item_id ?? null,
        title: "Client Approved Deliverable",
        message: `${user.fullName} approved "${deliv?.title ?? projNotify?.title}".`,
        type: "success",
        link: `/projects/${projectId}`,
      },
      user.id
    );
    await notifyUsers([projNotify?.responsible_art_director_id, wiOwnerId], {
      projectId,
      workItemId: deliv?.work_item_id ?? null,
      title: "Client Final Approval Received",
      message: `Client approved "${deliv?.title ?? "deliverable"}".`,
      type: "success",
      link: `/projects/${projectId}`,
    });
  }
  await logSupabaseActivity(
    user,
    input.decision === "approved" ? "client_approved" : "client_requested_revision",
    `${input.decision === "approved" ? "Client approved" : "Client requested revision on"} "${deliv?.title ?? "deliverable"}"`,
    projectId,
    null,
    deliv?.work_item_id ?? null
  );
  return { ok: true };
}

export async function sbAddComment(
  projectId: string,
  user: Profile,
  input: { body: string; isInternal: boolean; deliverableId?: string | null; workItemId?: string | null }
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await supabase
    .from("comments")
    .insert({
      project_id: projectId,
      work_item_id: input.workItemId ?? null,
      deliverable_id: input.deliverableId ?? null,
      author_id: user.id,
      body: input.body,
      is_internal: Boolean(input.isInternal),
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }
  await logSupabaseActivity(user, "commented", `${user.fullName} posted a comment`, projectId, null, input.workItemId ?? null);
  return data;
}

export async function sbUpdateComment(
  projectId: string,
  commentId: string,
  user: Profile,
  body: string
) {
  const userClient = await createSupabaseServerClient();
  if (!userClient) throw new Error("Supabase not configured");
  const { data: existing, error: fetchErr } = await userClient
    .from("comments")
    .select("id, project_id, author_id")
    .eq("id", commentId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (fetchErr || !existing) throw new Error("Message not found");
  if (existing.author_id !== user.id) {
    throw new Error("You can only edit your own messages");
  }

  const adminClient = createSupabaseAdminClient() ?? userClient;
  const { data, error } = await adminClient
    .from("comments")
    .update({ body: body.trim() })
    .eq("id", commentId)
    .eq("project_id", projectId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function sbDeleteComment(
  projectId: string,
  commentId: string,
  user: Profile
) {
  const userClient = await createSupabaseServerClient();
  if (!userClient) throw new Error("Supabase not configured");
  const { data: existing, error: fetchErr } = await userClient
    .from("comments")
    .select("id, project_id, author_id")
    .eq("id", commentId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (fetchErr || !existing) throw new Error("Message not found");
  if (existing.author_id !== user.id && user.roleKey !== "art_director") {
    throw new Error("Forbidden");
  }

  const adminClient = createSupabaseAdminClient() ?? userClient;
  const { error } = await adminClient
    .from("comments")
    .delete()
    .eq("id", commentId)
    .eq("project_id", projectId);
  if (error) throw new Error(error.message);
  return { ok: true };
}

export async function sbCreateReport(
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
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");
  await assertCanEditProject(supabase, projectId, user, input.workItemId);
  const { data: proj } = await supabase.from("projects").select("client_id").eq("id", projectId).single();
  if (!proj) throw new Error("Project not found");

  const { data, error } = await supabase
    .from("reports")
    .insert({
      project_id: projectId,
      client_id: proj.client_id,
      work_item_id: input.workItemId ?? null,
      department_key: input.departmentKey ?? null,
      title: input.title,
      platform: input.platform,
      metrics: input.metrics,
      report_url: input.reportUrl || null,
      summary: input.summary,
      created_by: user.id,
      is_client_visible: input.isClientVisible,
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }
  await logSupabaseActivity(user, "added_report", `Published ${input.platform} report`, projectId, proj.client_id, input.workItemId ?? null, input.departmentKey ?? null);
  return data;
}

export async function sbSmeUpdateUser(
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
  const admin = createSupabaseAdminClient();
  const supabase = admin ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  if (patch.newPassword?.trim()) {
    const pw = patch.newPassword.trim();
    if (pw.length < 8) {
      throw new Error("Password must be at least 8 characters");
    }
    if (!admin) {
      throw new Error("SUPABASE_SERVICE_ROLE_KEY is required to update user passwords");
    }
    const { error: pwErr } = await admin.auth.admin.updateUserById(userId, {
      password: pw,
      email_confirm: true,
    });
    if (pwErr) throw new Error(pwErr.message);
  }

  const depts =
    patch.departmentKeys !== undefined
      ? patch.departmentKeys
      : patch.departmentKey !== undefined
      ? patch.departmentKey
        ? [patch.departmentKey]
        : []
      : undefined;

  const updateFields: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.avatarUrl !== undefined) updateFields.avatar_url = patch.avatarUrl;
  if (patch.roleKey !== undefined) updateFields.role_key = patch.roleKey;
  if (depts !== undefined) updateFields.department_key = depts[0] ?? null;
  if (patch.roleKey && patch.roleKey !== "team_member") updateFields.department_key = null;
  if (patch.isApproved !== undefined) updateFields.is_approved = patch.isApproved;
  if (patch.isActive !== undefined) updateFields.is_active = patch.isActive;

  const { data, error } = await supabase
    .from("profiles")
    .update(updateFields)
    .eq("id", userId)
    .select("*")
    .single();
  if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }

  if (depts !== undefined) {
    await supabase.from("user_departments").delete().eq("user_id", userId);
    if (data.role_key === "team_member" && depts.length > 0) {
      await supabase
        .from("user_departments")
        .insert(depts.map((dk) => ({ user_id: userId, department_key: dk })));
    }
  }

  if (patch.clientIds !== undefined) {
    await supabase.from("client_members").delete().eq("user_id", userId);
    if (patch.clientIds.length > 0) {
      await supabase.from("client_members").insert(
        patch.clientIds.map((cid) => ({
          client_id: cid,
          user_id: userId,
          access_role: data.role_key === "client" ? "client_owner" : "member",
        }))
      );
    }
  }
  await logSupabaseActivity(actor, "updated_user_access", `Updated access for ${data.full_name}`, null, null);
  return data;
}

export async function sbSmeDeleteUser(actor: Profile, userId: string) {
  if (actor.roleKey !== "art_director") {
    throw new Error("Only an Art Director can delete members");
  }
  if (userId === actor.id) {
    throw new Error("You cannot delete your own active Art Director account");
  }
  const admin = createSupabaseAdminClient();
  if (!admin) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is required to delete users");
  }

  const { data: target, error: findErr } = await admin
    .from("profiles")
    .select("id, full_name, email")
    .eq("id", userId)
    .maybeSingle();
  if (findErr) throw new Error(findErr.message);
  if (!target) throw new Error("Member not found");

  const { error: authDelErr } = await admin.auth.admin.deleteUser(userId);
  if (authDelErr && !/not\s*found/i.test(authDelErr.message)) {
    throw new Error(authDelErr.message);
  }

  await admin.from("profiles").delete().eq("id", userId);
  if (target.email) {
    await admin
      .from("approved_users_invitations")
      .delete()
      .ilike("email", String(target.email));
  }

  await logSupabaseActivity(
    actor,
    "deleted_user",
    `Deleted member ${target.full_name} (${target.email})`,
    null,
    null
  );
}

export async function sbSmeManageService(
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
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");
  if (action === "create") {
    const { data, error } = await supabase
      .from("services")
      .insert({
        department_key: input.departmentKey,
        name: input.name,
        description: input.description,
        is_enabled: input.isEnabled ?? true,
      })
      .select("*")
      .single();
    if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }
    await logSupabaseActivity(actor, "created_service", `Added service "${data.name}"`, null, null);
    return data;
  }
  const { data, error } = await supabase
    .from("services")
    .update({
      department_key: input.departmentKey,
      name: input.name,
      description: input.description,
      is_enabled: input.isEnabled,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.id!)
    .select("*")
    .single();
  if (error) {
    if (error.code === "PGRST204" || error.code === "42703" || error.code === "PGRST205") {
      throw new Error(
        `Database migration required (${error.message}). Please run supabase/ALL_IN_ONE_SETUP.sql (or supabase/migrations/0004_hierarchical_workflow.sql) in your Supabase SQL Editor.`
      );
    }
    throw new Error(error.message);
  }
  await logSupabaseActivity(actor, "updated_service", `Updated service "${data.name}"`, null, null);
  return data;
}

export async function sbMarkNotificationsRead(userId: string, notificationId?: string) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return;
  let query = supabase.from("notifications").update({ is_read: true }).eq("user_id", userId);
  if (notificationId) query = query.eq("id", notificationId);
  await query;
}

export async function sbClaimProjectTicket(projectId: string, user: Profile) {
  if (user.roleKey !== "art_director" || !user.isApproved || !user.isActive) {
    throw new Error("Only an approved active Art Director can claim ticket responsibility");
  }
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  // Try atomic PostgreSQL RPC first
  const { data: rpcData, error: rpcErr } = await supabase.rpc("claim_project_ticket", {
    p_project_id: projectId,
    p_user_id: user.id,
  });

  if (!rpcErr && rpcData) {
    const claimed = rpcData as { client_id: string; title: string };
    await notifyRoleUsers(
      ["art_director"],
      {
        projectId,
        title: "Ticket Claimed by Art Director",
        message: `${user.fullName} claimed "${claimed.title}".`,
        type: "info",
        link: `/projects/${projectId}`,
      },
      user.id
    );
    return rpcData;
  }

  // Fallback atomic conditional update if 0005 RPC is not yet installed
  const ts = new Date().toISOString();
  const { data: updated, error: updErr } = await supabase
    .from("projects")
    .update({
      responsible_art_director_id: user.id,
      art_director_claimed_at: ts,
      progress: 15,
      last_activity_at: ts,
      updated_at: ts,
    })
    .eq("id", projectId)
    .eq("publication_status", "published")
    .is("responsible_art_director_id", null)
    .select("*")
    .maybeSingle();

  if (updErr) throwIfSchemaOrError(updErr);
  if (!updated) {
    throw new Error("Ticket is already claimed by another Art Director or not published");
  }

  await supabase
    .from("clients")
    .update({
      responsible_art_director_id: user.id,
      art_director_claimed_at: ts,
      updated_at: ts,
    })
    .eq("id", updated.client_id)
    .is("responsible_art_director_id", null);

  await logSupabaseActivity(
    user,
    "claimed_client_responsibility",
    `${user.fullName} claimed exclusive Art Director responsibility for "${updated.title}"`,
    projectId,
    updated.client_id
  );
  await notifyRoleUsers(
    ["art_director"],
    {
      projectId,
      title: "Ticket Claimed by Art Director",
      message: `${user.fullName} claimed "${updated.title}".`,
      type: "info",
      link: `/projects/${projectId}`,
    },
    user.id
  );
  return updated;
}

export async function sbCreateRepeatCampaign(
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
  if (user.roleKey !== "art_director") {
    throw new Error("Only Art Directors can create repeat campaigns");
  }
  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const [{ data: client }, sourceRes, { count: existingCount }] = await Promise.all([
    supabase.from("clients").select("*").eq("id", input.clientId).single(),
    input.sourceProjectId
      ? supabase.from("projects").select("*").eq("id", input.sourceProjectId).single()
      : Promise.resolve({ data: null }),
    supabase.from("projects").select("*", { count: "exact", head: true }).eq("client_id", input.clientId),
  ]);

  const sourceProj = sourceRes.data;
  if (!client) throw new Error("Client not found");
  if (input.sourceProjectId && !sourceProj) throw new Error("Source campaign not found");

  const ts = new Date().toISOString();
  const nextCampaignNum = (existingCount ?? 0) + 1;
  const pubStatus = input.publicationStatus ?? "draft";
  const reused = input.reusedContext ?? {};

  const combinedInstructions = [
    input.additionalInstructions?.trim(),
    reused.reusedFeedbackSummary
      ? `Previous Campaign Feedback Context:\n${reused.reusedFeedbackSummary}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const insertPayload: Record<string, unknown> = {
    client_id: input.clientId,
    parent_project_id: input.sourceProjectId || null,
    campaign_number: nextCampaignNum,
    is_repeat_campaign: Boolean(input.sourceProjectId),
    reused_context: reused,
    title: input.title?.trim() || `${client.business_name} — Campaign #${nextCampaignNum}`,
    description: input.requirements.slice(0, 140),
    requirements: input.requirements,
    additional_instructions: combinedInstructions,
    priority: input.priority ?? "medium",
    deadline: input.deadline ?? null,
    status: "available",
    publication_status: pubStatus,
    published_at: pubStatus === "published" ? ts : null,
    progress: pubStatus === "published" ? 10 : 0,
    responsible_art_director_id: null,
    art_director_claimed_at: null,
    created_by: user.id,
  };

  const { data: newProj, error: projErr } = await supabase
    .from("projects")
    .insert(insertPayload)
    .select("*")
    .single();

  if (projErr && (projErr.code === "PGRST204" || projErr.code === "42703")) {
    throw new Error(
      `Database migration required (${projErr.message}). Please run supabase/migrations/0005_memory_vault_and_repeat_campaigns.sql (or supabase/ALL_IN_ONE_SETUP.sql) in your Supabase SQL Editor.`
    );
  }
  if (projErr || !newProj) throw new Error(projErr?.message || "Failed to create campaign");

  if (pubStatus === "published" && client.publication_status !== "published") {
    await supabase
      .from("clients")
      .update({ publication_status: "published", published_at: ts, updated_at: ts })
      .eq("id", input.clientId);
  }

  if (input.preferredDepartments && input.preferredDepartments.length > 0) {
    await syncPreferredDepartments(
      supabase,
      newProj.id,
      input.clientId,
      input.preferredDepartments,
      pubStatus === "published",
      ts
    );
  }

  // Copy selected historical prompts & assets as non-destructive reference records for the new ticket
  const reusedPrompts = reused.reusedPromptIds ?? [];
  if (reusedPrompts.length > 0) {
    const { data: srcPrompts } = await supabase
      .from("prompts")
      .select("*")
      .in("id", reusedPrompts);
    if (srcPrompts && srcPrompts.length > 0) {
      await supabase.from("prompts").insert(
        srcPrompts.map((pr) => ({
          project_id: newProj.id,
          department_key: pr.department_key,
          title: `[Ref from Campaign #${sourceProj?.campaign_number ?? 1}] ${pr.title}`,
          prompt_text: pr.prompt_text,
          ai_tool: pr.ai_tool,
          model: pr.model,
          settings: {
            ...(typeof pr.settings === "object" && pr.settings ? pr.settings : {}),
            sourceCampaign: sourceProj?.title ?? client.business_name,
            readOnlyReference: true,
          },
          output_summary: pr.output_summary,
          output_url: pr.output_url,
          version: 1,
          created_by: user.id,
        }))
      );
    }
  }

  const reusedAssets = reused.reusedAssetIds ?? [];
  if (reusedAssets.length > 0) {
    const { data: srcAssets } = await supabase
      .from("assets")
      .select("*")
      .in("id", reusedAssets);
    if (srcAssets && srcAssets.length > 0) {
      await supabase.from("assets").insert(
        srcAssets.map((a) => ({
          project_id: newProj.id,
          client_id: input.clientId,
          department_key: a.department_key,
          title: `[Ref from Campaign #${sourceProj?.campaign_number ?? 1}] ${a.title}`,
          category: a.category,
          file_url: a.file_url,
          storage_path: a.storage_path,
          external_url: a.external_url,
          tool_name: a.tool_name,
          mime_type: a.mime_type,
          file_size: a.file_size,
          uploaded_by: user.id,
          is_client_visible: false,
        }))
      );
    }
  }

  if (pubStatus === "published") {
    await notifyRoleUsers(
      ["team_member"],
      {
        projectId: newProj.id,
        title: "New Published Project",
        message: sourceProj
          ? `${user.fullName} published "${newProj.title}" (linked to "${sourceProj.title}").`
          : `${user.fullName} published "${newProj.title}" for ${client.business_name}.`,
        type: "info",
        link: `/projects/${newProj.id}`,
      },
      user.id
    );
  }

  await logSupabaseActivity(
    user,
    pubStatus === "published" ? "published_repeat_campaign" : "created_repeat_campaign",
    sourceProj
      ? `${pubStatus === "published" ? "Published" : "Saved draft"} repeat campaign "${newProj.title}" linked to "${sourceProj.title}"`
      : `${pubStatus === "published" ? "Published" : "Saved draft"} campaign "${newProj.title}" for "${client.business_name}"`,
    newProj.id,
    input.clientId
  );

  return newProj;
}
