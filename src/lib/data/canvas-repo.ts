import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { signCanvasInviteToken } from "@/lib/auth/crypto";
import { getProjectDetail } from "@/lib/data/repository";
import { emitPreviewChange, getPreviewDb } from "@/lib/data/preview-store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  CanvasBoardNode,
  CanvasCollaborator,
  CanvasCollaboratorPermission,
  CanvasEdge,
  CanvasNodeStatus,
  CanvasOperationLog,
  CanvasStroke,
  CanvasVersionSnapshot,
  CanvasViewport,
  CanvasWorkflowNodeRole,
  EnrichedProject,
  PersistedAgentMessage,
  Profile,
  ProjectCanvasBoard,
  SavedConceptItem,
} from "@/types/domain";

const CANVAS_BUCKET = "project-assets";

const VALID_NODE_ROLES = new Set<CanvasWorkflowNodeRole>([
  "objective",
  "idea",
  "research",
  "strategy",
  "script",
  "storyboard",
  "image_prompt",
  "video_prompt",
  "voiceover",
  "asset",
  "task",
  "tool_recommendation",
  "review",
  "approval",
  "note",
]);

const VALID_NODE_STATUSES = new Set<CanvasNodeStatus>([
  "draft",
  "ready",
  "in_progress",
  "approved",
  "done",
]);

const globalForCanvas = globalThis as unknown as {
  __datai2iCanvasBoards?: Map<string, ProjectCanvasBoard>;
};

function getCanvasMemoryStore(): Map<string, ProjectCanvasBoard> {
  if (!globalForCanvas.__datai2iCanvasBoards) {
    globalForCanvas.__datai2iCanvasBoards = new Map();
  }
  return globalForCanvas.__datai2iCanvasBoards;
}

function previewCanvasFile(projectId: string): string {
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return path.join(process.cwd(), ".next", `datai2i-canvas-${safeId}.json`);
}

export function createEmptyCanvasBoard(projectId: string): ProjectCanvasBoard {
  return {
    projectId,
    nodes: [],
    edges: [],
    strokes: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    versions: [],
    operationLogs: [],
    aiConversation: [],
    savedConcepts: [],
    collaborators: [],
    activeVersionLabel: "v1",
    updatedAt: null,
    updatedBy: null,
    updatedByName: null,
  };
}

export function canUserEditCanvas(
  project: EnrichedProject,
  user: Profile,
  board?: ProjectCanvasBoard | null
): boolean {
  if (user.roleKey === "art_director") return true;
  if (user.roleKey === "team_member") {
    if (project.publicationStatus === "published") return true;
    const userEmail = user.email.trim().toLowerCase();
    return Boolean(
      board?.collaborators?.some(
        (c) => c.email.trim().toLowerCase() === userEmail && c.permission === "editor"
      )
    );
  }
  return false;
}

