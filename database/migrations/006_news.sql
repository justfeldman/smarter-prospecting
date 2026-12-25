-- News is read in bulk by the worker and compared with every company, pursued or not.
-- subject_key names the company as in 005_ownership.sql.

-- How far each source has been read, so that gaps can be shown.
CREATE TABLE news_sources (
    source      text PRIMARY KEY,
    label       text NOT NULL,
    read_from   timestamptz NOT NULL,
    read_until  timestamptz NOT NULL,
    -- True while there is older news to catch up on.
    is_behind   boolean NOT NULL DEFAULT false,
    checked_at  timestamptz NOT NULL DEFAULT now(),
    -- Why the last read failed. Null when it worked.
    error       text
);

-- Raw articles that name a company. Never holds analysis.
CREATE TABLE news_articles (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_key   text NOT NULL,
    source        text NOT NULL,
    url           text NOT NULL,
    title         text NOT NULL,
    publisher     text NOT NULL,
    published_on  date,
    seen_on       date,
    retrieved_at  timestamptz NOT NULL,
    excerpt       text NOT NULL,
    UNIQUE (subject_key, url)
);

-- What the articles report. Rewritten for a company when it gets a new article.
CREATE TABLE news_findings (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_key        text NOT NULL,
    category           text NOT NULL,
    statement          text NOT NULL,
    published_on       date,
    confidence         text NOT NULL CHECK (confidence IN ('high', 'medium', 'low')),
    confidence_reason  text NOT NULL
);
CREATE INDEX news_findings_by_subject ON news_findings (subject_key);

CREATE TABLE news_finding_articles (
    finding_id  uuid NOT NULL REFERENCES news_findings ON DELETE CASCADE,
    article_id  uuid NOT NULL REFERENCES news_articles ON DELETE CASCADE,
    PRIMARY KEY (finding_id, article_id)
);

-- Still the only definition of a reason to call, now for findings from runs (run_id) and from
-- bulk news (subject_key).
DROP VIEW reasons_to_call;
CREATE VIEW reasons_to_call AS
    SELECT finding_id, run_id, subject_key, statement, category, happened_on
    FROM (
        SELECT f.id AS finding_id, f.run_id, NULL::text AS subject_key, f.statement, f.category,
               f.confidence, coalesce(f.published_on, min(e.seen_on)) AS happened_on,
               bool_and(e.kind = 'filing') AS only_filings
        FROM findings f
        JOIN finding_evidence fe ON fe.finding_id = f.id
        JOIN evidence e ON e.id = fe.evidence_id
        GROUP BY f.id
        UNION ALL
        SELECT f.id, NULL, f.subject_key, f.statement, f.category, f.confidence,
               coalesce(f.published_on, min(a.seen_on)), false
        FROM news_findings f
        JOIN news_finding_articles fa ON fa.finding_id = f.id
        JOIN news_articles a ON a.id = fa.article_id
        GROUP BY f.id) developments
    WHERE confidence <> 'low' AND NOT only_filings
      AND category IN ('acquisition', 'ownership', 'expansion', 'contract', 'financing',
                       'leadership')
      AND happened_on > current_date - 180;
