-- Haiku 5.5 at "low" effort flipped date logic in production: on December 13
-- it told support that Priya was already out (her leave starts December 18).
-- "medium" costs about a tenth of a cent more per answer.
ALTER TABLE workspaces ALTER COLUMN answer_effort SET DEFAULT 'medium';
UPDATE workspaces SET answer_effort = 'medium' WHERE answer_effort = 'low';
