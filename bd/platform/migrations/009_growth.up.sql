-- The engine that opens new areas by itself: whether it runs, and what each round decided and found.
CREATE TABLE growth_settings (
    organization_id  uuid PRIMARY KEY REFERENCES organizations,
    is_on            boolean NOT NULL DEFAULT false,
    rounds_per_day   integer NOT NULL CHECK (rounds_per_day BETWEEN 1 AND 24),
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE growth_rounds (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  uuid NOT NULL REFERENCES organizations,
    finished_at      timestamptz NOT NULL,
    country          text NOT NULL,
    region           text NOT NULL,
    segment          text NOT NULL,
    -- Why this area was chosen, in words, as it was decided then.
    reason           text NOT NULL,
    is_new_ground    boolean NOT NULL,
    -- Websites read, strong fits, people named, and companies passed on to the campaign.
    sites            integer NOT NULL,
    strong           integer NOT NULL,
    people           integer NOT NULL,
    picked           integer NOT NULL,
    -- What went wrong, when something did.
    problem          text,
    created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX growth_rounds_latest ON growth_rounds (organization_id, finished_at DESC);
