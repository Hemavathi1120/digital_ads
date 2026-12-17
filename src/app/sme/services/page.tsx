import { requirePortalUser } from "@/lib/auth/guards";
import { getWorkspaceSnapshot } from "@/lib/data/repository";
import { SmeServicesClient } from "@/components/sme/SmeServicesClient";

export default async function SmeServicesPage() {
  const { user } = await requirePortalUser(["sme"]);
  const snapshot = await getWorkspaceSnapshot(user);
  return <SmeServicesClient initial={snapshot} />;
}

