import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { ArtDirectorReviewsClient } from "@/components/art-director/ArtDirectorReviewsClient";

export default async function ArtDirectorReviewsPage() {
  const { user } = await requirePortalUser(["art_director"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <ArtDirectorReviewsClient initial={snapshot} />;
}

