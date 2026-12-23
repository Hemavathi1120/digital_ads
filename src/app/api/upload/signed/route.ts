import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_BUCKETS = new Set(["brand-assets", "project-assets", "deliverables"]);
const MAX_UPLOAD_BYTES = 500 * 1024 * 1024; // 500 MB direct-to-storage limit

export async function POST(request: Request) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      fileName?: string;
      fileType?: string;
      fileSize?: number;
      bucket?: string;
    };

    const fileName = (body.fileName ?? "").trim();
    const bucket = ALLOWED_BUCKETS.has(body.bucket ?? "")
      ? String(body.bucket)
      : "project-assets";
    const fileSize = Number(body.fileSize ?? 0);

    if (!fileName) {
      return NextResponse.json({ error: "File name is required" }, { status: 400 });
    }
    if (fileSize > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "File exceeds 500 MB upload limit" },
        { status: 413 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ mode: "direct" as const });
    }

    const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
    if (!supabase) {
      return NextResponse.json({ error: "Supabase unavailable" }, { status: 500 });
    }

    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${auth.user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;

    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUploadUrl(storagePath);

    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { error: error?.message ?? "Unable to prepare signed upload URL" },
        { status: 400 }
      );
    }

    const permanentUrl = `/api/storage/file?bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(storagePath)}`;

    return NextResponse.json({
      mode: "signed" as const,
      signedUrl: data.signedUrl,
      token: data.token,
      storagePath,
      url: permanentUrl,
      bucket,
      mimeType: body.fileType || "application/octet-stream",
      size: fileSize,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to prepare upload" },
      { status: 400 }
    );
  }
}
