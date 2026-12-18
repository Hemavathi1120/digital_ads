import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { getProjectDetail, getRecommendedTeamMembers } from "@/lib/data/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const detail = await getProjectDetail(id, auth.user);
    if (!detail) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    const recommendations = await getRecommendedTeamMembers(
      auth.user,
      detail.project.clientId,
      detail.project.parentProjectId ?? detail.project.id
    );
    return NextResponse.json({ recommendations });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to compute recommendations" },
      { status: 400 }
    );
  }
}

