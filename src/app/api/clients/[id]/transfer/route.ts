import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { smeTransferClientOwnership } from "@/lib/data/repository";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as { artDirectorId?: string | null };
    const client = await smeTransferClientOwnership(
      auth.user,
      id,
      body.artDirectorId ?? null
    );
    return NextResponse.json({ client });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to transfer ownership" },
      { status: 400 }
    );
  }
}

