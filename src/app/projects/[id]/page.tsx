import { notFound, redirect } from "next/navigation";
import { requirePortalUser } from "@/lib/auth/guards";
import { getProjectDetail, getWorkspaceSnapshot } from "@/lib/data/repository";
import { ProjectWorkspaceClient } from "@/components/projects/ProjectWorkspaceClient";

export default async function UniversalProjectPage(context: {
  params: Promise<{ id: string }>;
}) {
  const { user, mode } = await requirePortalUser(["sme", "art_director", "team_member", "client"]);
  const { id } = await context.params;

  if (user.roleKey === "client") {
    redirect(`/client/projects/${id}`);
  }

  const [detail, snapshot] = await Promise.all([
    getProjectDetail(id, user),
    getWorkspaceSnapshot(user),
  ]);

  if (!detail) {
    notFound();
  }

  return (
    <ProjectWorkspaceClient
      initialDetail={detail}
      currentUser={user}
      profiles={snapshot.profiles}
      notifications={snapshot.notifications}
      mode={mode}
    />
  );
}

