import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { smeDeleteUser, smeInviteUser, smeRevokeInvitation, smeUpdateUser } from "@/lib/data/repository";
import { DepartmentKey, RoleKey } from "@/types/domain";

export async function POST(request: Request) {
  const auth = await requireApiUser(["art_director"]);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      email: string;
      fullName: string;
      avatarUrl?: string | null;
      roleKey: RoleKey;
      departmentKey?: DepartmentKey | null;
      departmentKeys?: DepartmentKey[];
      clientId?: string | null;
      clientIds?: string[];
      provisionImmediately?: boolean;
      initialPassword?: string;
    };
    if (!body.email?.trim() || !body.fullName?.trim() || !body.roleKey) {
      return NextResponse.json(
        { error: "Email, full name, and role are required." },
        { status: 400 }
      );
    }

    const result = await smeInviteUser(auth.user, {
      email: body.email,
      fullName: body.fullName,
      avatarUrl: body.avatarUrl ?? null,
      roleKey: body.roleKey,
      departmentKey: body.departmentKey ?? null,
      departmentKeys: body.departmentKeys ?? [],
      clientId: body.clientId ?? null,
      clientIds: body.clientIds ?? [],
      provisionImmediately: Boolean(body.provisionImmediately),
      initialPassword: body.initialPassword,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to invite user" },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireApiUser(["art_director"]);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      userId: string;
      avatarUrl?: string | null;
      roleKey?: RoleKey;
      departmentKey?: DepartmentKey | null;
      departmentKeys?: DepartmentKey[];
      isApproved?: boolean;
      isActive?: boolean;
      clientIds?: string[];
      newPassword?: string;
    };
    if (!body.userId) {
      return NextResponse.json({ error: "User id is required" }, { status: 400 });
    }
    const profile = await smeUpdateUser(auth.user, body.userId, body);
    return NextResponse.json({ profile });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update user" },
      { status: 400 }
    );
  }
}

export async function DELETE(request: Request) {
  const auth = await requireApiUser(["art_director"]);
  if (!auth.ok) return auth.response;
  const { searchParams } = new URL(request.url);
  const invitationId = searchParams.get("invitationId");
  const userId = searchParams.get("userId");

  if (!invitationId && !userId) {
    return NextResponse.json({ error: "userId or invitationId is required" }, { status: 400 });
  }
  try {
    if (userId) {
      await smeDeleteUser(auth.user, userId);
      return NextResponse.json({ ok: true });
    }
    await smeRevokeInvitation(auth.user, invitationId!);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to complete deletion" },
      { status: 400 }
    );
  }
}

