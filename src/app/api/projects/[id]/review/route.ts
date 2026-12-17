import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { reviewDeliverable } from "@/lib/data/repository";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "sme"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as {
      deliverableId: string;
      decision: "approved" | "revision_required";
      feedback?: string;
    };
    if (!body.deliverableId || !body.decision) {
      return NextResponse.json({ error: "Deliverable and decision are required" }, { status: 400 });
    }
    const result = await reviewDeliverable(id, auth.user, {
      deliverableId: body.deliverableId,
      decision: body.decision,
      feedback: body.feedback ?? "",
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Review action failed" },
      { status: 400 }
    );
  }
}

