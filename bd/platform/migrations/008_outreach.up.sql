-- Answers from a company are part of the timeline, beside our emails, calls and meetings.
ALTER TABLE activities DROP CONSTRAINT activities_type_check;
ALTER TABLE activities ADD CONSTRAINT activities_type_check CHECK (type IN
    ('change', 'status_change', 'note', 'research_run', 'call', 'email', 'reply', 'meeting'));

-- Who our emails come from. The law wants every marketing email to say so.
CREATE TABLE sender_profiles (
    organization_id  uuid PRIMARY KEY REFERENCES organizations,
    name             text NOT NULL,
    email            text NOT NULL,
    business         text NOT NULL,
    address          text NOT NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now()
);
