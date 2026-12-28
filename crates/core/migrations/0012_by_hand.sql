-- A session added by hand: why no timer ran. NULL for one the timer measured.
ALTER TABLE sessions ADD COLUMN no_timer_reason TEXT;
