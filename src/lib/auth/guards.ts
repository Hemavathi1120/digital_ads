import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { getAuthenticatedSession } from "./session";
import { Profile, ROLE_META, RoleKey } from "@/types/domain";

export function getPortalPathForRole(role: RoleKey): string {
  return ROLE_META[role]?.portalPath ?? "/login";
}

export async function requirePortalUser(allowedRoles?: RoleKey[]): Promise<{
  user: Profile;
  mode: "supabase" | "preview";
}> {
  const session = await getAuthenticatedSession();
  if (!session) {
    redirect("/login");
  }
  if (allowedRoles && !allowedRoles.includes(session.user.roleKey)) {
    redirect(getPortalPathForRole(session.user.roleKey));
  }
  return session;
}

export async function requireApiUser(allowedRoles?: RoleKey[]): Promise<
  | { ok: true; user: Profile; mode: "supabase" | "preview" }
  | { ok: false; response: NextResponse }
> {
  const session = await getAuthenticatedSession();
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (allowedRoles && !allowedRoles.includes(session.user.roleKey)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden for your role" }, { status: 403 }),
    };
  }
  return { ok: true, user: session.user, mode: session.mode };
}

