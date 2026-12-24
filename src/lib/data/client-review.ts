import { verifyClientReviewToken } from "@/lib/auth/crypto";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPreviewDb, emitPreviewChange, persistPreviewDb } from "@/lib/data/preview-store";
import { emitLiveChange } from "@/lib/realtime/live-bus";
import {
  ClientReviewBundle,
  ClientReviewDeliverable,
  DeliverableStatus,
  ProjectStatus,
} from "@/types/domain";

const APPROVED_DELIV_STATUSES = new Set<string>([
  "internally_approved",
  "sent_to_client",
  "client_approved",
]);

const READY_PROJECT_STATUSES = new Set<string>([
  "internally_approved",
  "sent_to_client",
  "client_approved",
  "completed",
]);

function appendReviewToken(url: string | null | undefined, token: string): string | null {
  if (!url) return null;
  if (url.startsWith("/api/storage/file")) {
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}reviewToken=${encodeURIComponent(token)}`;
  }
  return url;
}

function extractStoragePathFromUrl(rawUrl: string | null | undefined, targetBucket: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl, "http://localhost");
    if (parsed.pathname === "/api/storage/file" && parsed.searchParams.get("bucket") === targetBucket) {
      return parsed.searchParams.get("path");
    }
  } catch {
    return null;
  }
  return null;
}

export async function authorizeStoragePathForClientReviewToken(
  token: string,
  bucket: string,
  path: string
): Promise<boolean> {
  const projectId = verifyClientReviewToken(token);
  if (!projectId) return false;

  if (!isSupabaseConfigured()) {
    const db = getPreviewDb();
    const proj = db.projects.find((p) => p.id === projectId);
    if (!proj) return false;
    const client = db.clients.find((c) => c.id === proj.clientId);
    if (bucket === "brand-assets" && client?.logoUrl) {
      return extractStoragePathFromUrl(client.logoUrl, bucket) === path;
    }
    if (bucket === "deliverables") {
      const delivs = db.deliverables.filter(
        (d) =>
          d.projectId === projectId &&
          (APPROVED_DELIV_STATUSES.has(d.status) || proj.status === "completed")
      );
      return delivs.some((d) =>
        d.versions.some((v) => extractStoragePathFromUrl(v.fileUrl, bucket) === path)
      );
    }
    return false;
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) return false;

  const { data: proj } = await supabase
    .from("projects")
    .select("id, client_id, status")
    .eq("id", projectId)
    .maybeSingle();
  if (!proj) return false;

  if (bucket === "brand-assets") {
    const { data: client } = await supabase
      .from("clients")
      .select("logo_url")
      .eq("id", proj.client_id)
      .maybeSingle();
    return extractStoragePathFromUrl(client?.logo_url as string | null, bucket) === path;
  }

  if (bucket === "deliverables") {
    const { data: delivs } = await supabase
      .from("deliverables")
      .select("id, status")
      .eq("project_id", projectId);
    const allowedIds = (delivs ?? [])
      .filter(
        (d) => APPROVED_DELIV_STATUSES.has(String(d.status)) || String(proj.status) === "completed"
      )
      .map((d) => String(d.id));
    if (allowedIds.length === 0) return false;

    const { data: vers } = await supabase
      .from("deliverable_versions")
      .select("file_url")
      .in("deliverable_id", allowedIds);
    return (vers ?? []).some(
      (v) => extractStoragePathFromUrl(v.file_url as string | null, bucket) === path
    );
  }

  return false;
}

export async function getClientReviewBundle(
  token: string
): Promise<{ bundle: ClientReviewBundle } | { error: string; status: number }> {
  const projectId = verifyClientReviewToken(token);
  if (!projectId) {
    return { error: "Invalid client approval link.", status: 404 };
  }

  if (!isSupabaseConfigured()) {
    const db = getPreviewDb();
    const proj = db.projects.find((p) => p.id === projectId);
    if (!proj) return { error: "Project not found.", status: 404 };
    const client = db.clients.find((c) => c.id === proj.clientId);
    const delivs = db.deliverables.filter((d) => d.projectId === projectId);
    const clientApprovals = db.approvals
      .filter((a) => a.projectId === projectId && a.stage === "client")
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const approvedDelivs = delivs.filter(
      (d) => APPROVED_DELIV_STATUSES.has(d.status) || proj.status === "completed"
    );
    const ready =
      READY_PROJECT_STATUSES.has(proj.status) ||
      approvedDelivs.length > 0 ||
      clientApprovals.length > 0;
    if (!ready) {
      return { error: "This deliverable is not approved for client review yet.", status: 403 };
    }

    const mapped: ClientReviewDeliverable[] = approvedDelivs.map((d) => {
      const sorted = [...d.versions].sort((a, b) => a.versionNumber - b.versionNumber);
      const latest = sorted[sorted.length - 1];
      return {
        id: d.id,
        title: d.title,
        description: d.description,
        status: d.status,
        updatedAt: d.updatedAt,
        versionNumber: latest?.versionNumber ?? 1,
        fileUrl: appendReviewToken(latest?.fileUrl, token),
        externalUrl: latest?.externalUrl ?? null,
        notes: latest?.notes ?? "",
      };
    });

    const latestApproval = clientApprovals[0] ?? null;
    return {
      bundle: {
        projectId: proj.id,
        projectTitle: proj.title,
        businessName: client?.businessName ?? proj.title,
        brandLogoUrl: appendReviewToken(client?.logoUrl, token),
        status: proj.status,
        deliverables: mapped,
        latestClientDecision: latestApproval
          ? {
              decision:
                latestApproval.decision === "revision_required"
                  ? "revision_required"
                  : "approved",
              notes: latestApproval.notes,
              createdAt: latestApproval.createdAt,
            }
          : null,
      },
    };
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return { error: "Service unavailable.", status: 500 };
  }

  const { data: proj } = await supabase
    .from("projects")
    .select("id, client_id, title, status")
    .eq("id", projectId)
    .maybeSingle();

  if (!proj) {
    return { error: "Project not found.", status: 404 };
  }

  const [{ data: client }, { data: delivRows }, { data: verRows }, { data: approvalRows }] =
    await Promise.all([
      supabase
        .from("clients")
        .select("business_name, logo_url")
        .eq("id", proj.client_id)
        .maybeSingle(),
      supabase
        .from("deliverables")
        .select("id, title, description, status, updated_at")
        .eq("project_id", projectId)
        .order("updated_at", { ascending: false }),
      supabase
        .from("deliverable_versions")
        .select("id, deliverable_id, version_number, file_url, external_url, notes")
        .eq("project_id", projectId)
        .order("version_number", { ascending: true }),
      supabase
        .from("approvals")
        .select("decision, notes, created_at")
        .eq("project_id", projectId)
        .eq("stage", "client")
        .order("created_at", { ascending: false })
        .limit(1),
    ]);

  const delivs = delivRows ?? [];
  const vers = verRows ?? [];
  const clientApprovals = approvalRows ?? [];

  const approvedDelivs = delivs.filter(
    (d) =>
      APPROVED_DELIV_STATUSES.has(String(d.status)) ||
      String(proj.status) === "completed"
  );

  const ready =
    READY_PROJECT_STATUSES.has(String(proj.status)) ||
    approvedDelivs.length > 0 ||
    clientApprovals.length > 0;

  if (!ready) {
    return { error: "This project is not approved for client review yet.", status: 403 };
  }

  const mapped: ClientReviewDeliverable[] = approvedDelivs.map((d) => {
    const dVers = vers.filter((v) => String(v.deliverable_id) === String(d.id));
    const latest = dVers[dVers.length - 1];
    return {
      id: String(d.id),
      title: String(d.title),
      description: String(d.description || ""),
      status: d.status as DeliverableStatus,
      updatedAt: String(d.updated_at),
      versionNumber: latest ? Number(latest.version_number) : 1,
      fileUrl: appendReviewToken(latest?.file_url as string | null, token),
      externalUrl: (latest?.external_url as string | null) ?? null,
      notes: String(latest?.notes || ""),
    };
  });

  const latestClientApp = clientApprovals[0] ?? null;

  return {
    bundle: {
      projectId: String(proj.id),
      projectTitle: String(proj.title),
      businessName: String(client?.business_name ?? proj.title),
      brandLogoUrl: appendReviewToken(client?.logo_url as string | null, token),
      status: proj.status as ProjectStatus,
      deliverables: mapped,
      latestClientDecision: latestClientApp
        ? {
            decision:
              String(latestClientApp.decision) === "revision_required"
                ? "revision_required"
                : "approved",
            notes: String(latestClientApp.notes || ""),
            createdAt: String(latestClientApp.created_at),
          }
        : null,
    },
  };
}

export async function submitClientReviewDecision(
  token: string,
  input: { decision: "approved" | "revision_required"; notes?: string }
): Promise<{ ok: true; status: ProjectStatus } | { error: string; status: number }> {
  const projectId = verifyClientReviewToken(token);
  if (!projectId) {
    return { error: "Invalid client approval link.", status: 404 };
  }

  const notes = (input.notes ?? "").trim();
  if (input.decision === "revision_required" && !notes) {
    return { error: "Please enter the changes you would like requested.", status: 400 };
  }

  const ts = new Date().toISOString();
  const nextProjectStatus: ProjectStatus =
    input.decision === "approved" ? "completed" : "revision_required";

  if (!isSupabaseConfigured()) {
    const db = getPreviewDb();
    const proj = db.projects.find((p) => p.id === projectId);
    if (!proj) return { error: "Project not found.", status: 404 };
    const client = db.clients.find((c) => c.id === proj.clientId);

    const targetDelivs = db.deliverables.filter(
      (d) =>
        d.projectId === projectId &&
        (APPROVED_DELIV_STATUSES.has(d.status) || proj.status === "completed")
    );
    if (!READY_PROJECT_STATUSES.has(proj.status) && targetDelivs.length === 0) {
      return { error: "Deliverables are not ready for client approval.", status: 403 };
    }

    for (const d of targetDelivs) {
      d.status = input.decision === "approved" ? "client_approved" : "revision_required";
      d.updatedAt = ts;
    }

    for (const wi of db.workItems) {
      if (wi.projectId === projectId) {
        wi.status = input.decision === "approved" ? "completed" : "revision_required";
        wi.progress = input.decision === "approved" ? 100 : 65;
        wi.blockingReason = input.decision === "revision_required" ? notes : null;
        wi.lastActivityAt = ts;
        wi.updatedAt = ts;
      }
    }

    proj.status = nextProjectStatus;
    proj.progress = input.decision === "approved" ? 100 : 60;
    proj.blockingReason = input.decision === "revision_required" ? notes : null;
    proj.lastActivityAt = ts;
    proj.updatedAt = ts;

    db.approvals.unshift({
      id: `app-${Date.now()}`,
      projectId,
      workItemId: null,
      deliverableId: targetDelivs[0]?.id ?? null,
      versionId: targetDelivs[0]?.currentVersionId ?? null,
      stage: "client",
      actorId: proj.responsibleArtDirectorId ?? "",
      decision: input.decision,
      notes,
      createdAt: ts,
    });

    db.activityLogs.unshift({
      id: `act-${Date.now()}`,
      projectId,
      clientId: proj.clientId,
      actorId: null,
      actorName: client?.businessName ?? "Client",
      action: input.decision === "approved" ? "client_approved" : "client_requested_revision",
      details:
        input.decision === "approved"
          ? notes || "Approved deliverables via client review link"
          : notes,
      createdAt: ts,
    });

    persistPreviewDb(db);
    emitPreviewChange("client_review");
    return { ok: true, status: nextProjectStatus };
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return { error: "Service unavailable.", status: 500 };
  }

  const { data: proj } = await supabase
    .from("projects")
    .select("id, client_id, title, status, owner_id, responsible_art_director_id, created_by")
    .eq("id", projectId)
    .maybeSingle();

  if (!proj) {
    return { error: "Project not found.", status: 404 };
  }

  const [{ data: client }, { data: delivRows }] = await Promise.all([
    supabase
      .from("clients")
      .select("business_name")
      .eq("id", proj.client_id)
      .maybeSingle(),
    supabase
      .from("deliverables")
      .select("id, status, current_version_id")
      .eq("project_id", projectId),
  ]);

  const targetDelivs = (delivRows ?? []).filter(
    (d) =>
      APPROVED_DELIV_STATUSES.has(String(d.status)) ||
      String(proj.status) === "completed"
  );

  if (!READY_PROJECT_STATUSES.has(String(proj.status)) && targetDelivs.length === 0) {
    return { error: "Deliverables are not ready for client approval.", status: 403 };
  }

  if (targetDelivs.length > 0) {
    await supabase
      .from("deliverables")
      .update({
        status: input.decision === "approved" ? "client_approved" : "revision_required",
        updated_at: ts,
      })
      .in(
        "id",
        targetDelivs.map((d) => String(d.id))
      );
  }

  await supabase
    .from("work_items")
    .update({
      status: input.decision === "approved" ? "completed" : "revision_required",
      progress: input.decision === "approved" ? 100 : 65,
      blocking_reason: input.decision === "revision_required" ? notes : null,
      last_activity_at: ts,
      updated_at: ts,
    })
    .eq("project_id", projectId);

  await supabase
    .from("projects")
    .update({
      status: nextProjectStatus,
      progress: input.decision === "approved" ? 100 : 60,
      blocking_reason: input.decision === "revision_required" ? notes : null,
      last_activity_at: ts,
      updated_at: ts,
    })
    .eq("id", projectId);

  const fallbackActorId =
    (proj.responsible_art_director_id as string | null) ??
    (proj.created_by as string | null) ??
    null;

  await supabase.from("approvals").insert({
    project_id: projectId,
    work_item_id: null,
    deliverable_id: targetDelivs[0]?.id ?? null,
    version_id: targetDelivs[0]?.current_version_id ?? null,
    stage: "client",
    actor_id: fallbackActorId,
    decision: input.decision,
    notes,
  });

  const clientName = String(client?.business_name ?? "Client");
  await supabase.from("activity_logs").insert({
    project_id: projectId,
    client_id: proj.client_id,
    actor_id: null,
    actor_name: clientName,
    action: input.decision === "approved" ? "client_approved" : "client_requested_revision",
    details:
      input.decision === "approved"
        ? notes || `${clientName} approved deliverables via client link`
        : `${clientName} requested changes: ${notes}`,
  });

  const { data: artDirectors } = await supabase
    .from("profiles")
    .select("id")
    .in("role_key", ["art_director", "sme"])
    .eq("is_active", true);

  const notifyIds = Array.from(
    new Set(
      [
        ...(artDirectors ?? []).map((ad) => String(ad.id)),
        proj.owner_id ? String(proj.owner_id) : null,
      ].filter((x): x is string => Boolean(x))
    )
  );

  if (notifyIds.length > 0) {
    await supabase.from("notifications").insert(
      notifyIds.map((uid) => ({
        user_id: uid,
        project_id: projectId,
        title:
          input.decision === "approved"
            ? `Client Approved: ${clientName}`
            : `Client Requested Changes: ${clientName}`,
        message:
          input.decision === "approved"
            ? `${clientName} approved "${String(proj.title)}" deliverables — project marked completed.`
            : `${clientName} requested changes on "${String(proj.title)}": ${notes}`,
        type: input.decision === "approved" ? "approval" : "revision",
        link: `/projects/${projectId}`,
      }))
    );
  }

  emitLiveChange("client_review_submitted", projectId);
  return { ok: true, status: nextProjectStatus };
}
