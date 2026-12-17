import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { getProjectDetail, updateProjectWorkflow } from "@/lib/data/repository";
import { ProjectPriority, ProjectStatus } from "@/types/domain";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;
  const detail = await getProjectDetail(id, auth.user);
  if (!detail) {
    return NextResponse.json({ error: "Project not found or forbidden" }, { status: 404 });
  }
  return NextResponse.json(detail);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["sme", "art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as {
      status?: ProjectStatus;
      progress?: number;
      blockingReason?: string | null;
      ownerId?: string | null;
      collaboratorIds?: string[];
      priority?: ProjectPriority;
      deadline?: string | null;
    };
    const project = await updateProjectWorkflow(id, auth.user, body);
    return NextResponse.json({ project });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update project" },
      { status: 400 }
    );
  }
}

