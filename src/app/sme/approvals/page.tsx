import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { SmeApprovalsClient } from "@/components/sme/SmeApprovalsClient";

export default async function SmeApprovalsPage() {
  const { user } = await requirePortalUser(["sme"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <SmeApprovalsClient initial={snapshot} />;
}

