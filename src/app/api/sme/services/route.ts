import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { smeManageService } from "@/lib/data/repository";
import { DepartmentKey } from "@/types/domain";

export async function POST(request: Request) {
  const auth = await requireApiUser(["art_director"]);
  if (!auth.ok) return auth.response;
  try {
    const body = (await request.json()) as {
      departmentKey: DepartmentKey;
      name: string;
      description?: string;
      isEnabled?: boolean;
    };
    if (!body.departmentKey || !body.name?.trim()) {
      return NextResponse.json({ error: "Department and service name are required" }, { status: 400 });
    }
    const service = await smeManageService(auth.user, "create", {
      departmentKey: body.departmentKey,
      name: body.name,
      description: body.description ?? "",
      isEnabled: body.isEnabled ?? true,
    });
    return NextResponse.json({ service }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create service" },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireApiUser(["art_director"]);
  if (!auth.ok) return auth.response;
  try {
    const body = (await request.json()) as {
      id: string;
      departmentKey: DepartmentKey;
      name: string;
      description: string;
      isEnabled?: boolean;
    };
    if (!body.id) {
      return NextResponse.json({ error: "Service id is required" }, { status: 400 });
    }
    const service = await smeManageService(auth.user, "update", body);
    return NextResponse.json({ service });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update service" },
      { status: 400 }
    );
  }
}

