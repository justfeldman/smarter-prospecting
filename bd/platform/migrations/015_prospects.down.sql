-- The earlier version cannot hide what was taken back, and knows a conversation only as an answer.
DELETE FROM activities WHERE removed_at IS NOT NULL;
UPDATE activities SET type = 'reply' WHERE type = 'talk';
ALTER TABLE activities DROP CONSTRAINT activities_type_check;
ALTER TABLE activities ADD CONSTRAINT activities_type_check CHECK (type IN
    ('change', 'status_change', 'note', 'research_run', 'call', 'visit', 'email', 'dm', 'linkedin', 'reply', 'meeting'));
ALTER TABLE activities DROP COLUMN removed_at;
ALTER TABLE company_relationships DROP COLUMN owner_id;
