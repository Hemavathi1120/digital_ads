import { notFound } from "next/navigation";
import { requirePortalUser } from "@/lib/auth/guards";
import { getProjectDetail, getWorkspaceSnapshot } from "@/lib/data/repository";
import { ClientProjectDetailClient } from "@/components/client/ClientProjectDetailClient";

export default async function ClientProjectDetailPage(context: {
  params: Promise<{ id: string }>;
}) {
  const { user, mode } = await requirePortalUser(["client"]);
  const { id } = await context.params;

  const [detail, snapshot] = await Promise.all([
    getProjectDetail(id, user),
    getWorkspaceSnapshot(user),
  ]);

  if (!detail) {
    notFound();
  }

  return (
    <ClientProjectDetailClient
      initialDetail={detail}
      currentUser={user}
      notifications={snapshot.notifications}
      mode={mode}
    />
  );
}

