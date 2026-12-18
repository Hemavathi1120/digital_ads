import { NextResponse } from "next/server";
import { acceptUserInvitation } from "@/lib/data/repository";
import { signSessionToken } from "@/lib/auth/crypto";
import { PREVIEW_COOKIE_NAME } from "@/lib/auth/session";
import { getPortalPathForRole } from "@/lib/auth/guards";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      token?: string;
      password?: string;
      fullName?: string;
    };

    const password = body.password ?? "";
    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters." },
        { status: 400 }
      );
    }

    if (isSupabaseConfigured()) {
      const supabase = await createSupabaseServerClient();
      if (!supabase) {
        return NextResponse.json({ error: "Supabase unavailable" }, { status: 500 });
      }
      const { data: userRes, error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr || !userRes.user) {
        return NextResponse.json(
          { error: updateErr?.message || "Invalid or expired invitation session" },
          { status: 400 }
        );
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("role_key")
        .eq("id", userRes.user.id)
        .single();
      const normalizedRole =
        profile?.role_key === "sme"
          ? "art_director"
          : profile?.role_key === "art_director" || profile?.role_key === "team_member"
          ? profile.role_key
          : null;
      return NextResponse.json({
        redirectTo: normalizedRole ? getPortalPathForRole(normalizedRole) : "/login",
      });
    }

    const token = (body.token ?? "").trim();
    if (!token) {
      return NextResponse.json({ error: "Invitation token is required." }, { status: 400 });
    }

    const profile = await acceptUserInvitation(token, password, body.fullName);
    const sessionToken = signSessionToken({
      userId: profile.id,
      email: profile.email,
      roleKey: profile.roleKey,
      exp: Date.now() + 7 * 86_400_000,
    });

    const response = NextResponse.json({ redirectTo: getPortalPathForRole(profile.roleKey) });
    response.cookies.set(PREVIEW_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 86_400,
    });
    return response;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not complete password setup" },
      { status: 400 }
    );
  }
}

