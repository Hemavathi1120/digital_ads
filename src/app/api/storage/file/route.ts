import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { authorizeStoragePathForClientReviewToken } from "@/lib/data/client-review";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_BUCKETS = new Set(["brand-assets", "project-assets", "deliverables"]);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const bucket = searchParams.get("bucket") ?? "";
  const path = searchParams.get("path") ?? "";
  const reviewToken = searchParams.get("reviewToken") ?? "";

  if (!ALLOWED_BUCKETS.has(bucket) || !path || path.includes("..")) {
    return NextResponse.json({ error: "Invalid storage location" }, { status: 400 });
  }

  let authorized = false;
  if (reviewToken) {
    authorized = await authorizeStoragePathForClientReviewToken(reviewToken, bucket, path);
  }
  if (!authorized) {
    const auth = await requireApiUser(["art_director", "team_member"]);
    if (!auth.ok) return auth.response;
  }

  const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!supabase) {
    return NextResponse.json({ error: "Storage unavailable" }, { status: 500 });
  }

  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 60);
  if (error || !data?.signedUrl) {
    return NextResponse.json(
      { error: error?.message ?? "File not found in encrypted storage" },
      { status: 404 }
    );
  }

  return NextResponse.redirect(data.signedUrl, { status: 307 });
}
