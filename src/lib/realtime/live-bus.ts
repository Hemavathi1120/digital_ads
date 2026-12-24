export interface LiveChangeEvent {
  type: string;
  projectId?: string | null;
  ts: number;
}

const globalForLiveBus = globalThis as unknown as {
  __datai2iLiveBus?: Set<(event: LiveChangeEvent) => void>;
};

function getListeners(): Set<(event: LiveChangeEvent) => void> {
  if (!globalForLiveBus.__datai2iLiveBus) {
    globalForLiveBus.__datai2iLiveBus = new Set();
  }
  return globalForLiveBus.__datai2iLiveBus;
}

export function subscribeLiveChanges(
  listener: (event: LiveChangeEvent) => void
): () => void {
  const listeners = getListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitLiveChange(type: string, projectId?: string | null): void {
  const listeners = getListeners();
  const payload: LiveChangeEvent = {
    type,
    projectId: projectId ?? null,
    ts: Date.now(),
  };
  for (const listener of listeners) {
    try {
      listener(payload);
    } catch {
      // Ignore closed SSE stream listener
    }
  }
}
