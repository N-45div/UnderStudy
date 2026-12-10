-- Understudy: a proactive, self-healing knowledge helper.

CREATE TABLE workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT UNIQUE NOT NULL,                 -- secret: grants MCP/API access
  name TEXT NOT NULL,
  answer_model TEXT NOT NULL DEFAULT 'claude-opus-5-5',
  answer_effort TEXT NOT NULL DEFAULT 'low',
  is_demo BOOLEAN NOT NULL DEFAULT false,
  creator_ip_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Knowledge cards. Never hard-deleted: superseded cards become 'stale' and
-- point at their replacement, so history and citations stay intact.
CREATE TABLE notes (
  id SERIAL PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  author TEXT NOT NULL DEFAULT 'unknown',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'pending', 'stale', 'rejected')),
  origin TEXT NOT NULL DEFAULT 'human'
    CHECK (origin IN ('human', 'agent', 'heal', 'import', 'seed')),
  replaced_by INTEGER REFERENCES notes(id) ON DELETE SET NULL,
  effective_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  search TSVECTOR GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(body, '')), 'B')
  ) STORED
);
CREATE INDEX notes_ws_status_idx ON notes (workspace_id, status);
CREATE INDEX notes_search_idx ON notes USING GIN (search);

-- Every question asked, by a person or an agent, with its grade.
CREATE TABLE asks (
  id SERIAL PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  answer TEXT,
  confidence TEXT,
  cited_note_ids INTEGER[] NOT NULL DEFAULT '{}',
  retrieved_note_ids INTEGER[] NOT NULL DEFAULT '{}',
  heads_ups JSONB NOT NULL DEFAULT '[]',
  issues JSONB NOT NULL DEFAULT '[]',
  asker TEXT NOT NULL DEFAULT 'web',
  channel TEXT NOT NULL DEFAULT 'web' CHECK (channel IN ('web', 'mcp', 'api')),
  model TEXT,
  effort TEXT,
  grade REAL,
  verdict TEXT,
  grade_reason TEXT,
  feedback TEXT CHECK (feedback IN ('up', 'down')),
  correction TEXT,
  heal_id INTEGER,
  latency_ms INTEGER,
  ip_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX asks_ws_created_idx ON asks (workspace_id, created_at DESC);
CREATE INDEX asks_ip_created_idx ON asks (ip_hash, created_at DESC);

-- The self-healing log: detect -> diagnose -> fix -> test -> approve.
CREATE TABLE heals (
  id SERIAL PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  ask_id INTEGER REFERENCES asks(id) ON DELETE SET NULL,
  trigger TEXT NOT NULL
    CHECK (trigger IN ('self_report', 'low_grade', 'feedback', 'agent_report')),
  trigger_detail TEXT,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'needs_input', 'ready', 'failed',
                      'applied', 'rejected', 'dismissed')),
  diagnosis TEXT CHECK (diagnosis IN ('missing', 'stale', 'conflict', 'model', 'none')),
  explanation TEXT,
  fix JSONB,
  expert_input TEXT,
  expert_name TEXT,
  test JSONB,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);
CREATE INDEX heals_ws_created_idx ON heals (workspace_id, created_at DESC);

-- Rules learned from 'model' diagnoses: questions matching a keyword get
-- more reasoning effort.
CREATE TABLE routes (
  id SERIAL PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  keyword TEXT NOT NULL,
  effort TEXT NOT NULL DEFAULT 'high',
  heal_id INTEGER REFERENCES heals(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The bill: one row per model call made through Netlify AI Gateway.
CREATE TABLE llm_calls (
  id SERIAL PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  ask_id INTEGER,
  heal_id INTEGER,
  purpose TEXT NOT NULL
    CHECK (purpose IN ('answer', 'grade', 'diagnose', 'retest', 'retest_grade',
                       'extract', 'audition', 'audition_grade')),
  asker TEXT,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd NUMERIC(12, 6),
  latency_ms INTEGER,
  ok BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX llm_calls_ws_created_idx ON llm_calls (workspace_id, created_at DESC);
