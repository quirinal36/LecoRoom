-- One row for each request the lobby guide sends to CLRouter, with what it cost in won.
CREATE TABLE ai_usage (
  id TEXT PRIMARY KEY NOT NULL,
  created INTEGER NOT NULL,
  model TEXT NOT NULL,
  executed TEXT,
  -- 200, or the HTTP status of the failure. 0 means no answer arrived.
  status INTEGER NOT NULL,
  code TEXT,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  cost_won INTEGER NOT NULL DEFAULT 0,
  remaining_won INTEGER
);
CREATE INDEX ai_usage_created ON ai_usage(created);
