import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { ArtDirectorTeamView } from "@/components/art-director/ArtDirectorExtraClient";

export default async function ArtDirectorTeamPage() {
  const { user } = await requirePortalUser(["art_director"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <ArtDirectorTeamView initial={snapshot} />;
}

