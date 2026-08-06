-- Users who signed up before onboarding shipped never went through it (it
-- didn't exist yet) — backfill them as complete so they aren't
-- retroactively forced into the wizard on their next login. Rows created
-- after this migration keep the column's default `false` and go through
-- onboarding normally.
update public.profiles set onboarding_complete = true where onboarding_complete = false;
