import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PREVIEW_COOKIE_NAME } from "@/lib/auth/session";

export async function POST() {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase?.auth.signOut();
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(PREVIEW_COOKIE_NAME);
  return response;
}

