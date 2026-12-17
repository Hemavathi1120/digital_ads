import { cookies } from "next/headers";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { verifySessionToken } from "./crypto";
import { getPreviewDb } from "@/lib/data/preview-store";
import { Profile, RoleKey } from "@/types/domain";

export const PREVIEW_COOKIE_NAME = "datai2i_preview_session";

export interface AuthSessionResult {
  user: Profile;
  mode: "supabase" | "preview";
}

function mapSupabaseProfile(row: Record<string, unknown>, clientId?: string | null): Profile {
  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name || row.email),
    avatarUrl: (row.avatar_url as string | null) ?? null,
    roleKey: row.role_key as RoleKey,
    departmentKey: (row.department_key as Profile["departmentKey"]) ?? null,
    isApproved: Boolean(row.is_approved),
    isActive: Boolean(row.is_active),
    clientId: clientId ?? null,
    invitedBy: (row.invited_by as string | null) ?? null,
    lastLoginAt: (row.last_login_at as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function getAuthenticatedSession(): Promise<AuthSessionResult | null> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) return null;

    const { data: profileRow, error: profileErr } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single();

    if (profileErr || !profileRow) return null;
    if (!profileRow.is_approved || !profileRow.is_active) return null;

    let clientId: string | null = null;
    if (profileRow.role_key === "client") {
      const { data: cm } = await supabase
        .from("client_members")
        .select("client_id")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();
      clientId = cm?.client_id ?? null;
    }

    return {
      user: mapSupabaseProfile(profileRow as Record<string, unknown>, clientId),
      mode: "supabase",
    };
  }

  // Explicitly labelled Development Preview Mode
  const cookieStore = await cookies();
  const token = cookieStore.get(PREVIEW_COOKIE_NAME)?.value;
  const payload = verifySessionToken(token);
  if (!payload) return null;

  const db = getPreviewDb();
  const profile = db.profiles.find((p) => p.id === payload.userId);
  if (!profile || !profile.isApproved || !profile.isActive) return null;

  return {
    user: profile,
    mode: "preview",
  };
}

