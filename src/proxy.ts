import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { verifySessionToken } from "@/lib/auth/crypto";
import { PREVIEW_COOKIE_NAME } from "@/lib/auth/session";
import { getPortalPathForRole } from "@/lib/auth/guards";
import { RoleKey } from "@/types/domain";

const PUBLIC_PATHS = ["/login", "/auth/setup-password"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname === "/favicon.ico" ||
    pathname.endsWith(".svg") ||
    pathname.endsWith(".png")
  ) {
    return NextResponse.next();
  }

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

    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role_key, is_approved, is_active")
        .eq("id", user.id)
        .maybeSingle();

      if (profile && profile.is_approved && profile.is_active) {
        isAuthed = true;
        roleKey = profile.role_key as RoleKey;
      }
    }
  } else {
    const token = request.cookies.get(PREVIEW_COOKIE_NAME)?.value;
    const payload = verifySessionToken(token);
    if (payload) {
      isAuthed = true;
      roleKey = payload.roleKey as RoleKey;
    }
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

  // Strict portal isolation
  if (roleKey) {
    if (pathname.startsWith("/sme") && roleKey !== "sme") {
      return NextResponse.redirect(new URL(getPortalPathForRole(roleKey), request.url));
    }
    if (pathname.startsWith("/art-director") && roleKey !== "art_director") {
      return NextResponse.redirect(new URL(getPortalPathForRole(roleKey), request.url));
    }
    if (pathname.startsWith("/team") && roleKey !== "team_member") {
      return NextResponse.redirect(new URL(getPortalPathForRole(roleKey), request.url));
    }
    if (pathname.startsWith("/client") && roleKey !== "client") {
      return NextResponse.redirect(new URL(getPortalPathForRole(roleKey), request.url));
    }
    if (pathname.startsWith("/projects") && roleKey === "client") {
      const rest = pathname.replace(/^\/projects/, "");
      return NextResponse.redirect(new URL(`/client/projects${rest}`, request.url));
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)"],
};

