-- Budget: the team's Free plan has 300 credits a month for everything.
-- Answers default to Claude Haiku 5.5; questions a heal flags as "model too
-- weak" are routed to a stronger model.
ALTER TABLE workspaces ALTER COLUMN answer_model SET DEFAULT 'claude-haiku-5-5';
ALTER TABLE routes ADD COLUMN model TEXT NOT NULL DEFAULT 'claude-sonnet-5-5';