function sanitizeNodes(rawNodes: unknown): CanvasBoardNode[] {
  if (!Array.isArray(rawNodes)) return [];
  return rawNodes.slice(0, 2000).map((raw) => {
    const n = (raw ?? {}) as Partial<CanvasBoardNode>;
    return {
      id: String(n.id || "").slice(0, 80),
      kind:
        n.kind === "idea" ||
        n.kind === "text" ||
        n.kind === "frame" ||
        n.kind === "image"
          ? n.kind
          : "sticky",
      nodeRole:
        n.nodeRole && VALID_NODE_ROLES.has(n.nodeRole) ? n.nodeRole : undefined,
      status:
        n.status && VALID_NODE_STATUSES.has(n.status) ? n.status : undefined,
      x: Number.isFinite(Number(n.x)) ? Number(n.x) : 80,
      y: Number.isFinite(Number(n.y)) ? Number(n.y) : 80,
      width: Math.min(20000, Math.max(120, Number(n.width) || 260)),
      height: Math.min(20000, Math.max(60, Number(n.height) || 190)),
      title: typeof n.title === "string" ? n.title.slice(0, 200) : undefined,
      text: typeof n.text === "string" ? n.text.slice(0, 8000) : "",
      color: typeof n.color === "string" ? n.color.slice(0, 40) : "#D5FA73",
      tag: typeof n.tag === "string" ? n.tag.slice(0, 60) : undefined,
      imageUrl: typeof n.imageUrl === "string" ? n.imageUrl.slice(0, 2000) : undefined,
      toolName: typeof n.toolName === "string" ? n.toolName.slice(0, 80) : undefined,
      recommendedRole:
        typeof n.recommendedRole === "string"
          ? n.recommendedRole.slice(0, 80)
          : undefined,
      sceneMeta:
        n.sceneMeta && typeof n.sceneMeta === "object"
          ? {
              duration:
                typeof n.sceneMeta.duration === "string"
                  ? n.sceneMeta.duration.slice(0, 30)
                  : undefined,
              aspectRatio:
                typeof n.sceneMeta.aspectRatio === "string"
                  ? n.sceneMeta.aspectRatio.slice(0, 24)
                  : undefined,
              camera:
                typeof n.sceneMeta.camera === "string"
                  ? n.sceneMeta.camera.slice(0, 80)
                  : undefined,
            }
          : undefined,
      isAiGenerated: Boolean(n.isAiGenerated),
      sourceNodeIds: Array.isArray(n.sourceNodeIds)
        ? n.sourceNodeIds.slice(0, 25).map((id) => String(id).slice(0, 80))
        : undefined,
      createdByName:
        typeof n.createdByName === "string" ? n.createdByName.slice(0, 120) : undefined,
      createdAt:
        typeof n.createdAt === "string" ? n.createdAt.slice(0, 64) : undefined,
      updatedAt:
        typeof n.updatedAt === "string" ? n.updatedAt.slice(0, 64) : undefined,
      history: Array.isArray(n.history)
        ? n.history.slice(-15).map((h) => ({
            at: String(h?.at || "").slice(0, 64),
            by: String(h?.by || "").slice(0, 120),
            summary: String(h?.summary || "").slice(0, 200),
          }))
        : undefined,
    };
  });
}

function sanitizeEdges(rawEdges: unknown): CanvasEdge[] {
  if (!Array.isArray(rawEdges)) return [];
  return rawEdges
    .slice(0, 4000)
    .filter((e) => e && typeof e === "object" && e.source && e.target)
    .map((raw) => {
      const e = raw as Partial<CanvasEdge>;
      return {
        id: String(e.id || `edge-${e.source}-${e.target}`).slice(0, 100),
        source: String(e.source || "").slice(0, 80),
        target: String(e.target || "").slice(0, 80),
        label: typeof e.label === "string" ? e.label.slice(0, 60) : undefined,
        animated: Boolean(e.animated),
        isAiGenerated: Boolean(e.isAiGenerated),
      };
    });
}

function sanitizeStrokes(rawStrokes: unknown): CanvasStroke[] {
  if (!Array.isArray(rawStrokes)) return [];
  return rawStrokes.slice(0, 5000).map((raw) => {
    const s = (raw ?? {}) as Partial<CanvasStroke>;
    return {
      id: String(s.id || "").slice(0, 80),
      tool:
        s.tool === "highlighter" ||
        s.tool === "arrow" ||
        s.tool === "rect" ||
        s.tool === "circle"
          ? s.tool
          : "pen",
      points: Array.isArray(s.points)
        ? s.points.slice(0, 2500).map((pt) => ({
            x: Math.round((Number(pt.x) || 0) * 10) / 10,
            y: Math.round((Number(pt.y) || 0) * 10) / 10,
          }))
        : [],
      color: typeof s.color === "string" ? s.color.slice(0, 40) : "#592CE5",
      width: Math.min(32, Math.max(1, Number(s.width) || 3)),
      createdByName:
        typeof s.createdByName === "string" ? s.createdByName.slice(0, 120) : undefined,
      createdAt:
        typeof s.createdAt === "string" ? s.createdAt.slice(0, 64) : undefined,
    };
  });
}

function sanitizeVersions(rawVersions: unknown): CanvasVersionSnapshot[] {
  if (!Array.isArray(rawVersions)) return [];
  return rawVersions.slice(-20).map((raw) => {
    const v = (raw ?? {}) as Partial<CanvasVersionSnapshot>;
    return {
      id: String(v.id || "").slice(0, 80),
      label: String(v.label || "Snapshot").slice(0, 80),
      createdAt: String(v.createdAt || "").slice(0, 64),
      createdByName: String(v.createdByName || "Studio").slice(0, 120),
      summary: String(v.summary || "").slice(0, 240),
      nodes: sanitizeNodes(v.nodes),
      edges: sanitizeEdges(v.edges),
      strokes: sanitizeStrokes(v.strokes),
    };
  });
}

