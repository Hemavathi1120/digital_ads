import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { forwardDeliverableToClient } from "@/lib/data/repository";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["sme"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as { deliverableId: string; notes?: string };
    if (!body.deliverableId) {
      return NextResponse.json({ error: "Deliverable id is required" }, { status: 400 });
    }
    const result = await forwardDeliverableToClient(id, auth.user, body);
    return NextResponse.json({ deliverable: result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Forwarding failed" },
      { status: 400 }
    );
  }
}

