-- One timeline for every application. Rows are only added.
CREATE TABLE activities (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  uuid NOT NULL,
    company_id       uuid NOT NULL,
    contact_id       uuid,
    -- Null when an import did it.
    user_id          uuid REFERENCES users,
    type             text NOT NULL CHECK (type IN
        ('change', 'status_change', 'note', 'research_run', 'call', 'email', 'meeting')),
    summary          text NOT NULL CHECK (btrim(summary) <> ''),
    details          jsonb NOT NULL DEFAULT '{}',
    occurred_at      timestamptz NOT NULL DEFAULT now(),
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id),
    FOREIGN KEY (organization_id, contact_id) REFERENCES contacts (organization_id, id)
);
CREATE INDEX activities_by_company ON activities (company_id, occurred_at DESC);