function sanitizeOperationLogs(rawLogs: unknown): CanvasOperationLog[] {
  if (!Array.isArray(rawLogs)) return [];
  return rawLogs.slice(-60).map((raw) => {
    const l = (raw ?? {}) as Partial<CanvasOperationLog>;
    return {
      id: String(l.id || "").slice(0, 80),
      at: String(l.at || "").slice(0, 64),
      by: String(l.by || "Studio").slice(0, 120),
      source: l.source === "ai" ? "ai" : "human",
      action: String(l.action || "UPDATE").slice(0, 60),
      summary: String(l.summary || "").slice(0, 240),
    };
  });
}

function sanitizeAiConversation(rawConv: unknown): PersistedAgentMessage[] {
  if (!Array.isArray(rawConv)) return [];
  return rawConv.slice(-40).map((raw) => {
    const m = (raw ?? {}) as Partial<PersistedAgentMessage>;
    return {
      id: String(m.id || "").slice(0, 80),
      role: m.role === "model" ? "model" : "user",
      text: String(m.text || "").slice(0, 16000),
      action: m.action,
      contextMode: m.contextMode,
      targetTool:
        typeof m.targetTool === "string" ? m.targetTool.slice(0, 60) : undefined,
      attachmentNames: Array.isArray(m.attachmentNames)
        ? m.attachmentNames.slice(0, 10).map((x) => String(x).slice(0, 120))
        : undefined,
      metadata: m.metadata,
      proposedPlan: m.proposedPlan ?? undefined,
      error: typeof m.error === "string" ? m.error.slice(0, 500) : undefined,
      createdAt:
        typeof m.createdAt === "string" ? m.createdAt.slice(0, 64) : undefined,
    };
  });
}

function sanitizeSavedConcepts(rawConcepts: unknown): SavedConceptItem[] {
  if (!Array.isArray(rawConcepts)) return [];
  return rawConcepts
    .slice(0, 80)
    .filter((c) => c && typeof c === "object")
    .map((raw) => {
      const c = raw as Partial<SavedConceptItem>;
      return {
        id: String(c.id || `concept-${Date.now()}`).slice(0, 80),
        title: String(c.title || "Saved Concept").slice(0, 200),
        summary: String(c.summary || "").slice(0, 1200),
        category: String(c.category || "Concept").slice(0, 60),
        sourceNodeId:
          typeof c.sourceNodeId === "string" ? c.sourceNodeId.slice(0, 80) : undefined,
        nodes: sanitizeNodes(c.nodes),
        edges: sanitizeEdges(c.edges),
        savedAt: String(c.savedAt || "").slice(0, 64),
        savedByName: String(c.savedByName || "Studio Member").slice(0, 120),
      };
    });
}

function sanitizeCollaborators(rawList: unknown): CanvasCollaborator[] {
  if (!Array.isArray(rawList)) return [];
  const seenEmails = new Set<string>();
  const clean: CanvasCollaborator[] = [];
  for (const raw of rawList.slice(0, 50)) {
    if (!raw || typeof raw !== "object") continue;
    const c = raw as Partial<CanvasCollaborator>;
    const email = String(c.email || "").trim().toLowerCase().slice(0, 160);
    if (!email || seenEmails.has(email)) continue;
    seenEmails.add(email);
    clean.push({
      id: String(c.id || `col-${clean.length + 1}`).slice(0, 80),
      email,
      name: typeof c.name === "string" && c.name.trim() ? c.name.trim().slice(0, 120) : undefined,
      permission: c.permission === "viewer" ? "viewer" : "editor",
      token: String(c.token || "").slice(0, 500),
      invitedById: String(c.invitedById || "").slice(0, 80),
      invitedByName: String(c.invitedByName || "Studio Member").slice(0, 120),
      invitedAt: String(c.invitedAt || "").slice(0, 64),
    });
  }
  return clean;
}

