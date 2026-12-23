import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { verifySessionToken } from "@/lib/auth/crypto";
import { PREVIEW_COOKIE_NAME } from "@/lib/auth/session";
import { getPortalPathForRole } from "@/lib/auth/guards";
import { RoleKey } from "@/types/domain";

const PUBLIC_PATHS = ["/login", "/auth/setup-password", "/accept-invite", "/client-review"];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname === "/accept-invite" || pathname.startsWith("/accept-invite/")) {
    return NextResponse.redirect(new URL(`/auth/setup-password${search}`, request.url));
  }

  if (
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    pathname.endsWith(".svg") ||
    pathname.endsWith(".png") ||
    pathname.endsWith(".jpg") ||
    pathname.endsWith(".jpeg") ||
    pathname.endsWith(".webp")
  ) {
    return NextResponse.next();
  }

  const isApiRoute = pathname.startsWith("/api");

  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  let roleKey: RoleKey | null = null;
  let isAuthed = false;

  if (isSupabaseConfigured()) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
            response = NextResponse.next({ request });
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
          },
        },
      }
    );

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (isApiRoute) {
      return response;
    }

    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role_key, is_approved, is_active")
        .eq("id", user.id)
        .maybeSingle();

      if (profile && profile.is_approved && profile.is_active) {
        const normalized =
          profile.role_key === "sme" || profile.role_key === "art_director"
            ? "art_director"
            : profile.role_key === "team_member"
            ? "team_member"
            : null;
        if (normalized) {
          isAuthed = true;
          roleKey = normalized;
        }
      }
    }
  } else {
    const token = request.cookies.get(PREVIEW_COOKIE_NAME)?.value;
    const payload = verifySessionToken(token);
    const normalized =
      payload && (payload.roleKey === "sme" || payload.roleKey === "art_director")
        ? "art_director"
        : payload?.roleKey === "team_member"
        ? "team_member"
        : null;
    if (normalized) {
      isAuthed = true;
      roleKey = normalized;
    }
  }

  if (isApiRoute) {
    return response;
  }

  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  if (!isAuthed) {
    if (isPublic) return response;
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  // Authenticated user hitting root or /login -> redirect to their single authorized portal
  if (pathname === "/" || pathname === "/login") {
    const target = roleKey ? getPortalPathForRole(roleKey) : "/login";
    return NextResponse.redirect(new URL(target, request.url));
  }

  // Strict two-portal isolation & legacy route normalization (Art Director + Team Member only)
  if (roleKey) {
    if (pathname === "/sme/users" || pathname.startsWith("/sme/users/")) {
      return NextResponse.redirect(
        new URL(roleKey === "art_director" ? "/art-director/users" : "/team", request.url)
      );
    }
    if (
      pathname.startsWith("/sme") ||
      pathname === "/client" ||
      pathname.startsWith("/client/") ||
      pathname.startsWith("/vault") ||
      pathname === "/projects"
    ) {
      const target =
        pathname.startsWith("/sme") || pathname.startsWith("/projects")
          ? roleKey === "art_director"
            ? "/art-director?view=projects"
            : "/team?view=projects"
          : getPortalPathForRole(roleKey);
      return NextResponse.redirect(new URL(target, request.url));
    }
    if (pathname.startsWith("/art-director")) {
      if (roleKey !== "art_director") {
        return NextResponse.redirect(new URL("/team", request.url));
      }
      if (pathname !== "/art-director" && pathname !== "/art-director/users") {
        return NextResponse.redirect(new URL("/art-director?view=projects", request.url));
      }
    }
    if (pathname.startsWith("/team")) {
      if (roleKey !== "team_member") {
        return NextResponse.redirect(new URL("/art-director", request.url));
      }
      if (pathname !== "/team") {
        return NextResponse.redirect(new URL("/team?view=projects", request.url));
      }
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/upload|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)"],
};

