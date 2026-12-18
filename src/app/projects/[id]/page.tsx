import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requirePortalUser } from "@/lib/auth/guards";
import { getProjectDetail, getWorkspaceSnapshot } from "@/lib/data/repository";
import { ProjectWorkspaceClient } from "@/components/projects/ProjectWorkspaceClient";

export default async function UniversalProjectPage(context: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ tab?: string; workItemId?: string }>;
}) {
  const { user, mode } = await requirePortalUser(["art_director", "team_member"]);
  const { id } = await context.params;
  const resolvedSearch = context.searchParams ? await context.searchParams : {};

  const [detail, snapshot] = await Promise.all([
    getProjectDetail(id, user),
    getWorkspaceSnapshot(user),
  ]);

  if (!detail) {
    notFound();
  }

  return (
    <Suspense fallback={null}>
      <ProjectWorkspaceClient
        initialDetail={detail}
        currentUser={user}
        profiles={snapshot.profiles}
        services={snapshot.services}
        notifications={snapshot.notifications}
        mode={mode}
        initialTab={resolvedSearch.tab}
        initialWorkItemId={resolvedSearch.workItemId}
      />
    </Suspense>
  );
}
