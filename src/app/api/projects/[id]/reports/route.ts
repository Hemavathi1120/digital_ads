import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { createReportRecord } from "@/lib/data/repository";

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
      platform: string;
      metrics?: Record<string, string | number>;
      reportUrl?: string | null;
      summary?: string;
      isClientVisible?: boolean;
      workItemId?: string | null;
      departmentKey?: DepartmentKey | null;
    };
    if (!body.title?.trim() || !body.platform?.trim()) {
      return NextResponse.json({ error: "Title and platform are required" }, { status: 400 });
    }
    const report = await createReportRecord(id, auth.user, {
      title: body.title,
      platform: body.platform,
      metrics: body.metrics ?? {},
      reportUrl: body.reportUrl ?? null,
      summary: body.summary ?? "",
      isClientVisible: Boolean(body.isClientVisible),
      workItemId: body.workItemId ?? null,
      departmentKey: body.departmentKey ?? null,
    });
    return NextResponse.json({ report }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to publish report" },
      { status: 400 }
    );
  }
}

