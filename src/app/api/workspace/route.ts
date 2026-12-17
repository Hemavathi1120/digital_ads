import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  try {
    const snapshot = await getWorkspaceSnapshot(auth.user);
    return NextResponse.json(snapshot);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load workspace" },
      { status: 500 }
    );
  }
}

