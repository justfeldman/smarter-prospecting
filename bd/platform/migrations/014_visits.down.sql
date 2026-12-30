-- The earlier version has no type for it, so it becomes a note.
UPDATE activities SET type = 'note' WHERE type = 'visit';
ALTER TABLE activities DROP CONSTRAINT activities_type_check;
ALTER TABLE activities ADD CONSTRAINT activities_type_check CHECK (type IN
    ('change', 'status_change', 'note', 'research_run', 'call', 'email', 'dm', 'linkedin', 'reply', 'meeting'));
