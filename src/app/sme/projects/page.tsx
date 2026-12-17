import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { SmeProjectsView } from "@/components/sme/SmeExtraViewsClient";

export default async function SmeProjectsPage() {
  const { user } = await requirePortalUser(["sme"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <SmeProjectsView initial={snapshot} />;
}

