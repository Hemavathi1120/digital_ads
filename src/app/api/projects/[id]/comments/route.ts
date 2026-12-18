import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { addCommentRecord } from "@/lib/data/repository";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as {
      body: string;
      isInternal?: boolean;
      deliverableId?: string | null;
      workItemId?: string | null;
    };
    if (!body.body?.trim()) {
      return NextResponse.json({ error: "Comment cannot be empty" }, { status: 400 });
    }
    const comment = await addCommentRecord(id, auth.user, {
      body: body.body,
      isInternal: Boolean(body.isInternal),
      deliverableId: body.deliverableId ?? null,
      workItemId: body.workItemId ?? null,
    });
    return NextResponse.json({ comment }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to post comment" },
      { status: 400 }
    );
  }
}

