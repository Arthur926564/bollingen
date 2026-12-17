-- The weekly review's plan for next week, as "if <plan_if>, then <plan_then>", and the answer,
-- given in the following review, to whether that plan happened. Old reviews keep their free
-- text in to_change; their plan stays empty.
ALTER TABLE weekly_reviews ADD COLUMN plan_if TEXT NOT NULL DEFAULT '';
ALTER TABLE weekly_reviews ADD COLUMN plan_then TEXT NOT NULL DEFAULT '';
-- NULL: not asked (no plan the week before) or skipped.
ALTER TABLE weekly_reviews ADD COLUMN previous_plan_outcome TEXT
    CHECK (previous_plan_outcome IN ('yes', 'partly', 'no'));
