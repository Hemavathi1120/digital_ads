import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { getClientMemoryVault, getRecommendedTeamMembers } from "@/lib/data/repository";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const projectId = searchParams.get("projectId");

  try {
    const [vault, recommendations] = await Promise.all([
      getClientMemoryVault(auth.user, id === "all" ? null : id),
      id !== "all"
        ? getRecommendedTeamMembers(auth.user, id, projectId)
        : Promise.resolve([]),
    ]);
    return NextResponse.json({ ...vault, recommendations });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load client history" },
      { status: 400 }
    );
  }
}

