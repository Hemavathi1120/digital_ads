import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatRelativeTime(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return "—";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "—";
  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: date.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
  });
}

export function formatDate(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return "—";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDateTime(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return "—";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function getInitials(name: string | null | undefined): string {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function toDateInputValue(dateInput: string | null | undefined): string {
  if (!dateInput) return "";
  const match = String(dateInput).match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export interface DeadlineMeta {
  dateText: string;
  label: string;
  shortLabel: string;
  diffDays: number;
  tone: "danger" | "amber" | "indigo" | "lime";
  isUrgent: boolean;
  urgencyRank: number;
}

export function getDeadlineMeta(
  dateInput: string | null | undefined,
  isCompleted = false
): DeadlineMeta | null {
  const ymd = toDateInputValue(dateInput);
  if (!ymd) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  if (Number.isNaN(target.getTime())) return null;

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  const dateText = target.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: y !== now.getFullYear() ? "numeric" : undefined,
  });

  if (isCompleted) {
    return {
      dateText,
      label: `Due ${dateText}`,
      shortLabel: dateText,
      diffDays,
      tone: "lime",
      isUrgent: false,
      urgencyRank: 100_000 + diffDays,
    };
  }
  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      dateText,
      label: `Overdue ${overdueDays}d · ${dateText}`,
      shortLabel: `Overdue · ${dateText}`,
      diffDays,
      tone: "danger",
      isUrgent: true,
      urgencyRank: diffDays,
    };
  }
  if (diffDays === 0) {
    return {
      dateText,
      label: `Due Today · ${dateText}`,
      shortLabel: `Due Today`,
      diffDays: 0,
      tone: "danger",
      isUrgent: true,
      urgencyRank: 0,
    };
  }
  if (diffDays === 1) {
    return {
      dateText,
      label: `Due Tomorrow · ${dateText}`,
      shortLabel: `Tomorrow · ${dateText}`,
      diffDays: 1,
      tone: "amber",
      isUrgent: true,
      urgencyRank: 1,
    };
  }
  if (diffDays <= 3) {
    return {
      dateText,
      label: `Due ${dateText} · ${diffDays}d left`,
      shortLabel: `${diffDays}d left · ${dateText}`,
      diffDays,
      tone: "amber",
      isUrgent: true,
      urgencyRank: diffDays,
    };
  }
  return {
    dateText,
    label: `Due ${dateText} · ${diffDays}d left`,
    shortLabel: `Due ${dateText}`,
    diffDays,
    tone: "indigo",
    isUrgent: false,
    urgencyRank: diffDays,
  };
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback on plain HTTP origins
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.left = "-9999px";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function generateClientId(): string {
  if (typeof globalThis.crypto !== "undefined") {
    if (typeof globalThis.crypto.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
    if (typeof globalThis.crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function isImageMediaUrl(url: string | null | undefined, mime?: string | null): boolean {
  if (mime?.startsWith("image/")) return true;
  if (!url) return false;
  if (url.startsWith("data:image/") || url.startsWith("blob:")) return true;
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    decoded = url;
  }
  return /\.(png|jpe?g|webp|gif|svg|avif|bmp|jfif|heic)(\?|$|&)/i.test(decoded);
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(val >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

