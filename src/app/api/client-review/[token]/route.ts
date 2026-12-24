import { NextResponse } from "next/server";
import { getClientReviewBundle, submitClientReviewDecision } from "@/lib/data/client-review";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const result = await getClientReviewBundle(token);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result.bundle, {
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    },
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  try {
    const body = (await request.json()) as {
      decision?: "approved" | "revision_required";
      notes?: string;
    };
    if (body.decision !== "approved" && body.decision !== "revision_required") {
      return NextResponse.json({ error: "Valid decision required" }, { status: 400 });
    }
    const result = await submitClientReviewDecision(token, {
      decision: body.decision,
      notes: body.notes ?? "",
    });
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to submit decision" },
      { status: 400 }
    );
  }
}
