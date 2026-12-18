import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { createRepeatCampaignRecord } from "@/lib/data/repository";
import {
  ClientPublicationStatus,
  DepartmentKey,
  ProjectPriority,
  RepeatReusedContext,
} from "@/types/domain";

export async function POST(request: Request) {
  const auth = await requireApiUser(["art_director"]);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      clientId: string;
      sourceProjectId?: string | null;
      title?: string;
      requirements: string;
      additionalInstructions?: string;
      priority?: ProjectPriority;
      deadline?: string | null;
      publicationStatus?: ClientPublicationStatus;
      reusedContext?: RepeatReusedContext;
      preferredDepartments?: DepartmentKey[];
    };

    if (!body.clientId || !body.requirements?.trim()) {
      return NextResponse.json(
        { error: "Existing client and new product requirements are required." },
        { status: 400 }
      );
    }

    const project = await createRepeatCampaignRecord(auth.user, {
      clientId: body.clientId,
      sourceProjectId: body.sourceProjectId || null,
      title: body.title?.trim() || "",
      requirements: body.requirements,
      additionalInstructions: body.additionalInstructions ?? "",
      priority: body.priority ?? "medium",
      deadline: body.deadline ?? null,
      publicationStatus: body.publicationStatus ?? "draft",
      reusedContext: body.reusedContext ?? {},
      preferredDepartments: body.preferredDepartments ?? [],
    });

    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create repeat campaign" },
      { status: 400 }
    );
  }
}

