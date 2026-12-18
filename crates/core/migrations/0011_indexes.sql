-- Indexes for the queries the ticker and the start form run every time (plan 2.2):
-- a session's urge count, the latest sessions, and the sessions started from a plan block.
CREATE INDEX distractions_by_session ON distractions (session_id);
CREATE INDEX sessions_by_start ON sessions (started_at);
CREATE INDEX sessions_by_block ON sessions (plan_block_key) WHERE plan_block_key IS NOT NULL;
