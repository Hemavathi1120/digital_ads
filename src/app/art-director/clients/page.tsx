import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { ArtDirectorClientsClient } from "@/components/art-director/ArtDirectorClientsClient";

export default async function ArtDirectorClientsPage() {
  const { user } = await requirePortalUser(["art_director"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <ArtDirectorClientsClient initial={snapshot} />;
}

