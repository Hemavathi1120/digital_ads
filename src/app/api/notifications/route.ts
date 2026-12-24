import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { getNotificationsForUser, markNotificationsRead } from "@/lib/data/repository";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  try {
    const notifications = await getNotificationsForUser(auth.user);
    return NextResponse.json(
      { notifications },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load notifications" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  try {
    const body = (await request.json().catch(() => ({}))) as { notificationId?: string };
    await markNotificationsRead(auth.user.id, body.notificationId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update notifications" },
      { status: 500 }
    );
  }
}

