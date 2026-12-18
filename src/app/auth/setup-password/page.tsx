"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DataI2ILogo } from "@/components/brand/DataI2ILogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lock, User, CheckCircle2, AlertCircle } from "lucide-react";

function SetupPasswordInner() {
  const router = useRouter();
  const params = useSearchParams();
  const initialToken = params.get("token") ?? "";
  const [token, setToken] = useState(initialToken);
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/setup-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, fullName: fullName || undefined }),
      });
      const data = (await res.json()) as { redirectTo?: string; error?: string };
      if (!res.ok || !data.redirectTo) {
        setError(data.error || "Could not complete invitation setup.");
        setLoading(false);
        return;
      }
      router.replace(data.redirectTo);
      router.refresh();
    } catch {
      setError("Network error while activating account.");
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-[420px] rounded-3xl border border-border bg-surface p-8 shadow-xl">
      <div className="mb-6 space-y-3">
        <DataI2ILogo />
        <div>
          <h1 className="font-display text-xl font-bold">Activate Your DATAI2I Account</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Establish your password using the invitation link issued by your Art Director administrator.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1">
          <label className="text-xs font-medium">Invitation Token</label>
          <Input
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Paste invitation token"
            required
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">Confirm Display Name (Optional)</label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              className="pl-9"
            />
          </div>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">New Password</label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="pl-9"
              required
            />
          </div>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">Confirm Password</label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Repeat password"
              className="pl-9"
              required
            />
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-300/60 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <Button type="submit" disabled={loading} className="w-full">
          <CheckCircle2 className="h-4 w-4" />
          <span>{loading ? "Activating..." : "Set Password & Enter Portal"}</span>
        </Button>
      </form>
    </div>
  );
}

export default function SetupPasswordPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <Suspense fallback={<div className="text-sm text-muted-foreground">Loading...</div>}>
        <SetupPasswordInner />
      </Suspense>
    </main>
  );
}

