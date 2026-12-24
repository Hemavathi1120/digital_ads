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
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-4 text-center text-foreground">
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(89,44,229,0.10),transparent_44%),radial-gradient(circle_at_85%_85%,rgba(213,250,115,0.08),transparent_40%)]"
        />
        <div className="relative z-10 flex flex-col items-center">
          <DataI2ILogo />
          <div className="mt-6 max-w-md rounded-[26px] border border-[#592CE5]/20 bg-surface/92 p-7 shadow-xl backdrop-blur-2xl dark:border-[#EADFFF]/15 dark:bg-[#171324]/92">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#592CE5] dark:text-[#D5FA73]">
              Client Screening Room
            </p>
            <h1 className="mt-1.5 font-heading text-xl font-extrabold text-foreground">
              Review Link Unavailable
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              {result.error}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return <ClientReviewPortal token={token} initialBundle={result.bundle} />;
}
