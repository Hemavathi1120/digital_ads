import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { createProjectRecord } from "@/lib/data/repository";
import { DepartmentKey, ProjectPriority } from "@/types/domain";

export async function POST(request: Request) {
  const auth = await requireApiUser(["art_director"]);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      clientId: string;
      title: string;
      description?: string;
      requirements?: string;
      priority?: ProjectPriority;
      deadline?: string | null;
      serviceIds?: string[];
      ownerId?: string | null;
      preferredDepartments?: DepartmentKey[];
    };

    if (!body.clientId || !body.title?.trim()) {
      return NextResponse.json(
        { error: "Client and project title are required." },
        { status: 400 }
      );
    }

    const project = await createProjectRecord(auth.user, {
      clientId: body.clientId,
      title: body.title,
      description: body.description ?? "",
      requirements: body.requirements ?? "",
      priority: body.priority ?? "medium",
      deadline: body.deadline || null,
      serviceIds: body.serviceIds ?? [],
      ownerId: body.ownerId ?? null,
      preferredDepartments: body.preferredDepartments ?? [],
    });

    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create project" },
      { status: 400 }
    );
  }
}

