-- Companies we research. Pipeline state (stage, owner, fit) will live in its own table.
CREATE TABLE companies (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug        text NOT NULL UNIQUE,
    name        text NOT NULL,
    website     text,
    ticker      text,
    is_sample   boolean NOT NULL DEFAULT false,
    created_at  timestamptz NOT NULL DEFAULT now()
);

-- One execution of the engine. This table is also the job queue.
CREATE TABLE research_runs (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id    uuid NOT NULL REFERENCES companies ON DELETE CASCADE,
    status        text NOT NULL DEFAULT 'queued'
                  CHECK (status IN ('queued', 'collecting', 'analyzing', 'completed', 'failed')),
    error         text,
    analyzer      text,
    -- Counts claims by a worker. A worker whose number is out of date has lost the run.
    attempt       integer NOT NULL DEFAULT 0,
    heartbeat_at  timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    started_at    timestamptz,
    finished_at   timestamptz
);

CREATE UNIQUE INDEX one_active_run_per_company ON research_runs (company_id)
    WHERE status IN ('queued', 'collecting', 'analyzing');
CREATE INDEX research_runs_by_company ON research_runs (company_id, created_at DESC);

CREATE TABLE research_run_sources (
    run_id    uuid NOT NULL REFERENCES research_runs ON DELETE CASCADE,
    source    text NOT NULL,
    label     text NOT NULL,
    position  integer NOT NULL,
    status    text NOT NULL CHECK (status IN ('pending', 'collecting', 'collected', 'empty',
                                              'unavailable', 'not_configured', 'skipped')),
    detail    text NOT NULL DEFAULT '',
    PRIMARY KEY (run_id, source)
);

-- Raw captured sources. Never holds analysis.
CREATE TABLE evidence (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id        uuid NOT NULL REFERENCES research_runs ON DELETE CASCADE,
    source        text NOT NULL,
    kind          text NOT NULL,
    url           text NOT NULL,
    title         text NOT NULL,
    publisher     text NOT NULL,
    published_on  date,
    retrieved_at  timestamptz NOT NULL,
    excerpt       text NOT NULL,
    source_codes  text[] NOT NULL DEFAULT '{}',
    UNIQUE (run_id, url)
);

CREATE TABLE findings (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id             uuid NOT NULL REFERENCES research_runs ON DELETE CASCADE,
    category           text NOT NULL,
    statement          text NOT NULL,
    published_on       date,
    confidence         text NOT NULL CHECK (confidence IN ('high', 'medium', 'low')),
    confidence_reason  text NOT NULL
);
CREATE INDEX findings_by_run ON findings (run_id);

CREATE TABLE finding_evidence (
    finding_id   uuid NOT NULL REFERENCES findings ON DELETE CASCADE,
    evidence_id  uuid NOT NULL REFERENCES evidence ON DELETE CASCADE,
    PRIMARY KEY (finding_id, evidence_id)
);
