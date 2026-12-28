-- What the app's pages need, so that they can work from this database alone.

-- Every business in the public directory, whether or not we know it. It belongs to nobody, so it
-- is the one table with company data that has no organization_id. A business becomes a company, in
-- one organization, when somebody reads its website or picks it.
CREATE TABLE directory_listings (
    id          text PRIMARY KEY,
    -- The website that identifies it, such as quillmont.example.
    site        text,
    name        text NOT NULL,
    segment     text NOT NULL,
    activity    text,
    locations   integer NOT NULL,
    phone       text,
    website     text,
    email       text,
    address     text NOT NULL,
    city        text,
    province    text,
    latitude    double precision NOT NULL,
    longitude   double precision NOT NULL,
    -- The reading of the directory that last had it.
    seen_at     timestamptz NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX directory_listings_by_reading ON directory_listings (seen_at);

-- Websites waiting to be read.
CREATE TABLE research_queue (
    organization_id  uuid NOT NULL,
    company_id       uuid NOT NULL,
    method           text NOT NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (company_id, method),
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id)
);

-- Files that were brought in, so that an old one never comes back over newer work.
CREATE TABLE imports (
    organization_id  uuid NOT NULL REFERENCES organizations,
    source           text NOT NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, source)
);

ALTER TABLE companies ADD COLUMN notes text;
-- What a run says about itself, such as the pages it read.
ALTER TABLE research_runs ADD COLUMN details jsonb NOT NULL DEFAULT '{}';

-- A list without limits need not be counted, which was slow for a long one.
CREATE OR REPLACE FUNCTION check_list_limits() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    list prospect_lists;
    companies integer;
    top integer;
BEGIN
    IF NEW.deleted_at IS NOT NULL THEN RETURN NEW; END IF;
    SELECT * INTO list FROM prospect_lists WHERE id = NEW.prospect_list_id FOR UPDATE;
    IF list.max_companies IS NULL AND NOT NEW.is_top_10_selected THEN RETURN NEW; END IF;
    SELECT count(*), count(*) FILTER (WHERE is_top_10_selected) INTO companies, top
        FROM prospect_list_entries
        WHERE prospect_list_id = NEW.prospect_list_id AND company_id <> NEW.company_id
          AND deleted_at IS NULL;
    IF companies >= list.max_companies THEN
        RAISE EXCEPTION 'list_full' USING ERRCODE = 'P0001', DETAIL = list.max_companies;
    END IF;
    IF NEW.is_top_10_selected AND top >= list.max_top THEN
        RAISE EXCEPTION 'top_full' USING ERRCODE = 'P0001', DETAIL = list.max_top;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER touch BEFORE UPDATE ON directory_listings FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON research_queue FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON imports FOR EACH ROW EXECUTE FUNCTION set_updated_at();
