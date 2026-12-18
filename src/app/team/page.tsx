import { Suspense } from "react";
import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { TeamProjectsClient } from "@/components/team/TeamProjectsClient";

export default async function TeamPage(context: {
  searchParams?: Promise<{ view?: string }>;
}) {
  const { user } = await requirePortalUser(["team_member"]);
  const snapshot = await getWorkspaceSnapshot(user);
  const resolved = context.searchParams ? await context.searchParams : {};
  const initialView =
    resolved.view === "assigned"
      ? "assigned"
      : resolved.view === "all" || resolved.view === "projects"
      ? "all"
      : "home";
  return (
    <Suspense fallback={null}>
      <TeamProjectsClient initial={snapshot} initialView={initialView} />
    </Suspense>
  );
}
