import fs from "node:fs";
import path from "node:path";
import { emitLiveChange } from "@/lib/realtime/live-bus";
import { createInitialSeedState, PreviewDatabaseState } from "./seed-data";

const globalForPreview = globalThis as unknown as {
  __datai2iPreviewDb?: PreviewDatabaseState;
  __datai2iListeners?: Set<(event: { type: string; ts: number }) => void>;
};

const STORE_FILE = path.join(process.cwd(), ".next", "datai2i-preview-db.json");

function loadFromDisk(): PreviewDatabaseState | null {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf8");
      const parsed = JSON.parse(raw) as PreviewDatabaseState;
      if (parsed && Array.isArray(parsed.profiles) && Array.isArray(parsed.projects)) {
        return parsed;
      }
    }
  } catch {
    // Ignore disk read failure in read-only environments
  }
  return null;
}

export function persistPreviewDb(state: PreviewDatabaseState): void {
  try {
    const dir = path.dirname(STORE_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(state), "utf8");
  } catch {
    // Ignore disk write failure on read-only filesystems
  }
}

export function getPreviewDb(): PreviewDatabaseState {
  if (!globalForPreview.__datai2iPreviewDb) {
    globalForPreview.__datai2iPreviewDb = loadFromDisk() ?? createInitialSeedState();
    persistPreviewDb(globalForPreview.__datai2iPreviewDb);
  }
  return globalForPreview.__datai2iPreviewDb;
}

export function resetPreviewDb(): PreviewDatabaseState {
  const fresh = createInitialSeedState();
  globalForPreview.__datai2iPreviewDb = fresh;
  persistPreviewDb(fresh);
  emitPreviewChange("reset");
  return fresh;
}

export function subscribePreviewChanges(
  listener: (event: { type: string; ts: number }) => void
): () => void {
  if (!globalForPreview.__datai2iListeners) {
    globalForPreview.__datai2iListeners = new Set();
  }
  globalForPreview.__datai2iListeners.add(listener);
  return () => {
    globalForPreview.__datai2iListeners?.delete(listener);
  };
}

export function emitPreviewChange(type: string, projectId?: string | null): void {
  persistPreviewDb(getPreviewDb());
  emitLiveChange(type, projectId);
  const listeners = globalForPreview.__datai2iListeners;
  if (!listeners) return;
  const payload = { type, ts: Date.now() };
  for (const listener of listeners) {
    try {
      listener(payload);
    } catch {
      // Ignore closed stream listener
    }
  }
}

