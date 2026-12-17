-- Where you stopped: a note on a pause, and the next step written when logging a session.
ALTER TABLE sessions ADD COLUMN next_step TEXT NOT NULL DEFAULT '';
ALTER TABLE session_pauses ADD COLUMN next_step TEXT NOT NULL DEFAULT '';
