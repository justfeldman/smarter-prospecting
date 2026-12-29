ALTER TABLE organization_members DROP COLUMN notices_seen_at;
-- The earlier version has no type for a message, so it becomes a note.
UPDATE activities SET type = 'note' WHERE type = 'dm';
ALTER TABLE activities DROP CONSTRAINT activities_type_check;
ALTER TABLE activities ADD CONSTRAINT activities_type_check CHECK (type IN
    ('change', 'status_change', 'note', 'research_run', 'call', 'email', 'reply', 'meeting'));
