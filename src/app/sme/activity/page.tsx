import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { SmeActivityView } from "@/components/sme/SmeExtraViewsClient";

export default async function SmeActivityPage() {
  const { user } = await requirePortalUser(["sme"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <SmeActivityView initial={snapshot} />;
}

