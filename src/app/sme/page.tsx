import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { SmeDashboardClient } from "@/components/sme/SmeDashboardClient";

export default async function SmePage() {
  const { user } = await requirePortalUser(["sme"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <SmeDashboardClient initial={snapshot} />;
}

