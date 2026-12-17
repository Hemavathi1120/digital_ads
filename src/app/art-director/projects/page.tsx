import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { ArtDirectorProjectsClient } from "@/components/art-director/ArtDirectorProjectsClient";

export default async function ArtDirectorProjectsPage() {
  const { user } = await requirePortalUser(["art_director"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <ArtDirectorProjectsClient initial={snapshot} />;
}

