import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { claimWorkItemAtomic } from "@/lib/data/repository";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const workItem = await claimWorkItemAtomic(id, auth.user);
    return NextResponse.json({ workItem });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Claim failed";
    const status = message.startsWith("CONFLICT:")
      ? 409
      : message.startsWith("Forbidden:")
      ? 403
      : 400;
    return NextResponse.json({ error: message.replace(/^(CONFLICT|Forbidden):\s*/, "") }, { status });
  }
}

