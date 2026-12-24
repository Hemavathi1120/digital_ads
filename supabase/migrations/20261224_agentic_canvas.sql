-- Optional backward-compatible audit/history tables for Agentic Studio Canvas.
-- Note: Canvas boards, versions, operation logs, and AI conversation state also persist
-- automatically via Supabase Storage (project-assets/canvas-boards/{projectId}/board.json).

CREATE TABLE IF NOT EXISTS public.canvas_versions (
  id TEXT PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  summary TEXT DEFAULT '',
  snapshot_json JSONB NOT NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name TEXT NOT NULL DEFAULT 'Studio',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_canvas_versions_project
  ON public.canvas_versions(project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.canvas_operation_logs (
  id TEXT PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL DEFAULT 'Studio',
  source TEXT NOT NULL CHECK (source IN ('human', 'ai')),
  action TEXT NOT NULL,
  summary TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_canvas_ops_project
  ON public.canvas_operation_logs(project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_canvas_conversations (
  project_id UUID PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  messages_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.canvas_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canvas_operation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_canvas_conversations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'canvas_versions' AND policyname = 'studio_read_canvas_versions'
  ) THEN
    CREATE POLICY studio_read_canvas_versions ON public.canvas_versions
      FOR SELECT TO authenticated USING (true);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'canvas_operation_logs' AND policyname = 'studio_read_canvas_ops'
  ) THEN
    CREATE POLICY studio_read_canvas_ops ON public.canvas_operation_logs
      FOR SELECT TO authenticated USING (true);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'ai_canvas_conversations' AND policyname = 'studio_read_ai_conv'
  ) THEN
    CREATE POLICY studio_read_ai_conv ON public.ai_canvas_conversations
      FOR SELECT TO authenticated USING (true);
  END IF;
END $$;