function sanitizeCanvasPayload(
  projectId: string,
  raw: Partial<ProjectCanvasBoard> | null | undefined
): ProjectCanvasBoard {
  const vp = raw?.viewport;
  const viewport: CanvasViewport = {
    x: Number.isFinite(Number(vp?.x)) ? Number(vp?.x) : 0,
    y: Number.isFinite(Number(vp?.y)) ? Number(vp?.y) : 0,
    zoom: Math.min(3.0, Math.max(0.1, Number(vp?.zoom) || 1)),
  };

  return {
    projectId,
    nodes: sanitizeNodes(raw?.nodes),
    edges: sanitizeEdges(raw?.edges),
    strokes: sanitizeStrokes(raw?.strokes),
    viewport,
    versions: sanitizeVersions(raw?.versions),
    operationLogs: sanitizeOperationLogs(raw?.operationLogs),
    aiConversation: sanitizeAiConversation(raw?.aiConversation),
    savedConcepts: sanitizeSavedConcepts(raw?.savedConcepts),
    collaborators: sanitizeCollaborators(raw?.collaborators),
    activeVersionLabel:
      typeof raw?.activeVersionLabel === "string"
        ? raw.activeVersionLabel.slice(0, 40)
        : "v1",
    updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : null,
    updatedBy: typeof raw?.updatedBy === "string" ? raw.updatedBy : null,
    updatedByName: typeof raw?.updatedByName === "string" ? raw.updatedByName : null,
  };
}

async function loadStoredCanvasBoard(projectId: string): Promise<ProjectCanvasBoard> {
  if (isSupabaseConfigured()) {
    const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
    if (!supabase) return createEmptyCanvasBoard(projectId);
    const objectPath = `canvas-boards/${projectId}/board.json`;
    const { data, error } = await supabase.storage
      .from(CANVAS_BUCKET)
      .download(objectPath);
    if (error || !data) return createEmptyCanvasBoard(projectId);
    try {
      const text = await data.text();
      return sanitizeCanvasPayload(projectId, JSON.parse(text) as Partial<ProjectCanvasBoard>);
    } catch {
      return createEmptyCanvasBoard(projectId);
    }
  }

  const mem = getCanvasMemoryStore();
  if (mem.has(projectId)) return mem.get(projectId)!;
  try {
    const file = previewCanvasFile(projectId);
    if (fs.existsSync(file)) {
      const clean = sanitizeCanvasPayload(
        projectId,
        JSON.parse(fs.readFileSync(file, "utf8")) as Partial<ProjectCanvasBoard>
      );
      mem.set(projectId, clean);
      return clean;
    }
  } catch {
    // Fallback
  }
  return createEmptyCanvasBoard(projectId);
}

async function writeStoredCanvasBoard(
  projectId: string,
  board: ProjectCanvasBoard
): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
    if (!supabase) throw new Error("Supabase not configured");
    const objectPath = `canvas-boards/${projectId}/board.json`;
    const body = Buffer.from(JSON.stringify(board), "utf8");
    const { error } = await supabase.storage
      .from(CANVAS_BUCKET)
      .upload(objectPath, body, {
        upsert: true,
        contentType: "application/json",
      });
    if (error) {
      throw new Error(error.message || "Failed to persist canvas board");
    }
    return;
  }

  getCanvasMemoryStore().set(projectId, board);
  try {
    const file = previewCanvasFile(projectId);
    const dir = path.dirname(file);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(board), "utf8");
  } catch {
    // Ignore disk write failure on read-only FS
  }
  emitPreviewChange("canvas");
}

export async function getProjectCanvasBoard(
  projectId: string,
  user: Profile
): Promise<{ board: ProjectCanvasBoard; canEdit: boolean } | null> {
  const detail = await getProjectDetail(projectId, user);
  if (!detail) return null;

  const board = await loadStoredCanvasBoard(projectId);
  const canEdit = canUserEditCanvas(detail.project, user, board);
  return { board, canEdit };
}

