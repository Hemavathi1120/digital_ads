import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { SmeUsersClient } from "@/components/sme/SmeUsersClient";

export default async function SmeUsersPage() {
  const { user } = await requirePortalUser(["sme"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <SmeUsersClient initial={snapshot} />;
}

