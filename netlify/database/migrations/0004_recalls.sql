-- Recall: after a fix retires notes, UnderStudy finds earlier answers
-- (to people and agents) that cited those notes, rechecks them against the
-- updated knowledge, and flags answers that materially changed.

CREATE TABLE recalls (
  id SERIAL PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  heal_id INTEGER NOT NULL REFERENCES heals(id) ON DELETE CASCADE,
  ask_id INTEGER NOT NULL REFERENCES asks(id) ON DELETE CASCADE,
  retired_note_ids INTEGER[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'unchanged', 'changed', 'failed')),
  new_answer TEXT,
  new_cited_note_ids INTEGER[] NOT NULL DEFAULT '{}',
  new_grade REAL,
  new_verdict TEXT,
  new_grade_reason TEXT,
  change_summary TEXT,
  acknowledged_at TIMESTAMPTZ,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (heal_id, ask_id)
);
CREATE INDEX recalls_ws_created_idx ON recalls (workspace_id, created_at DESC);
CREATE INDEX recalls_heal_idx ON recalls (heal_id);

ALTER TABLE llm_calls DROP CONSTRAINT IF EXISTS llm_calls_purpose_check;
ALTER TABLE llm_calls ADD CONSTRAINT llm_calls_purpose_check
  CHECK (purpose IN ('answer', 'grade', 'diagnose', 'retest', 'retest_grade',
                     'recall', 'recall_grade', 'extract', 'audition', 'audition_grade'));
