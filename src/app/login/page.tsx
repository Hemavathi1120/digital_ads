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
      const { error: wiErr } = await admin.from("work_items").select("id").limit(1);
      if ((error && error.code === "PGRST205") || (wiErr && wiErr.code === "PGRST205")) {
        schemaMissing = true;
      }
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#f8f7fc] via-[#f1ecfb] to-[#e9e2fa] px-4 py-10 dark:from-[#15121F] dark:via-[#1B162C] dark:to-[#24182D]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/login-ambient.jpg"
        alt=""
        aria-hidden
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-15 blur-xs dark:opacity-30"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_24%_22%,rgba(89,44,229,0.16),transparent_46%),radial-gradient(circle_at_78%_78%,rgba(62,52,111,0.18),transparent_44%)] dark:bg-[radial-gradient(circle_at_24%_22%,rgba(89,44,229,0.32),transparent_48%),radial-gradient(circle_at_78%_78%,rgba(213,250,115,0.06),transparent_42%)]"
      />
      <div className="relative z-10 flex w-full justify-center">
        <LoginForm previewMode={!supabaseReady} schemaMissing={schemaMissing} />
      </div>
    </main>
  );
}

