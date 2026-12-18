import { cookies } from "next/headers";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySessionToken } from "./crypto";
import { getPreviewDb } from "@/lib/data/preview-store";
import { DepartmentKey, Profile, RoleKey } from "@/types/domain";

export const PREVIEW_COOKIE_NAME = "datai2i_preview_session";

export interface AuthSessionResult {
  user: Profile;
  mode: "supabase" | "preview";
}

function normalizeRoleKey(raw: string): RoleKey | null {
  if (raw === "art_director" || raw === "sme") return "art_director";
  if (raw === "team_member") return "team_member";
  return null;
}

function mapSupabaseProfile(
  row: Record<string, unknown>,
  departmentKeys: DepartmentKey[],
  clientId?: string | null
): Profile | null {
  const roleKey = normalizeRoleKey(String(row.role_key || ""));
  if (!roleKey) return null;
  const legacyDept = (row.department_key as DepartmentKey | null) ?? null;
  const normalizedDepts =
    departmentKeys.length > 0
      ? departmentKeys
      : legacyDept
      ? [legacyDept]
      : [];

  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name || row.email),
    avatarUrl: (row.avatar_url as string | null) ?? null,
    roleKey,
    departmentKey: normalizedDepts[0] ?? legacyDept,
    departmentKeys: normalizedDepts,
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

    const dbClient = createSupabaseAdminClient() ?? supabase;
    const { data: profileRow, error: profileErr } = await dbClient
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single();

    if (profileErr || !profileRow) return null;
    if (!profileRow.is_approved || !profileRow.is_active) return null;

    const { data: deptRows } = await dbClient
      .from("user_departments")
      .select("department_key")
      .eq("user_id", user.id);

    const deptKeys = (deptRows ?? []).map((r) => r.department_key as DepartmentKey);

    const mapped = mapSupabaseProfile(profileRow as Record<string, unknown>, deptKeys, null);
    if (!mapped) return null;

    return {
      user: mapped,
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
    user: {
      ...profile,
      departmentKeys:
        profile.departmentKeys?.length > 0
          ? profile.departmentKeys
          : profile.departmentKey
          ? [profile.departmentKey]
          : [],
    },
    mode: "preview",
  };
}
