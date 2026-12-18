import Link from "next/link";
import { DataI2ILogo } from "@/components/brand/DataI2ILogo";

export default function NotFoundPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(89,44,229,0.14),transparent_45%),radial-gradient(circle_at_80%_80%,rgba(213,250,115,0.08),transparent_40%)]"
      />
      <div className="relative z-10 w-full max-w-md rounded-3xl border border-border bg-surface/90 p-8 text-center shadow-xl backdrop-blur-xl space-y-5">
        <div className="flex justify-center">
          <DataI2ILogo />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            404 · Page Not Found
          </p>
          <h1 className="font-heading text-2xl font-bold text-foreground">
            This tile isn&apos;t available
          </h1>
          <p className="text-xs text-muted-foreground">
            The requested workspace or project could not be found or is no longer active.
          </p>
        </div>
        <div className="pt-1">
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-full bg-[#3E346F] px-5 py-2.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
          >
            Return to Workspace
          </Link>
        </div>
      </div>
    </main>
  );
}

