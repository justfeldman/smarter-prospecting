-- Walking in is a try of its own, beside calls and messages.
ALTER TABLE activities DROP CONSTRAINT activities_type_check;
ALTER TABLE activities ADD CONSTRAINT activities_type_check CHECK (type IN
    ('change', 'status_change', 'note', 'research_run', 'call', 'visit', 'email', 'dm', 'linkedin', 'reply', 'meeting'));
