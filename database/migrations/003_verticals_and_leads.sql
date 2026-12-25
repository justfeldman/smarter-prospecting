-- A vertical is an assigned territory. It owns no companies: it describes which ones to look for.
CREATE TABLE verticals (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug         text NOT NULL UNIQUE,
    name         text NOT NULL,
    territory    text NOT NULL,
    goal         text NOT NULL,
    -- NAICS industry codes. Business directories are matched on these.
    naics_codes  integer[] NOT NULL,
    position     integer NOT NULL
);

INSERT INTO verticals (slug, name, territory, goal, naics_codes, position) VALUES
    ('insurance-brokerages', 'Insurance brokerages', 'Mississauga / Greater Toronto Area',
     'Find independent brokerages, ownership opportunities and acquisition activity.',
     '{524210}', 1),
    ('property-management', 'Property management', 'Mississauga / Greater Toronto Area',
     'Find operators managing growing portfolios and expanding their businesses.',
     '{531310}', 2),
    ('technology-companies', 'Technology companies', 'Mississauga / Greater Toronto Area',
     'Find growing software, IT services and technology businesses.',
     '{511210,511211,513210,513211,518210,541510,541511,541512,541513,541514,541515,541519}', 3);

CREATE TABLE directory_imports (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    directory       text NOT NULL,
    imported_at     timestamptz NOT NULL DEFAULT now(),
    business_count  integer NOT NULL
);

-- Everything found in a public directory. Leads are the ones matching a vertical's codes.
CREATE TABLE businesses (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    directory          text NOT NULL,
    match_key          text NOT NULL,
    naics_code         integer NOT NULL,
    name               text NOT NULL,
    naics_description  text NOT NULL,
    -- For the largest listed location. Null when the directory does not state it.
    employee_range     text,
    min_employees      integer,
    address            text NOT NULL,
    phone              text,
    website            text,
    location_count     integer NOT NULL,
    -- False for businesses that first appeared after the directory was first loaded.
    is_baseline        boolean NOT NULL,
    first_seen_at      timestamptz NOT NULL,
    last_seen_at       timestamptz NOT NULL,
    UNIQUE (directory, match_key, naics_code)
);
CREATE INDEX businesses_by_code ON businesses (naics_code);

CREATE TABLE lead_decisions (
    vertical_id  uuid NOT NULL REFERENCES verticals ON DELETE CASCADE,
    business_id  uuid NOT NULL REFERENCES businesses ON DELETE CASCADE,
    decision     text NOT NULL CHECK (decision IN ('being_worked', 'not_a_fit')),
    PRIMARY KEY (vertical_id, business_id)
);

ALTER TABLE companies
    ADD COLUMN location text,
    ADD COLUMN industry text,
    ADD COLUMN phone text,
    ADD COLUMN employee_range text;

-- A company someone has chosen to pursue.
CREATE TABLE prospects (
    company_id   uuid PRIMARY KEY REFERENCES companies ON DELETE CASCADE,
    vertical_id  uuid REFERENCES verticals ON DELETE SET NULL,
    business_id  uuid UNIQUE REFERENCES businesses ON DELETE SET NULL,
    stage        text NOT NULL DEFAULT 'identified'
                 CHECK (stage IN ('identified', 'researching', 'qualified', 'outreach',
                                  'conversation', 'opportunity')),
    created_at   timestamptz NOT NULL DEFAULT now()
);

-- Every stage a prospect has reached, so moving it later does not rewrite the results.
CREATE TABLE prospect_stage_events (
    company_id  uuid NOT NULL REFERENCES prospects ON DELETE CASCADE,
    stage       text NOT NULL,
    reached_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (company_id, stage)
);

INSERT INTO prospects (company_id, created_at)
    SELECT id, created_at FROM companies WHERE NOT is_sample;

-- When a news index first saw an article whose own date is not stated.
ALTER TABLE evidence ADD COLUMN seen_on date;

-- The one definition of a reason to call: a recent, dated development that a source reports
-- plainly. Risks need a closer look first, and a filing title does not say what happened.
CREATE VIEW reasons_to_call AS
    SELECT f.id AS finding_id, f.run_id, f.statement, f.category, d.happened_on
    FROM findings f
    CROSS JOIN LATERAL (
        SELECT coalesce(f.published_on, min(e.seen_on)) AS happened_on,
               bool_and(e.kind = 'filing') AS only_filings
        FROM finding_evidence fe JOIN evidence e ON e.id = fe.evidence_id
        WHERE fe.finding_id = f.id) d
    WHERE f.confidence <> 'low' AND NOT d.only_filings
      AND f.category IN ('acquisition', 'ownership', 'expansion', 'contract', 'financing',
                         'leadership')
      AND d.happened_on > current_date - 180;
