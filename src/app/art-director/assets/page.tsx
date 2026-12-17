import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { ArtDirectorAssetsView } from "@/components/art-director/ArtDirectorExtraClient";

export default async function ArtDirectorAssetsPage() {
  const { user } = await requirePortalUser(["art_director"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <ArtDirectorAssetsView initial={snapshot} />;
}

