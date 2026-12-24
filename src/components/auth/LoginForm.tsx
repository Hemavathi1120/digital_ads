"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Lock, Mail, ArrowRight, AlertCircle, Eye, EyeOff } from "lucide-react";
import { DataI2ILogo } from "@/components/brand/DataI2ILogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { notifyRouteHint } from "@/lib/navigation/routeTransitionStore";

interface LoginFormProps {
  previewMode: boolean;
  schemaMissing?: boolean;
}

export function LoginForm({ previewMode, schemaMissing = false }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { redirectTo?: string; error?: string };
      if (!res.ok || !data.redirectTo) {
        setError(data.error || "Unable to sign in. Please check your credentials.");
        setLoading(false);
        return;
      }
      notifyRouteHint({ kind: "curtain" });
      router.replace(data.redirectTo);
      router.refresh();
    } catch {
      setError("Network error while signing in.");
      setLoading(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 14, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
      className="w-full max-w-[420px] space-y-5"
    >
      <div className="relative overflow-hidden rounded-[28px] border border-white/70 bg-surface/88 p-7 shadow-[0_24px_60px_-15px_rgba(62,52,111,0.22)] ring-1 ring-inset ring-white/60 backdrop-blur-2xl dark:border-white/10 dark:bg-[#171324]/88 dark:ring-white/10 dark:shadow-black/65">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/90 to-transparent dark:via-white/25"
        />
        <div className="relative mb-6 h-32 overflow-hidden rounded-2xl border border-border/70 shadow-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/login-ambient.jpg"
            alt="DATAI2I Studio"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F0C18]/85 via-[#15121F]/30 to-transparent" />
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-[#15121F]/75 px-3 py-1 text-[10px] font-semibold tracking-wide text-white/95 backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-[#D5FA73] shadow-[0_0_8px_#D5FA73]" />
            DATAI2I · Studio Portal Access
          </span>
        </div>
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.06 }}
          className="relative mb-6 flex flex-col items-start gap-3"
        >
          <DataI2ILogo />
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
              Sign in to DATAI2I
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Enter your invited credentials to open your workspace.
            </p>
          </div>
        </motion.div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="login-email" className="text-xs font-medium text-foreground">
              Work Email
            </label>
            <div className="group relative">
              <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-muted-foreground transition-colors group-focus-within:text-[#592CE5] dark:group-focus-within:text-[#EADFFF]" />
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 pl-10"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="login-password" className="text-xs font-medium text-foreground">
              Password
            </label>
            <div className="group relative">
              <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-muted-foreground transition-colors group-focus-within:text-[#592CE5] dark:group-focus-within:text-[#EADFFF]" />
              <Input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-10 pl-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-2.5 rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-300/60 bg-rose-50 px-3 py-2.5 text-xs text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <Button type="submit" disabled={loading} className="h-11 w-full justify-between rounded-xl px-4">
            <span>{loading ? "Signing in..." : "Sign In"}</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
      </div>

      {schemaMissing && (
        <div className="rounded-2xl border border-amber-300/70 bg-amber-50/90 p-4 text-xs text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/35 dark:text-amber-100">
          <p className="font-semibold">
            Supabase Connected — Database Setup Required
          </p>
          <p className="mt-1 text-[11px] leading-relaxed opacity-90">
            Your Supabase project is connected, but the schema tables have not been created yet.
            Run <code>supabase/ALL_IN_ONE_SETUP.sql</code> in the Supabase SQL Editor, then run{" "}
            <code>node scripts/seed-supabase.mjs</code> to create your initial Art Director and
            Team Member accounts.
          </p>
        </div>
      )}

      {previewMode && (
        <div className="rounded-2xl border border-amber-300/70 bg-amber-50/90 p-4 text-xs text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/35 dark:text-amber-100">
          <p className="font-semibold">
            Configuration Blocker: Development Preview Mode Active
          </p>
          <p className="mt-1 text-[11px] leading-relaxed opacity-90">
            <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
            are not configured in <code>.env.local</code>. Authentication &amp; role isolation run
            against the local preview store until Supabase credentials are provided.
          </p>
          <div className="mt-2.5 grid grid-cols-1 gap-1 rounded-xl bg-white/70 p-2.5 font-mono text-[11px] dark:bg-[#15121F]/60">
            <div>Art Director: director@gmail.com</div>
            <div>Team (Content): arjun@datai2i.com</div>
            <div>Team (Web Dev): meera@datai2i.com</div>
            <div>Team (Marketing): kabir@datai2i.com</div>
          </div>
        </div>
      )}
    </motion.div>
  );
}

