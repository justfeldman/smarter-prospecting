-- Until when a member has seen what companies answered. Nothing from before counts as new.
ALTER TABLE organization_members ADD COLUMN notices_seen_at timestamptz NOT NULL DEFAULT now();

-- A message on Instagram is a try of its own, beside emails and calls.
ALTER TABLE activities DROP CONSTRAINT activities_type_check;
ALTER TABLE activities ADD CONSTRAINT activities_type_check CHECK (type IN
    ('change', 'status_change', 'note', 'research_run', 'call', 'email', 'dm', 'reply', 'meeting'));
