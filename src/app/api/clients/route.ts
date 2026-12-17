import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { createClientRecord, updateClientRecord } from "@/lib/data/repository";
import { ClientFileRef } from "@/types/domain";

export async function POST(request: Request) {
  const auth = await requireApiUser(["art_director", "sme"]);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      businessName: string;
      contactPerson: string;
      email: string;
      phone?: string;
      address?: string;
      website?: string | null;
      logoUrl?: string | null;
      brandAssets?: ClientFileRef[];
      referenceFiles?: ClientFileRef[];
      requirements?: string;
      assignedMemberIds?: string[];
    };

    if (!body.businessName?.trim() || !body.contactPerson?.trim() || !body.email?.trim()) {
      return NextResponse.json(
        { error: "Business name, contact person, and email are required." },
        { status: 400 }
      );
    }

    const client = await createClientRecord(auth.user, {
      businessName: body.businessName,
      contactPerson: body.contactPerson,
      email: body.email,
      phone: body.phone ?? "",
      address: body.address ?? "",
      website: body.website ?? null,
      logoUrl: body.logoUrl ?? null,
      brandAssets: body.brandAssets ?? [],
      referenceFiles: body.referenceFiles ?? [],
      requirements: body.requirements ?? "",
      assignedMemberIds: body.assignedMemberIds ?? [],
    });

    return NextResponse.json({ client }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create client" },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireApiUser(["art_director", "sme"]);
  if (!auth.ok) return auth.response;
  try {
    const body = (await request.json()) as { id: string } & Record<string, unknown>;
    if (!body.id) {
      return NextResponse.json({ error: "Client id is required" }, { status: 400 });
    }
    const { id, ...rest } = body;
    const client = await updateClientRecord(auth.user, id, rest);
    return NextResponse.json({ client });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update client" },
      { status: 400 }
    );
  }
}

