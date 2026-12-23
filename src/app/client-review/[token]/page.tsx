import React from "react";
import { DataI2ILogo } from "@/components/brand/DataI2ILogo";
import { ClientReviewPortal } from "@/components/client/ClientReviewPortal";
import { getClientReviewBundle } from "@/lib/data/client-review";

export const dynamic = "force-dynamic";

export default async function ClientReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const result = await getClientReviewBundle(token);

  if ("error" in result) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center text-foreground">
        <DataI2ILogo />
        <div className="mt-6 max-w-md rounded-3xl border border-border bg-surface p-6 shadow-sm">
          <h1 className="font-heading text-lg font-bold">Review Link Unavailable</h1>
          <p className="mt-2 text-xs text-muted-foreground">{result.error}</p>
        </div>
      </div>
    );
  }

  return <ClientReviewPortal token={token} initialBundle={result.bundle} />;
}
