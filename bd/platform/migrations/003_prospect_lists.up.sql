CREATE TABLE prospect_lists (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  uuid NOT NULL REFERENCES organizations,
    name             text NOT NULL CHECK (btrim(name) <> ''),
    type             text NOT NULL CHECK (type IN ('daily', 'custom')),
    list_date        date,
    -- Null means no limit.
    max_companies    integer CHECK (max_companies > 0),
    max_top          integer NOT NULL DEFAULT 10 CHECK (max_top >= 0),
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (organization_id, id),
    CHECK ((type = 'daily') = (list_date IS NOT NULL)),
    CHECK (type <> 'daily' OR max_companies <= 100)
);
CREATE UNIQUE INDEX one_daily_list_per_date ON prospect_lists (organization_id, list_date);
CREATE UNIQUE INDEX one_list_per_name ON prospect_lists (organization_id, lower(name));

CREATE TABLE prospect_list_entries (
    organization_id     uuid NOT NULL,
    prospect_list_id    uuid NOT NULL,
    company_id          uuid NOT NULL,
    is_top_10_selected  boolean NOT NULL DEFAULT false,
    rank                integer CHECK (rank > 0),
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    PRIMARY KEY (prospect_list_id, company_id),
    FOREIGN KEY (organization_id, prospect_list_id) REFERENCES prospect_lists (organization_id, id),
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id),
    CHECK (is_top_10_selected OR rank IS NULL)
);
CREATE INDEX prospect_list_entries_by_company ON prospect_list_entries (company_id);

-- The limits hold for every writer, also when two add at the same time.
CREATE FUNCTION check_list_limits() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    list prospect_lists;
    companies integer;
    top integer;
BEGIN
    IF NEW.deleted_at IS NOT NULL THEN RETURN NEW; END IF;
    SELECT * INTO list FROM prospect_lists WHERE id = NEW.prospect_list_id FOR UPDATE;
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
CREATE TRIGGER limits BEFORE INSERT OR UPDATE ON prospect_list_entries
    FOR EACH ROW EXECUTE FUNCTION check_list_limits();

CREATE TRIGGER touch BEFORE UPDATE ON prospect_lists FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON prospect_list_entries FOR EACH ROW EXECUTE FUNCTION set_updated_at();
