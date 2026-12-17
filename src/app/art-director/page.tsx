import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { ArtDirectorDashboardClient } from "@/components/art-director/ArtDirectorDashboardClient";

export default async function ArtDirectorPage() {
  const { user } = await requirePortalUser(["art_director"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <ArtDirectorDashboardClient initial={snapshot} />;
}

