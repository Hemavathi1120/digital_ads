import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { SmeClientsView } from "@/components/sme/SmeExtraViewsClient";

export default async function SmeClientsPage() {
  const { user } = await requirePortalUser(["sme"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <SmeClientsView initial={snapshot} />;
}

