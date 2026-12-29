-- Articles that name one of our companies. The match is by rules, so a person can say that it is wrong.
CREATE TABLE news_articles (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  uuid NOT NULL,
    company_id       uuid NOT NULL,
    url              text NOT NULL,
    title            text NOT NULL,
    publisher        text NOT NULL,
    excerpt          text NOT NULL,
    -- What the publisher states. Null when only the day that it was seen is known.
    published_on     date,
    seen_on          date NOT NULL,
    topic            text NOT NULL,
    -- Why we think that it is this company, in words.
    matched_by       text NOT NULL,
    is_wrong         boolean NOT NULL DEFAULT false,
    created_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (organization_id, company_id, url),
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id)
);
-- Papers of one group carry the same article.
CREATE UNIQUE INDEX news_articles_once ON news_articles (company_id, lower(title));
CREATE INDEX news_articles_latest ON news_articles (organization_id, seen_on DESC);

-- How far each source was read, and what went wrong the last time.
CREATE TABLE news_sources (
    organization_id  uuid NOT NULL REFERENCES organizations,
    name             text NOT NULL,
    read_at          timestamptz NOT NULL,
    read_until       timestamptz,
    articles         integer NOT NULL,
    problem          text,
    PRIMARY KEY (organization_id, name)
);
