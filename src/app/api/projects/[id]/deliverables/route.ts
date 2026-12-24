import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { deleteDeliverableRecord, submitDeliverableVersion } from "@/lib/data/repository";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as {
      deliverableId?: string | null;
      workItemId?: string | null;
      title: string;
      description?: string;
      fileUrl?: string | null;
      externalUrl?: string | null;
      notes?: string;
      isDraft?: boolean;
    };
    if (!body.title?.trim() && !body.deliverableId) {
      return NextResponse.json({ error: "Deliverable title is required" }, { status: 400 });
    }
    const deliverable = await submitDeliverableVersion(id, auth.user, {
      deliverableId: body.deliverableId ?? null,
      workItemId: body.workItemId ?? null,
      title: body.title ?? "",
      description: body.description ?? "",
      fileUrl: body.fileUrl ?? null,
      externalUrl: body.externalUrl ?? null,
      notes: body.notes ?? "",
      isDraft: Boolean(body.isDraft),
    });
    return NextResponse.json({ deliverable }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to submit deliverable" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const { searchParams } = new URL(request.url);
    let deliverableId = searchParams.get("deliverableId");
    if (!deliverableId) {
      const body = (await request.json().catch(() => ({}))) as { deliverableId?: string };
      deliverableId = body.deliverableId ?? null;
    }
    if (!deliverableId) {
      return NextResponse.json({ error: "deliverableId is required" }, { status: 400 });
    }
    const result = await deleteDeliverableRecord(id, deliverableId, auth.user);
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to delete deliverable";
    const status = msg.toLowerCase().includes("forbidden") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

