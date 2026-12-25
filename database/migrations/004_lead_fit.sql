-- What an ideal prospect looks like, for each vertical. Leads are classified from this when they
-- are read, so changing it takes effect at once and nothing is ever deleted.
-- Terms are whole words or phrases looked for in the business name, in lower case.
ALTER TABLE verticals
    ADD COLUMN ideal_prospect       text NOT NULL DEFAULT '',
    ADD COLUMN ideal_min_employees  integer NOT NULL DEFAULT 10,
    ADD COLUMN ideal_max_employees  integer NOT NULL DEFAULT 99,
    -- A name with none of these may not belong in the vertical. Empty means do not check.
    ADD COLUMN expected_terms       text[] NOT NULL DEFAULT '{}',
    ADD COLUMN non_target_terms     text[] NOT NULL DEFAULT '{}',
    ADD COLUMN institution_terms    text[] NOT NULL DEFAULT '{}',
    ADD COLUMN review_terms         text[] NOT NULL DEFAULT '{}',
    ADD CHECK (ideal_min_employees BETWEEN 0 AND ideal_max_employees);

UPDATE verticals SET
    ideal_prospect = 'Independent insurance brokerages',
    expected_terms = '{insurance,broker,brokers,brokerage,risk,risks,benefits}',
    non_target_terms = '{insurance company,insurance co,life insurance,surety,claim,claims,law,medical,vacant}'
WHERE slug = 'insurance-brokerages';

UPDATE verticals SET
    ideal_prospect = 'Independent operators managing property for others',
    expected_terms = '{property,properties,management,residential,realty,real estate}',
    non_target_terms = '{travel,insurance,mortgages,securities,builders,landlords office,vacant}',
    institution_terms = '{reit,housing,pension}',
    review_terms = '{realty,real estate}'
WHERE slug = 'property-management';

UPDATE verticals SET
    ideal_prospect = 'Locally run software, IT services and technology businesses',
    non_target_terms = '{llp,tax,repair,vacant}'
WHERE slug = 'technology-companies';

-- A person's own classification. It always wins over the rules.
CREATE TABLE lead_classifications (
    vertical_id     uuid NOT NULL REFERENCES verticals ON DELETE CASCADE,
    business_id     uuid NOT NULL REFERENCES businesses ON DELETE CASCADE,
    classification  text NOT NULL
                    CHECK (classification IN ('target', 'large', 'non_target', 'needs_review')),
    PRIMARY KEY (vertical_id, business_id)
);

-- Companies on a stock market, by simplified name. Reloaded from a public list by the worker.
CREATE TABLE public_companies (
    name_key   text PRIMARY KEY,
    loaded_at  timestamptz NOT NULL DEFAULT now()
);
