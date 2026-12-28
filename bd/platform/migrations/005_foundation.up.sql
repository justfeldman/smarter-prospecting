-- Tables for later milestones. Only the import writes to research_runs and facts; nothing writes
-- to the others yet.

CREATE TABLE research_runs (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  uuid NOT NULL,
    company_id       uuid NOT NULL,
    -- What did the reading, such as home-page-check.
    method           text NOT NULL,
    status           text NOT NULL CHECK (status IN ('done', 'unavailable')),
    -- Why nothing could be read. That is not the same as nothing found.
    reason           text,
    finished_at      timestamptz NOT NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (organization_id, company_id, id),
    UNIQUE (company_id, method, finished_at),
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id),
    CHECK ((status = 'unavailable') = (reason IS NOT NULL))
);

CREATE TABLE facts (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  uuid NOT NULL,
    company_id       uuid NOT NULL,
    research_run_id  uuid,
    kind             text NOT NULL,
    origin           text NOT NULL CHECK (origin IN ('source', 'user', 'inference')),
    content          text NOT NULL,
    source_url       text,
    -- The date the source states, or null when it states none.
    stated_on        date,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT source_needs_address CHECK (origin <> 'source' OR source_url IS NOT NULL),
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id),
    FOREIGN KEY (organization_id, company_id, research_run_id)
        REFERENCES research_runs (organization_id, company_id, id)
);
CREATE INDEX facts_by_company ON facts (company_id, kind);
CREATE INDEX facts_by_run ON facts (research_run_id);

CREATE TABLE opportunities (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id   uuid NOT NULL,
    company_id        uuid NOT NULL,
    contact_id        uuid,
    name              text NOT NULL,
    status            text NOT NULL CHECK (status IN ('open', 'won', 'lost')),
    value_cents       bigint CHECK (value_cents >= 0),
    currency          char(3) NOT NULL DEFAULT 'CAD',
    expected_on       date,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    UNIQUE (organization_id, id),
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id),
    FOREIGN KEY (organization_id, contact_id) REFERENCES contacts (organization_id, id)
);
CREATE INDEX opportunities_by_company ON opportunities (company_id);

-- Work a client has agreed to. Audits, findings and deliverables will point here.
CREATE TABLE engagements (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id   uuid NOT NULL,
    company_id        uuid NOT NULL,
    opportunity_id    uuid,
    name              text NOT NULL,
    status            text NOT NULL CHECK (status IN ('planned', 'active', 'paused', 'completed')),
    started_on        date,
    ended_on          date CHECK (ended_on >= started_on),
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    UNIQUE (organization_id, id),
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id),
    FOREIGN KEY (organization_id, opportunity_id) REFERENCES opportunities (organization_id, id)
);
CREATE INDEX engagements_by_company ON engagements (company_id);

CREATE TABLE projects (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id   uuid NOT NULL,
    engagement_id     uuid NOT NULL,
    name              text NOT NULL,
    status            text NOT NULL CHECK (status IN ('planned', 'active', 'paused', 'completed')),
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    UNIQUE (organization_id, id),
    FOREIGN KEY (organization_id, engagement_id) REFERENCES engagements (organization_id, id)
);
CREATE INDEX projects_by_engagement ON projects (engagement_id);

-- Never store a client's keys or passwords here.
CREATE TABLE automation_systems (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id   uuid NOT NULL,
    project_id        uuid NOT NULL,
    name              text NOT NULL,
    purpose           text,
    status            text NOT NULL CHECK (status IN ('building', 'live', 'paused', 'retired')),
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, project_id) REFERENCES projects (organization_id, id)
);
CREATE INDEX automation_systems_by_project ON automation_systems (project_id);

CREATE TABLE campaigns (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id   uuid NOT NULL REFERENCES organizations,
    -- The client it is made for, or null for our own outreach.
    company_id        uuid,
    prospect_list_id  uuid,
    name              text NOT NULL,
    status            text NOT NULL CHECK (status IN ('draft', 'active', 'paused', 'completed')),
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id),
    FOREIGN KEY (organization_id, prospect_list_id) REFERENCES prospect_lists (organization_id, id)
);

CREATE TRIGGER touch BEFORE UPDATE ON research_runs FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON facts FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON opportunities FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON engagements FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON automation_systems FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON campaigns FOR EACH ROW EXECUTE FUNCTION set_updated_at();
