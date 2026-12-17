import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { SmeReportsView } from "@/components/sme/SmeExtraViewsClient";

export default async function SmeReportsPage() {
  const { user } = await requirePortalUser(["sme"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <SmeReportsView initial={snapshot} />;
}

