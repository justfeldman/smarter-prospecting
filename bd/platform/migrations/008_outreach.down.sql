-- The earlier version has no type for an answer, so it becomes a note.
DROP TABLE sender_profiles;
UPDATE activities SET type = 'note' WHERE type = 'reply';
ALTER TABLE activities DROP CONSTRAINT activities_type_check;
ALTER TABLE activities ADD CONSTRAINT activities_type_check CHECK (type IN
    ('change', 'status_change', 'note', 'research_run', 'call', 'email', 'meeting'));
