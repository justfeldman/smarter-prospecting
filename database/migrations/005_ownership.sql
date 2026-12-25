-- Who owns a company: a fact about the company, kept apart from whether it suits the bank
-- (lead_classifications) and from the pipeline (prospects). Nothing here hides or removes a lead.
--
-- subject_key names the company, not a listing, so one answer serves every vertical it appears in
-- and survives directory reloads:
--   'directory:<directory>:<match_key>'  a business from a directory, pursued or not
--   'company:<id>'                       a company added by hand

-- One look at the sources. Also the job queue, like research_runs.
CREATE TABLE ownership_checks (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_key  text NOT NULL,
    -- What was looked up, as known at the time.
    name         text NOT NULL,
    website      text,
    location     text,
    status       text NOT NULL DEFAULT 'queued'
                 CHECK (status IN ('queued', 'checking', 'completed', 'failed')),
    error        text,
    attempt      integer NOT NULL DEFAULT 0,
    created_at   timestamptz NOT NULL DEFAULT now(),
    started_at   timestamptz,
    finished_at  timestamptz,
    analyzer     text,
    ownership    text CHECK (ownership IN ('independent', 'part_of_group', 'unknown')),
    parent_name  text,
    confidence   text CHECK (confidence IN ('high', 'medium', 'low')),
    reason       text,
    -- The check whose answer is shown. Not always the newest: see complete_ownership_check.
    is_current   boolean NOT NULL DEFAULT false,
    CHECK (status <> 'completed' OR (ownership IS NOT NULL AND reason IS NOT NULL))
);

CREATE UNIQUE INDEX one_active_ownership_check ON ownership_checks (subject_key)
    WHERE status IN ('queued', 'checking');
CREATE UNIQUE INDEX one_current_ownership_check ON ownership_checks (subject_key)
    WHERE is_current;
CREATE INDEX ownership_checks_by_subject ON ownership_checks (subject_key, created_at DESC);

CREATE TABLE ownership_check_sources (
    check_id  uuid NOT NULL REFERENCES ownership_checks ON DELETE CASCADE,
    source    text NOT NULL,
    label     text NOT NULL,
    position  integer NOT NULL,
    status    text NOT NULL,
    detail    text NOT NULL DEFAULT '',
    PRIMARY KEY (check_id, source)
);

-- The published words behind an answer, or the clues behind an unknown.
CREATE TABLE ownership_evidence (
    check_id      uuid NOT NULL REFERENCES ownership_checks ON DELETE CASCADE,
    position      integer NOT NULL,
    source        text NOT NULL,
    url           text NOT NULL,
    title         text NOT NULL,
    publisher     text NOT NULL,
    published_on  date,
    retrieved_at  timestamptz NOT NULL,
    quote         text NOT NULL,
    PRIMARY KEY (check_id, position)
);

-- What a person decided. Only ever added to: the newest row counts, and it always wins over the
-- checks. A null ownership hands the company back to them.
CREATE TABLE ownership_corrections (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subject_key  text NOT NULL,
    ownership    text CHECK (ownership IN ('independent', 'part_of_group', 'unknown')),
    parent_name  text,
    note         text,
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ownership_corrections_by_subject ON ownership_corrections (subject_key, id DESC);
