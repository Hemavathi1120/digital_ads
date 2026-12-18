import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { updateWorkItemRecord } from "@/lib/data/repository";
import { ProjectStatus } from "@/types/domain";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as {
      status?: ProjectStatus;
      progress?: number;
      blockingReason?: string | null;
      ownerId?: string | null;
      collaboratorIds?: string[];
    };
    const workItem = await updateWorkItemRecord(id, auth.user, body);
    return NextResponse.json({ workItem });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update work item" },
      { status: 400 }
    );
  }
}

