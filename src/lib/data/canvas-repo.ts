import fs from "node:fs";
import path from "node:path";
import { getProjectDetail } from "@/lib/data/repository";
import { emitPreviewChange } from "@/lib/data/preview-store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  CanvasBoardNode,
  CanvasStroke,
  CanvasViewport,
  EnrichedProject,
  Profile,
  ProjectCanvasBoard,
} from "@/types/domain";

const CANVAS_BUCKET = "project-assets";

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
    strokes: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    updatedAt: null,
    updatedBy: null,
    updatedByName: null,
  };
}

export function canUserEditCanvas(project: EnrichedProject, user: Profile): boolean {
  if (user.roleKey === "art_director") return true;
  if (user.roleKey === "team_member") {
    return project.publicationStatus === "published";
  }
  return false;
}

function sanitizeCanvasPayload(
  projectId: string,
  raw: Partial<ProjectCanvasBoard> | null | undefined
): ProjectCanvasBoard {
  const nodes: CanvasBoardNode[] = Array.isArray(raw?.nodes)
    ? raw.nodes.slice(0, 400).map((n) => ({
        id: String(n.id || "").slice(0, 80),
        kind:
          n.kind === "idea" ||
          n.kind === "text" ||
          n.kind === "frame" ||
          n.kind === "image"
            ? n.kind
            : "sticky",
        x: Number.isFinite(Number(n.x)) ? Number(n.x) : 80,
        y: Number.isFinite(Number(n.y)) ? Number(n.y) : 80,
        width: Math.min(1400, Math.max(120, Number(n.width) || 240)),
        height: Math.min(1200, Math.max(60, Number(n.height) || 180)),
        title: typeof n.title === "string" ? n.title.slice(0, 200) : undefined,
        text: typeof n.text === "string" ? n.text.slice(0, 8000) : "",
        color: typeof n.color === "string" ? n.color.slice(0, 40) : "#D5FA73",
        tag: typeof n.tag === "string" ? n.tag.slice(0, 60) : undefined,
        imageUrl: typeof n.imageUrl === "string" ? n.imageUrl.slice(0, 2000) : undefined,
        isAiGenerated: Boolean(n.isAiGenerated),
        sourceNodeIds: Array.isArray(n.sourceNodeIds)
          ? n.sourceNodeIds.slice(0, 25).map((id) => String(id).slice(0, 80))
          : undefined,
        createdByName:
          typeof n.createdByName === "string" ? n.createdByName.slice(0, 120) : undefined,
        updatedAt: typeof n.updatedAt === "string" ? n.updatedAt.slice(0, 64) : undefined,
      }))
    : [];

  const strokes: CanvasStroke[] = Array.isArray(raw?.strokes)
    ? raw.strokes.slice(0, 1500).map((s) => ({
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
        createdAt: typeof s.createdAt === "string" ? s.createdAt.slice(0, 64) : undefined,
      }))
    : [];

  const vp = raw?.viewport;
  const viewport: CanvasViewport = {
    x: Number.isFinite(Number(vp?.x)) ? Number(vp?.x) : 0,
    y: Number.isFinite(Number(vp?.y)) ? Number(vp?.y) : 0,
    zoom: Math.min(2.2, Math.max(0.4, Number(vp?.zoom) || 1)),
  };

  return {
    projectId,
    nodes,
    strokes,
    viewport,
    updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : null,
    updatedBy: typeof raw?.updatedBy === "string" ? raw.updatedBy : null,
    updatedByName: typeof raw?.updatedByName === "string" ? raw.updatedByName : null,
  };
}

export async function getProjectCanvasBoard(
  projectId: string,
  user: Profile
): Promise<{ board: ProjectCanvasBoard; canEdit: boolean } | null> {
  const detail = await getProjectDetail(projectId, user);
  if (!detail) return null;

  const canEdit = canUserEditCanvas(detail.project, user);

  if (isSupabaseConfigured()) {
    const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
    if (!supabase) {
      return { board: createEmptyCanvasBoard(projectId), canEdit };
    }
    const objectPath = `canvas-boards/${projectId}/board.json`;
    const { data, error } = await supabase.storage
      .from(CANVAS_BUCKET)
      .download(objectPath);

    if (error || !data) {
      return { board: createEmptyCanvasBoard(projectId), canEdit };
    }

    try {
      const text = await data.text();
      const parsed = JSON.parse(text) as Partial<ProjectCanvasBoard>;
      return { board: sanitizeCanvasPayload(projectId, parsed), canEdit };
    } catch {
      return { board: createEmptyCanvasBoard(projectId), canEdit };
    }
  }

  const mem = getCanvasMemoryStore();
  if (mem.has(projectId)) {
    return { board: mem.get(projectId)!, canEdit };
  }

  try {
    const file = previewCanvasFile(projectId);
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<ProjectCanvasBoard>;
      const clean = sanitizeCanvasPayload(projectId, parsed);
      mem.set(projectId, clean);
      return { board: clean, canEdit };
    }
  } catch {
    // Fallback to empty board if preview disk unavailable
  }

  return { board: createEmptyCanvasBoard(projectId), canEdit };
}

export async function saveProjectCanvasBoard(
  projectId: string,
  user: Profile,
  input: {
    nodes: CanvasBoardNode[];
    strokes: CanvasStroke[];
    viewport?: CanvasViewport;
  }
): Promise<ProjectCanvasBoard> {
  const detail = await getProjectDetail(projectId, user);
  if (!detail) {
    throw new Error("Project not found");
  }
  if (!canUserEditCanvas(detail.project, user)) {
    throw new Error(
      "Take responsibility for this project before editing the Canvas Board"
    );
  }

  const ts = new Date().toISOString();
  const board: ProjectCanvasBoard = sanitizeCanvasPayload(projectId, {
    projectId,
    nodes: input.nodes,
    strokes: input.strokes,
    viewport: input.viewport,
    updatedAt: ts,
    updatedBy: user.id,
    updatedByName: user.fullName,
  });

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
    return board;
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
  return board;
}
