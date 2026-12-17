import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  AssetCategory,
  Client,
  ClientFileRef,
  DepartmentKey,
  Profile,
  ProjectPriority,
  ProjectStatus,
  RoleKey,
  TaskStatus,
} from "@/types/domain";

async function logSupabaseActivity(
  actor: Profile,
  action: string,
  details: string,
  projectId: string | null,
  clientId: string | null
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return;
  await supabase.from("activity_logs").insert({
    project_id: projectId,
    client_id: clientId,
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

export async function sbUpdateProject(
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
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");

  const updateFields: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
    last_activity_at: new Date().toISOString(),
  };
  if (patch.status !== undefined) updateFields.status = patch.status;
  if (patch.progress !== undefined) updateFields.progress = patch.progress;
  if (patch.blockingReason !== undefined) updateFields.blocking_reason = patch.blockingReason;
  if (patch.ownerId !== undefined) updateFields.owner_id = patch.ownerId;
  if (patch.priority !== undefined) updateFields.priority = patch.priority;
  if (patch.deadline !== undefined) updateFields.deadline = patch.deadline;

  const { data, error } = await supabase
    .from("projects")
    .update(updateFields)
    .eq("id", projectId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);

  if (patch.collaboratorIds !== undefined) {
    await supabase
      .from("project_members")
      .delete()
      .eq("project_id", projectId)
      .eq("member_role", "collaborator");
    if (patch.collaboratorIds.length > 0) {
      await supabase.from("project_members").insert(
        patch.collaboratorIds.map((uid) => ({
          project_id: projectId,
          user_id: uid,
          member_role: "collaborator",
          added_by: user.id,
        }))
      );
    }
  }

  await logSupabaseActivity(
    user,
    "project_updated",
    `Updated project "${data.title}"`,
    projectId,
    data.client_id
  );
  return data;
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
    assignedMemberIds: string[];
  }
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");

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
      created_by: user.id,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);

  if (input.assignedMemberIds.length > 0) {
    await supabase.from("client_members").insert(
      input.assignedMemberIds.map((uid) => ({
        client_id: data.id,
        user_id: uid,
        access_role: "member",
      }))
    );
  }
  await logSupabaseActivity(user, "created_client", `Onboarded client "${data.business_name}"`, null, data.id);
  return data;
}

export async function sbUpdateClient(
  user: Profile,
  clientId: string,
  input: Partial<Omit<Client, "id" | "createdAt">>
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");

  const updateFields: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.businessName !== undefined) updateFields.business_name = input.businessName;
  if (input.contactPerson !== undefined) updateFields.contact_person = input.contactPerson;
  if (input.email !== undefined) updateFields.email = input.email;
  if (input.phone !== undefined) updateFields.phone = input.phone;
  if (input.address !== undefined) updateFields.address = input.address;
  if (input.website !== undefined) updateFields.website = input.website;
  if (input.logoUrl !== undefined) updateFields.logo_url = input.logoUrl;
  if (input.requirements !== undefined) updateFields.requirements = input.requirements;
  if (input.isActive !== undefined) updateFields.is_active = input.isActive;

  const { data, error } = await supabase
    .from("clients")
    .update(updateFields)
    .eq("id", clientId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);

  if (input.assignedMemberIds !== undefined) {
    await supabase.from("client_members").delete().eq("client_id", clientId);
    if (input.assignedMemberIds.length > 0) {
      await supabase.from("client_members").insert(
        input.assignedMemberIds.map((uid) => ({
          client_id: clientId,
          user_id: uid,
          access_role: "member",
        }))
      );
    }
  }
  await logSupabaseActivity(user, "updated_client", `Updated client "${data.business_name}"`, null, clientId);
  return data;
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
  }
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");

  const assignedOwner = input.ownerId || null;
  const { data, error } = await supabase
    .from("projects")
    .insert({
      client_id: input.clientId,
      title: input.title,
      description: input.description,
      requirements: input.requirements,
      priority: input.priority,
      status: assignedOwner ? "claimed" : "available",
      progress: assignedOwner ? 15 : 5,
      deadline: input.deadline,
      owner_id: assignedOwner,
      claimed_at: assignedOwner ? new Date().toISOString() : null,
      created_by: user.id,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);

  if (input.serviceIds.length > 0) {
    await supabase.from("project_services").insert(
      input.serviceIds.map((sid) => ({ project_id: data.id, service_id: sid }))
    );
  }
  if (assignedOwner) {
    await supabase.from("project_members").insert({
      project_id: data.id,
      user_id: assignedOwner,
      member_role: "owner",
      added_by: user.id,
    });
  }
  await logSupabaseActivity(user, "created_project", `Created project "${data.title}"`, data.id, data.client_id);
  return data;
}