export async function saveProjectCanvasBoard(
  projectId: string,
  user: Profile,
  input: {
    nodes: CanvasBoardNode[];
    edges?: CanvasEdge[];
    strokes: CanvasStroke[];
    viewport?: CanvasViewport;
    versions?: CanvasVersionSnapshot[];
    operationLogs?: CanvasOperationLog[];
    aiConversation?: PersistedAgentMessage[];
    savedConcepts?: SavedConceptItem[];
    collaborators?: CanvasCollaborator[];
    activeVersionLabel?: string;
  }
): Promise<ProjectCanvasBoard> {
  const detail = await getProjectDetail(projectId, user);
  if (!detail) {
    throw new Error("Project not found");
  }
  const existing = await loadStoredCanvasBoard(projectId);
  if (!canUserEditCanvas(detail.project, user, existing)) {
    throw new Error(
      "Take responsibility for this project before editing the Canvas Board"
    );
  }

  const ts = new Date().toISOString();

  const board: ProjectCanvasBoard = sanitizeCanvasPayload(projectId, {
    projectId,
    nodes: input.nodes,
    edges: input.edges ?? existing.edges ?? [],
    strokes: input.strokes,
    viewport: input.viewport ?? existing.viewport,
    versions: input.versions ?? existing.versions ?? [],
    operationLogs: input.operationLogs ?? existing.operationLogs ?? [],
    aiConversation: input.aiConversation ?? existing.aiConversation ?? [],
    savedConcepts: input.savedConcepts ?? existing.savedConcepts ?? [],
    collaborators: input.collaborators ?? existing.collaborators ?? [],
    activeVersionLabel:
      input.activeVersionLabel ?? existing.activeVersionLabel ?? "v1",
    updatedAt: ts,
    updatedBy: user.id,
    updatedByName: user.fullName,
  });

  await writeStoredCanvasBoard(projectId, board);
  return board;
}

export async function addOrUpdateCanvasCollaborator(
  projectId: string,
  actor: Profile,
  input: { email: string; name?: string; permission: CanvasCollaboratorPermission }
): Promise<{ collaborator: CanvasCollaborator; collaborators: CanvasCollaborator[] }> {
  const detail = await getProjectDetail(projectId, actor);
  if (!detail) throw new Error("Project not found");

  const board = await loadStoredCanvasBoard(projectId);
  if (!canUserEditCanvas(detail.project, actor, board)) {
    throw new Error("You do not have permission to invite collaborators to this canvas");
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("Please enter a valid email address");
  }

  const ts = new Date().toISOString();
  const existingList = board.collaborators ?? [];
  const existingItem = existingList.find((c) => c.email.toLowerCase() === normalizedEmail);
  const inviteId = existingItem?.id ?? crypto.randomBytes(10).toString("hex");
  const token =
    existingItem?.token ||
    signCanvasInviteToken({ projectId, inviteId, email: normalizedEmail });

  let resolvedName = input.name?.trim() || existingItem?.name;
  let matchedProfileId: string | null = null;

  if (isSupabaseConfigured()) {
    const admin = createSupabaseAdminClient();
    if (admin) {
      const { data: prof } = await admin
        .from("profiles")
        .select("id, full_name")
        .ilike("email", normalizedEmail)
        .maybeSingle();
      if (prof) {
        matchedProfileId = String(prof.id);
        if (!resolvedName && prof.full_name) resolvedName = String(prof.full_name);
      }
      if (matchedProfileId && matchedProfileId !== actor.id) {
        await admin.from("notifications").insert({
          user_id: matchedProfileId,
          project_id: projectId,
          title: "Canvas Collaboration Invite",
          message: `${actor.fullName} invited you to look and collaborate on ${detail.project.title} Studio Canvas.`,
          type: "info",
          link: `/canvas-invite/${token}`,
        });
      }
    }
  } else {
    const db = getPreviewDb();
    const prof = db.profiles.find((p) => p.email.toLowerCase() === normalizedEmail);
    if (prof) {
      matchedProfileId = prof.id;
      if (!resolvedName) resolvedName = prof.fullName;
      if (prof.id !== actor.id) {
        db.notifications.unshift({
          id: `notif-${crypto.randomBytes(6).toString("hex")}`,
          userId: prof.id,
          projectId,
          title: "Canvas Collaboration Invite",
          message: `${actor.fullName} invited you to look and collaborate on ${detail.project.title} Studio Canvas.`,
          type: "info",
          isRead: false,
          link: `/canvas-invite/${token}`,
          createdAt: ts,
        });
      }
    }
  }

  const nextCollab: CanvasCollaborator = {
    id: inviteId,
    email: normalizedEmail,
    name: resolvedName,
    permission: input.permission === "viewer" ? "viewer" : "editor",
    token,
    invitedById: actor.id,
    invitedByName: actor.fullName,
    invitedAt: existingItem?.invitedAt ?? ts,
  };

  const nextCollaborators = existingItem
    ? existingList.map((c) => (c.email.toLowerCase() === normalizedEmail ? nextCollab : c))
    : [...existingList, nextCollab];

  const nextBoard: ProjectCanvasBoard = sanitizeCanvasPayload(projectId, {
    ...board,
    collaborators: nextCollaborators,
  });
  await writeStoredCanvasBoard(projectId, nextBoard);
  return { collaborator: nextCollab, collaborators: nextBoard.collaborators ?? [] };
}

