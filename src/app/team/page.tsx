import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { TeamWorkspaceClient } from "@/components/team/TeamWorkspaceClient";

export default async function TeamPage() {
  const { user } = await requirePortalUser(["team_member"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <TeamWorkspaceClient initial={snapshot} />;
}

