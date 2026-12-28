-- One permanent record per business. Prospect and client are relationships, further down.
-- UNIQUE (organization_id, id) lets every other table prove that it stays in one organization.
CREATE TABLE companies (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  uuid NOT NULL REFERENCES organizations,
    name             text NOT NULL CHECK (btrim(name) <> ''),
    segment          text,
    activity         text,
    locations        integer CHECK (locations > 0),
    phone            text,
    website          text,
    email            text,
    address          text,
    city             text,
    province         text,
    latitude         double precision CHECK (latitude BETWEEN -90 AND 90),
    longitude        double precision CHECK (longitude BETWEEN -180 AND 180),
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    deleted_at       timestamptz,
    UNIQUE (organization_id, id)
);
CREATE INDEX companies_by_name ON companies (organization_id, lower(name), id) WHERE deleted_at IS NULL;
CREATE INDEX companies_by_segment ON companies (organization_id, segment) WHERE deleted_at IS NULL;

-- What a source calls the business, or the website it is known by. This prevents duplicates.
CREATE TABLE company_identifiers (
    organization_id  uuid NOT NULL,
    source           text NOT NULL,
    external_id      text NOT NULL,
    company_id       uuid NOT NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, source, external_id),
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id)
);
CREATE INDEX company_identifiers_by_company ON company_identifiers (company_id);

CREATE TABLE company_relationships (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  uuid NOT NULL,
    company_id       uuid NOT NULL,
    kind             text NOT NULL CHECK (kind IN ('prospect', 'client', 'partner')),
    status           text NOT NULL,
    next_step_on     date,
    started_on       date NOT NULL DEFAULT current_date,
    ended_on         date CHECK (ended_on >= started_on),
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id),
    CHECK (CASE kind
        WHEN 'prospect' THEN status IN ('new', 'research', 'qualified', 'contact', 'ready',
            'contacted', 'replied', 'meeting', 'won', 'lost', 'not_a_fit')
        WHEN 'client' THEN status IN ('onboarding', 'active', 'paused', 'ended')
        ELSE status IN ('active', 'ended') END)
);
-- One open relationship of each kind. Ended ones stay as history.
CREATE UNIQUE INDEX one_open_relationship ON company_relationships (company_id, kind)
    WHERE ended_on IS NULL;

CREATE TYPE casl_basis AS ENUM (
    'none_recorded',
    'published_address_unverified',
    'published_address_verified',
    'existing_business_relationship',
    'express_consent'
);

CREATE TABLE contacts (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id     uuid NOT NULL,
    company_id          uuid NOT NULL,
    name                text NOT NULL CHECK (btrim(name) <> ''),
    title               text,
    email               text CHECK (email = lower(email)),
    phone               text,
    -- Where the details came from: the address of a page, or how a person learned them.
    source              text NOT NULL CHECK (btrim(source) <> ''),
    collected_at        timestamptz,
    casl_basis          casl_basis NOT NULL DEFAULT 'none_recorded',
    casl_evidence_note  text,
    casl_evidence_url   text,
    unsubscribed_at     timestamptz,
    suppressed          boolean NOT NULL DEFAULT false,
    -- Changed by a person, so an import leaves it alone.
    is_edited           boolean NOT NULL DEFAULT false,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    -- Kept when removed, so that an import does not bring the person back.
    deleted_at          timestamptz,
    UNIQUE (organization_id, id),
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id),
    -- A claim that we may write needs its proof.
    CONSTRAINT basis_needs_evidence CHECK (
        casl_basis IN ('none_recorded', 'published_address_unverified')
        OR coalesce(casl_evidence_note, casl_evidence_url) IS NOT NULL)
);
CREATE UNIQUE INDEX one_contact_per_name ON contacts (company_id, lower(name));
CREATE INDEX contacts_by_email ON contacts (organization_id, email);

-- Addresses that must get no marketing email, whichever contact or company has them.
CREATE TABLE email_suppressions (
    organization_id  uuid NOT NULL REFERENCES organizations,
    email            text NOT NULL CHECK (email = lower(email)),
    reason           text NOT NULL CHECK (reason IN ('unsubscribed', 'refused', 'manual')),
    evidence         text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, email)
);

CREATE TRIGGER touch BEFORE UPDATE ON companies FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON company_identifiers FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON company_relationships FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON contacts FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON email_suppressions FOR EACH ROW EXECUTE FUNCTION set_updated_at();
