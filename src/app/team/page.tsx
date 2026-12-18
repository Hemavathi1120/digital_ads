import { Suspense } from "react";
import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { TeamProjectsClient } from "@/components/team/TeamProjectsClient";

export default async function TeamPage(context: {
  searchParams?: Promise<{ view?: string; tab?: string }>;
}) {
  const { user } = await requirePortalUser(["team_member"]);
  const snapshot = await getWorkspaceSnapshot(user);
  const resolved = context.searchParams ? await context.searchParams : {};
  const initialTab =
    resolved.tab === "my" || resolved.view === "assigned" ? "my" : "all";
  return (
    <Suspense fallback={null}>
      <TeamProjectsClient initial={snapshot} initialTab={initialTab} />
    </Suspense>
  );
}
