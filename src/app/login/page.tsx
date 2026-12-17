import { redirect } from "next/navigation";
import { getAuthenticatedSession } from "@/lib/auth/session";
import { getPortalPathForRole } from "@/lib/auth/guards";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { LoginForm } from "@/components/auth/LoginForm";

export default async function LoginPage() {
  const session = await getAuthenticatedSession();
  if (session) {
    redirect(getPortalPathForRole(session.user.roleKey));
  }

  const supabaseReady = isSupabaseConfigured();
  let schemaMissing = false;

  if (supabaseReady) {
    const admin = createSupabaseAdminClient();
    if (admin) {
      const { error } = await admin.from("profiles").select("id").limit(1);
      if (error && error.code === "PGRST205") {
        schemaMissing = true;
      }
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(62,52,111,0.16),transparent_45%),radial-gradient(circle_at_80%_80%,rgba(213,250,115,0.14),transparent_42%)] dark:bg-[radial-gradient(circle_at_20%_20%,rgba(85,73,133,0.32),transparent_45%),radial-gradient(circle_at_80%_80%,rgba(213,250,115,0.08),transparent_40%)]"
      />
      <div className="relative z-10 flex w-full justify-center">
        <LoginForm previewMode={!supabaseReady} schemaMissing={schemaMissing} />
      </div>
    </main>
  );
}

