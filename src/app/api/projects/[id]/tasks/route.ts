import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { createTaskRecord, updateTaskStatus } from "@/lib/data/repository";
import { TaskStatus } from "@/types/domain";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as {
      title: string;
      description?: string;
      workItemId?: string | null;
      assignedTo?: string | null;
      dueDate?: string | null;
    };
    if (!body.title?.trim()) {
      return NextResponse.json({ error: "Task title is required" }, { status: 400 });
    }
    const task = await createTaskRecord(id, auth.user, {
      title: body.title,
      description: body.description ?? "",
      workItemId: body.workItemId ?? null,
      assignedTo: body.assignedTo ?? null,
      dueDate: body.dueDate ?? null,
    });
    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create task" },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  try {
    const body = (await request.json()) as { taskId: string; status: TaskStatus };
    const task = await updateTaskStatus(body.taskId, auth.user, body.status);
    return NextResponse.json({ task });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update task" },
      { status: 400 }
    );
  }
}