export async function sbCreateTask(
  projectId: string,
  user: Profile,
  input: { title: string; description: string; assignedTo?: string | null; dueDate?: string | null }
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await supabase
    .from("tasks")
    .insert({
      project_id: projectId,
      title: input.title,
      description: input.description,
      status: "todo",
      assigned_to: input.assignedTo ?? user.id,
      due_date: input.dueDate ?? null,
      created_by: user.id,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  await logSupabaseActivity(user, "created_task", `Added task "${data.title}"`, projectId, null);
  return data;
}

export async function sbUpdateTask(taskId: string, user: Profile, status: TaskStatus) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await supabase
    .from("tasks")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", taskId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  await logSupabaseActivity(user, "updated_task", `Marked task "${data.title}" as ${status}`, data.project_id, null);
  return data;
}

export async function sbCreateAsset(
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
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");
  const { data: proj } = await supabase.from("projects").select("client_id").eq("id", projectId).single();
  if (!proj) throw new Error("Project not found");

  const { data, error } = await supabase
    .from("assets")
    .insert({
      project_id: projectId,
      client_id: proj.client_id,
      title: input.title,
      category: input.category,
      file_url: input.fileUrl ?? null,
      external_url: input.externalUrl ?? null,
      tool_name: input.toolName ?? null,
      mime_type: input.mimeType ?? null,
      file_size: input.fileSize ?? null,
      uploaded_by: user.id,
      is_client_visible: Boolean(input.isClientVisible),
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  await logSupabaseActivity(user, "uploaded_asset", `Added asset "${data.title}"`, projectId, proj.client_id);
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
  }
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");
  const { count } = await supabase
    .from("prompts")
    .select("*", { count: "exact", head: true })
    .eq("project_id", projectId)
    .ilike("title", input.title.trim());

  const { data, error } = await supabase
    .from("prompts")
    .insert({
      project_id: projectId,
      title: input.title,
      prompt_text: input.promptText,
      ai_tool: input.aiTool,
      model: input.model,
      settings: input.settings,
      output_summary: input.outputSummary,
      output_url: input.outputUrl || null,
      version: (count ?? 0) + 1,
      created_by: user.id,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  await logSupabaseActivity(user, "logged_prompt", `Logged ${input.aiTool} prompt "${input.title}"`, projectId, null);
  return data;
}

export async function sbSubmitDeliverable(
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
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");
  let deliverableId = input.deliverableId;
  if (!deliverableId) {
    const { data: deliv, error: delivErr } = await supabase
      .from("deliverables")
      .insert({
        project_id: projectId,
        title: input.title,
        description: input.description,
        status: "submitted",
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
      version_number: nextVer,
      file_url: input.fileUrl || null,
      external_url: input.externalUrl || null,
      notes: input.notes,
      submitted_by: user.id,
    })
    .select("*")
    .single();
  if (verErr) throw new Error(verErr.message);

  await supabase
    .from("deliverables")
    .update({ current_version_id: ver.id, status: "submitted", updated_at: new Date().toISOString() })
    .eq("id", deliverableId);

  await supabase
    .from("projects")
    .update({
      status: "art_director_review",
      progress: 75,
      blocking_reason: null,
      updated_at: new Date().toISOString(),
      last_activity_at: new Date().toISOString(),
    })
    .eq("id", projectId);

  await logSupabaseActivity(user, "submitted_deliverable", `Submitted v${nextVer} of "${input.title}"`, projectId, null);
  return ver;
}

export async function sbReviewDeliverable(
  projectId: string,
  user: Profile,
  input: { deliverableId: string; decision: "approved" | "revision_required"; feedback: string }
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");

  const { data: deliv } = await supabase
    .from("deliverables")
    .select("current_version_id, title")
    .eq("id", input.deliverableId)
    .single();

  await supabase.from("reviews").insert({
    project_id: projectId,
    deliverable_id: input.deliverableId,
    version_id: deliv?.current_version_id ?? null,
    reviewer_id: user.id,
    reviewer_role: user.roleKey,
    decision: input.decision,
    feedback: input.feedback,
  });

  const nextStatus = input.decision === "approved" ? "internally_approved" : "revision_required";
  await supabase
    .from("deliverables")
    .update({ status: nextStatus, updated_at: new Date().toISOString() })
    .eq("id", input.deliverableId);

  await supabase
    .from("projects")
    .update({
      status: nextStatus,
      progress: input.decision === "approved" ? 85 : 65,
      blocking_reason: input.decision === "revision_required" ? input.feedback : null,
      updated_at: new Date().toISOString(),
      last_activity_at: new Date().toISOString(),
    })
    .eq("id", projectId);

  if (input.decision === "approved") {
    await supabase.from("approvals").insert({
      project_id: projectId,
      deliverable_id: input.deliverableId,
      version_id: deliv?.current_version_id ?? null,
      stage: "art_director",
      actor_id: user.id,
      decision: "approved",
      notes: input.feedback,
    });
  }

  await logSupabaseActivity(
    user,
    input.decision === "approved" ? "internally_approved" : "requested_revision",
    `${input.decision === "approved" ? "Internally approved" : "Requested revision on"} "${deliv?.title ?? "deliverable"}"`,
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
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");

  const { data: deliv } = await supabase
    .from("deliverables")
    .select("current_version_id, title")
    .eq("id", input.deliverableId)
    .single();

  await supabase
    .from("deliverables")
    .update({ status: "sent_to_client", updated_at: new Date().toISOString() })
    .eq("id", input.deliverableId);

  await supabase
    .from("projects")
    .update({
      status: "sent_to_client",
      progress: 92,
      updated_at: new Date().toISOString(),
      last_activity_at: new Date().toISOString(),
    })
    .eq("id", projectId);

  await supabase.from("approvals").insert({
    project_id: projectId,
    deliverable_id: input.deliverableId,
    version_id: deliv?.current_version_id ?? null,
    stage: "sme_forward",
    actor_id: user.id,
    decision: "forwarded",
    notes: input.notes || "Forwarded to client",
  });

  await logSupabaseActivity(user, "forwarded_to_client", `Forwarded "${deliv?.title ?? "deliverable"}" to client`, projectId, null);
  return { ok: true };
}

export async function sbClientApproval(
  projectId: string,
  user: Profile,
  input: { deliverableId: string; decision: "approved" | "revision_required"; notes: string }
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");

  const { data: deliv } = await supabase
    .from("deliverables")
    .select("current_version_id, title")
    .eq("id", input.deliverableId)
    .single();

  await supabase.from("approvals").insert({
    project_id: projectId,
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

  await supabase
    .from("projects")
    .update({
      status: input.decision === "approved" ? "completed" : "revision_required",
      progress: input.decision === "approved" ? 100 : 65,
      blocking_reason: input.decision === "revision_required" ? input.notes : null,
      updated_at: new Date().toISOString(),
      last_activity_at: new Date().toISOString(),
    })
    .eq("id", projectId);

  await logSupabaseActivity(
    user,
    input.decision === "approved" ? "client_approved" : "client_requested_revision",
    `${input.decision === "approved" ? "Client approved" : "Client requested revision on"} "${deliv?.title ?? "deliverable"}"`,
    projectId,
    null
  );
  return { ok: true };
}

export async function sbAddComment(
  projectId: string,
  user: Profile,
  input: { body: string; isInternal: boolean; deliverableId?: string | null }
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await supabase
    .from("comments")
    .insert({
      project_id: projectId,
      deliverable_id: input.deliverableId ?? null,
      author_id: user.id,
      body: input.body,
      is_internal: user.roleKey === "client" ? false : Boolean(input.isInternal),
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  await logSupabaseActivity(user, "commented", `${user.fullName} posted a comment`, projectId, null);
  return data;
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
  }
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase not configured");
  const { data: proj } = await supabase.from("projects").select("client_id").eq("id", projectId).single();
  if (!proj) throw new Error("Project not found");

  const { data, error } = await supabase
    .from("reports")
    .insert({
      project_id: projectId,
      client_id: proj.client_id,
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
  if (error) throw new Error(error.message);
  await logSupabaseActivity(user, "added_report", `Published ${input.platform} report`, projectId, proj.client_id);
  return data;
}

export async function sbSmeUpdateUser(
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
  const admin = createSupabaseAdminClient();
  const supabase = admin ?? (await createSupabaseServerClient());
  if (!supabase) throw new Error("Supabase not configured");

  const updateFields: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.roleKey !== undefined) updateFields.role_key = patch.roleKey;
  if (patch.departmentKey !== undefined) updateFields.department_key = patch.departmentKey;
  if (patch.isApproved !== undefined) updateFields.is_approved = patch.isApproved;
  if (patch.isActive !== undefined) updateFields.is_active = patch.isActive;

  const { data, error } = await supabase
    .from("profiles")
    .update(updateFields)
    .eq("id", userId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);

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
    if (error) throw new Error(error.message);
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
  if (error) throw new Error(error.message);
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