export async function removeCanvasCollaborator(
  projectId: string,
  actor: Profile,
  collaboratorId: string
): Promise<CanvasCollaborator[]> {
  const detail = await getProjectDetail(projectId, actor);
  if (!detail) throw new Error("Project not found");

  const board = await loadStoredCanvasBoard(projectId);
  if (!canUserEditCanvas(detail.project, actor, board)) {
    throw new Error("You do not have permission to manage canvas collaborators");
  }

  const nextCollaborators = (board.collaborators ?? []).filter(
    (c) => c.id !== collaboratorId && c.email.toLowerCase() !== collaboratorId.toLowerCase()
  );
  const nextBoard: ProjectCanvasBoard = sanitizeCanvasPayload(projectId, {
    ...board,
    collaborators: nextCollaborators,
  });
  await writeStoredCanvasBoard(projectId, nextBoard);
  return nextBoard.collaborators ?? [];
}

export async function getCanvasProjectMetaForInvite(projectId: string): Promise<{
  title: string;
} | null> {
  if (isSupabaseConfigured()) {
    const admin = createSupabaseAdminClient();
    if (!admin) return null;
    const { data } = await admin
      .from("projects")
      .select("id, title, clients(business_name)")
      .eq("id", projectId)
      .maybeSingle();
    if (!data) return null;
    const clientJoin = data.clients as { business_name?: string } | Array<{ business_name?: string }> | null;
    const clientName = Array.isArray(clientJoin)
      ? clientJoin[0]?.business_name
      : clientJoin?.business_name;
    return {
      title: clientName ? `${clientName} — ${String(data.title)}` : String(data.title),
    };
  }
  const db = getPreviewDb();
  const proj = db.projects.find((p) => p.id === projectId);
  if (!proj) return null;
  const cl = db.clients.find((c) => c.id === proj.clientId);
  return { title: cl ? `${cl.businessName} — ${proj.title}` : proj.title };
}

export async function resolveCanvasCollaboratorInvite(
  projectId: string,
  inviteId: string,
  email: string
): Promise<{
  collaborator: CanvasCollaborator;
  board: ProjectCanvasBoard;
  projectTitle: string;
} | null> {
  const board = await loadStoredCanvasBoard(projectId);
  const match = (board.collaborators ?? []).find(
    (c) => c.id === inviteId && c.email.toLowerCase() === email.toLowerCase()
  );
  if (!match) return null;
  const meta = await getCanvasProjectMetaForInvite(projectId);
  if (!meta) return null;
  return { collaborator: match, board, projectTitle: meta.title };
}

export async function saveCanvasForInvitedEmail(
  projectId: string,
  inviteId: string,
  email: string,
  input: {
    nodes: CanvasBoardNode[];
    edges?: CanvasEdge[];
    strokes: CanvasStroke[];
    viewport?: CanvasViewport;
    versions?: CanvasVersionSnapshot[];
    savedConcepts?: SavedConceptItem[];
    activeVersionLabel?: string;
  }
): Promise<ProjectCanvasBoard> {
  const resolved = await resolveCanvasCollaboratorInvite(projectId, inviteId, email);
  if (!resolved) {
    throw new Error("Canvas invitation is no longer active");
  }
  if (resolved.collaborator.permission !== "editor") {
    throw new Error("This invite only grants view access to the canvas");
  }

  const ts = new Date().toISOString();
  const displayName = resolved.collaborator.name
    ? `${resolved.collaborator.name} (${resolved.collaborator.email})`
    : resolved.collaborator.email;

  const nextBoard: ProjectCanvasBoard = sanitizeCanvasPayload(projectId, {
    ...resolved.board,
    nodes: input.nodes,
    edges: input.edges ?? resolved.board.edges ?? [],
    strokes: input.strokes,
    viewport: input.viewport ?? resolved.board.viewport,
    versions: input.versions ?? resolved.board.versions ?? [],
    savedConcepts: input.savedConcepts ?? resolved.board.savedConcepts ?? [],
    activeVersionLabel: input.activeVersionLabel ?? resolved.board.activeVersionLabel ?? "v1",
    updatedAt: ts,
    updatedBy: `invite:${resolved.collaborator.id}`,
    updatedByName: displayName,
  });

  await writeStoredCanvasBoard(projectId, nextBoard);
  return nextBoard;
}
