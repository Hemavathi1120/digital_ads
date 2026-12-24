import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import {
  addCommentRecord,
  deleteCommentRecord,
  updateCommentRecord,
} from "@/lib/data/repository";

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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as { commentId?: string; body?: string };
    if (!body.commentId || !body.body?.trim()) {
      return NextResponse.json(
        { error: "commentId and non-empty message body are required" },
        { status: 400 }
      );
    }
    const comment = await updateCommentRecord(id, body.commentId, auth.user, body.body);
    return NextResponse.json({ comment });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update message";
    const status = msg.includes("Forbidden") || msg.includes("own messages") ? 403 : msg.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as { commentId?: string };
    if (!body.commentId) {
      return NextResponse.json({ error: "commentId is required" }, { status: 400 });
    }
    const result = await deleteCommentRecord(id, body.commentId, auth.user);
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to delete message";
    const status = msg.includes("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

