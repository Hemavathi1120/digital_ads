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

