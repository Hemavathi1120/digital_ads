import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { clientApproveDeliverable } from "@/lib/data/repository";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["client"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as {
      deliverableId: string;
      decision: "approved" | "revision_required";
      notes?: string;
    };
    if (!body.deliverableId || !body.decision) {
      return NextResponse.json({ error: "Deliverable and decision are required" }, { status: 400 });
    }
    const result = await clientApproveDeliverable(id, auth.user, {
      deliverableId: body.deliverableId,
      decision: body.decision,
      notes: body.notes ?? "",
    });
    return NextResponse.json({ deliverable: result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Client decision failed" },
      { status: 400 }
    );
  }
}

