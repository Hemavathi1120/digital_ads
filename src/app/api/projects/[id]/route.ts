import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { deleteProjectRecord, getProjectDetail, updateProjectWorkflow } from "@/lib/data/repository";
import { ClientPublicationStatus, DepartmentKey, ProjectPriority, ProjectStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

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
  return NextResponse.json(detail, {
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as {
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

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const result = await deleteProjectRecord(id, auth.user);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete project" },
      { status: 400 }
    );
  }
}

