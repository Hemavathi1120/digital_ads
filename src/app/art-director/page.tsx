import { Suspense } from "react";
import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { ArtDirectorProjectsClient } from "@/components/art-director/ArtDirectorProjectsClient";

export default async function ArtDirectorPage(context: {
  searchParams?: Promise<{ view?: string }>;
}) {
  const { user } = await requirePortalUser(["art_director"]);
  const snapshot = await getWorkspaceSnapshot(user);
  const resolved = context.searchParams ? await context.searchParams : {};
  const initialView =
    resolved.view === "projects"
      ? "projects"
      : resolved.view === "users"
      ? "users"
      : "home";
  return (
    <Suspense fallback={null}>
      <ArtDirectorProjectsClient initial={snapshot} initialView={initialView} />
    </Suspense>
  );
}
