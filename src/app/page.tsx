import { redirect } from "next/navigation";
import { getAuthenticatedSession } from "@/lib/auth/session";
import { getPortalPathForRole } from "@/lib/auth/guards";

export default async function RootPage() {
  const session = await getAuthenticatedSession();
  if (!session) {
    redirect("/login");
  }
  redirect(getPortalPathForRole(session.user.roleKey));
}
