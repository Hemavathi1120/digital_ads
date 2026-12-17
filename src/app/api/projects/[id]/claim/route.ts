import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { claimProjectAtomic } from "@/lib/data/repository";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["team_member", "art_director", "sme"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const project = await claimProjectAtomic(id, auth.user);
    return NextResponse.json({ project });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Claim failed";
    const status = message.startsWith("CONFLICT:") ? 409 : 400;
    return NextResponse.json({ error: message.replace(/^CONFLICT:\s*/, "") }, { status });
  }
}

