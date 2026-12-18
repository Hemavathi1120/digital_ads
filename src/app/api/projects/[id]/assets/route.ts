import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { createAssetRecord } from "@/lib/data/repository";
import { AssetCategory, DepartmentKey } from "@/types/domain";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as {
      title: string;
      category: AssetCategory;
      workItemId?: string | null;
      departmentKey?: DepartmentKey | null;
      fileUrl?: string | null;
      storagePath?: string | null;
      externalUrl?: string | null;
      toolName?: string | null;
      mimeType?: string | null;
      fileSize?: number | null;
      isClientVisible?: boolean;
    };
    if (!body.title?.trim()) {
      return NextResponse.json({ error: "Asset title is required" }, { status: 400 });
    }
    const asset = await createAssetRecord(id, auth.user, body);
    return NextResponse.json({ asset }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add asset" },
      { status: 400 }
    );
  }
}

