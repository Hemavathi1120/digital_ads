import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { RoleAssignmentClient } from "@/components/art-director/RoleAssignmentClient";

export default async function ArtDirectorUsersPage() {
  const { user } = await requirePortalUser(["art_director"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <RoleAssignmentClient initial={snapshot} />;
}

