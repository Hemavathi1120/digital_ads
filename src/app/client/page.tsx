import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { ClientPortalClient } from "@/components/client/ClientPortalClient";

export default async function ClientPage() {
  const { user } = await requirePortalUser(["client"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <ClientPortalClient initial={snapshot} />;
}

