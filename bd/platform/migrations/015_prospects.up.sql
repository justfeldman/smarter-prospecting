-- One person looks after each prospect. A conversation is not a written reply. A wrong entry can be taken back.
ALTER TABLE company_relationships ADD COLUMN owner_id uuid REFERENCES users;
ALTER TABLE activities ADD COLUMN removed_at timestamptz;
ALTER TABLE activities DROP CONSTRAINT activities_type_check;
ALTER TABLE activities ADD CONSTRAINT activities_type_check CHECK (type IN
    ('change', 'status_change', 'note', 'research_run', 'call', 'visit', 'email', 'dm', 'linkedin', 'talk', 'reply', 'meeting'));
