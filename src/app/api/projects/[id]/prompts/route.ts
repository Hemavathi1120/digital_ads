import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { createPromptRecord } from "@/lib/data/repository";

import { DepartmentKey } from "@/types/domain";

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
      promptText: string;
      aiTool: string;
      model?: string;
      settings?: Record<string, string | number | boolean>;
      outputSummary?: string;
      outputUrl?: string | null;
      workItemId?: string | null;
      departmentKey?: DepartmentKey | null;
    };
    if (!body.title?.trim() || !body.promptText?.trim()) {
      return NextResponse.json({ error: "Title and prompt text are required" }, { status: 400 });
    }
    const prompt = await createPromptRecord(id, auth.user, {
      title: body.title,
      promptText: body.promptText,
      aiTool: body.aiTool || "Gemini",
      model: body.model ?? "",
      settings: body.settings ?? {},
      outputSummary: body.outputSummary ?? "",
      outputUrl: body.outputUrl ?? null,
      workItemId: body.workItemId ?? null,
      departmentKey: body.departmentKey ?? null,
    });
    return NextResponse.json({ prompt }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to log prompt" },
      { status: 400 }
    );
  }
}

