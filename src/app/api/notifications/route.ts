import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { markNotificationsRead } from "@/lib/data/repository";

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

