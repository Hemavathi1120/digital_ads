import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { globalSearchWorkspace } from "@/lib/data/repository";

export async function GET(request: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? "";
  try {
    const results = await globalSearchWorkspace(auth.user, q);
    return NextResponse.json(results);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Search failed" },
      { status: 500 }
    );
  }
}

