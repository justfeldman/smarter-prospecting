"""All SQL. Nothing else in the project touches the database."""

import re
from collections.abc import Sequence
from datetime import date, datetime
from typing import Any
from uuid import UUID

import psycopg
from psycopg.rows import DictRow, dict_row
from smarter_ai.lead_fit import (
    Classification,
    Criteria,
    classify,
    finance_brands,
    overruled,
    public_key,
)
from smarter_ai.ownership import Ownership, OwnershipConclusion
from smarter_ai.rules import RuleBasedAnalyzer
from smarter_ai.schema import Finding
from smarter_research.collectors.base import Collector
from smarter_research.directories.mississauga import DirectoryBusiness
from smarter_research.news.sources import Match, NewsBatch
from smarter_research.news.watchlist import Company
from smarter_research.schema import Evidence, SourceFinished, SourceStatus, Subject

from smarter_backend.contracts import (
    CompanyNews,
    EvidenceOut,
    FindingOut,
    LeadOut,
    NewCompany,
    NewsOut,
    NewsSourceOut,
    OwnershipCorrection,
    OwnershipOut,
    ProspectOut,
    RunDetail,
    RunSummary,
    SourceOut,
    VerticalOut,
)

Connection = psycopg.Connection[DictRow]

STALE_AFTER_SECONDS = 60
MAX_ATTEMPTS = 3
# A check reads a handful of pages, politely. Longer than this means its worker has gone.
OWNERSHIP_STALE_MINUTES = 15

RUN_COLUMNS = """
    SELECT r.id, c.slug AS company_slug, c.name AS company_name, c.is_sample, r.status, r.error,
           r.created_at, r.finished_at, r.analyzer,
           (SELECT count(*) FROM findings f WHERE f.run_id = r.id) AS finding_count
    FROM research_runs r JOIN companies c ON c.id = r.company_id
"""


class LostRun(Exception):
    """Another worker has taken this run over."""


def connect(url: str) -> Connection:
    return psycopg.connect(url, row_factory=dict_row)


# Verticals and leads

# The entries present in the most recent import of each directory.
LISTED = """
    listed AS (
        SELECT b.* FROM businesses b
        JOIN (SELECT directory, max(imported_at) AS at FROM directory_imports GROUP BY directory) i
          ON i.directory = b.directory AND b.last_seen_at = i.at)
"""
# How ownership names a company. See 005_ownership.sql.
BUSINESS_KEY = "'directory:' || b.directory || ':' || b.match_key"
COMPANY_KEY = f"coalesce({BUSINESS_KEY}, 'company:' || c.id)"
IS_NEW = "(NOT b.is_baseline AND b.first_seen_at > now() - interval '7 days')"


def list_verticals(conn: Connection) -> list[VerticalOut]:
    rows = conn.execute(
        f"""
        WITH {LISTED},
        latest_runs AS (
            SELECT DISTINCT ON (company_id) id, company_id FROM research_runs
            WHERE status = 'completed' ORDER BY company_id, created_at DESC),
        news AS (
            -- A run and the bulk news can report the same thing.
            SELECT DISTINCT p.company_id, r.category, lower(r.statement) FROM prospects p
            JOIN companies c ON c.id = p.company_id
            LEFT JOIN businesses b ON b.id = p.business_id
            LEFT JOIN latest_runs l ON l.company_id = c.id
            JOIN reasons_to_call r ON r.run_id = l.id OR r.subject_key = {COMPANY_KEY}),
        pursued AS (
            SELECT p.vertical_id, count(*) AS prospects,
                   count(r.id) AS researched,
                   sum((SELECT count(*) FROM news n
                        WHERE n.company_id = p.company_id AND category = 'acquisition')) AS deals,
                   sum((SELECT count(*) FROM news n
                        WHERE n.company_id = p.company_id AND category = 'ownership')) AS owners,
                   count(*) FILTER (WHERE EXISTS (
                        SELECT FROM prospect_stage_events e WHERE e.company_id = p.company_id
                        AND e.stage IN ('conversation', 'opportunity'))) AS conversations,
                   count(*) FILTER (WHERE EXISTS (
                        SELECT FROM prospect_stage_events e WHERE e.company_id = p.company_id
                        AND e.stage = 'opportunity')) AS opportunities
            FROM prospects p LEFT JOIN latest_runs r ON r.company_id = p.company_id
            GROUP BY p.vertical_id)
        SELECT v.slug, v.name, v.territory, v.goal, v.ideal_prospect,
               v.ideal_min_employees, v.ideal_max_employees,
               (SELECT count(*) FROM listed b
                WHERE b.naics_code = ANY(v.naics_codes)) AS lead_count,
               (SELECT count(*) FROM listed b
                WHERE b.naics_code = ANY(v.naics_codes) AND {IS_NEW}) AS new_this_week,
               (SELECT count(*) FROM lead_decisions d
                WHERE d.vertical_id = v.id AND d.decision = 'being_worked') AS being_worked_count,
               coalesce(p.prospects, 0) AS prospect_count,
               coalesce(p.researched, 0) AS researched_count,
               coalesce(p.deals, 0) AS acquisition_count,
               coalesce(p.owners, 0) AS ownership_count,
               coalesce(p.conversations, 0) AS conversation_count,
               coalesce(p.opportunities, 0) AS opportunity_count,
               (SELECT max(imported_at) FROM directory_imports) AS directory_updated_at
        FROM verticals v LEFT JOIN pursued p ON p.vertical_id = v.id ORDER BY v.position
        """
    )
    verticals = []
    for row in rows.fetchall():
        leads = list_leads(conn, row["slug"]) or []
        potential = sum(lead.hidden_by is None or lead.status != "new" for lead in leads)
        verticals.append(VerticalOut.model_validate({**row, "potential_count": potential}))
    return verticals


def list_leads(conn: Connection, vertical: str) -> list[LeadOut] | None:
    """Every business in the vertical, classified, with those of the ideal size first."""
    definition = conn.execute("SELECT * FROM verticals WHERE slug = %s", (vertical,)).fetchone()
    if definition is None:
        return None
    criteria = Criteria.model_validate(definition)
    rows = conn.execute(
        f"""
        WITH {LISTED}
        SELECT b.id, b.name, b.naics_description AS description, b.employee_range,
               b.min_employees, b.address, b.phone, b.website, b.location_count,
               {IS_NEW} AS is_new, c.slug AS company_slug, m.classification AS manual,
               {BUSINESS_KEY} AS subject_key,
               (SELECT to_jsonb(r) FROM reasons_to_call r WHERE r.subject_key = {BUSINESS_KEY}
                ORDER BY r.happened_on DESC LIMIT 1) AS trigger,
               CASE WHEN p.company_id IS NOT NULL THEN 'prospect'
                    ELSE coalesce(d.decision, 'new') END AS status
        FROM verticals v
        JOIN listed b ON b.naics_code = ANY(v.naics_codes)
        LEFT JOIN lead_decisions d ON d.vertical_id = v.id AND d.business_id = b.id
        LEFT JOIN lead_classifications m ON m.vertical_id = v.id AND m.business_id = b.id
        LEFT JOIN prospects p ON p.business_id = b.id
        LEFT JOIN companies c ON c.id = p.company_id
        WHERE v.slug = %s ORDER BY b.min_employees DESC NULLS LAST, b.name
        """,
        (vertical,),
    ).fetchall()
    fits = classify(
        [(row["name"], row["min_employees"]) for row in rows],
        criteria,
        finance_brands(_finance_names(conn), [row["name"] for row in rows]),
        _public_among(conn, [public_key(row["name"]) for row in rows]),
    )
    ownership = _ownership(conn, [row["subject_key"] for row in rows])
    leads = []
    for row, rule in zip(rows, fits, strict=True):
        manual = row.pop("manual")
        fit = overruled(Classification(manual)) if manual else rule
        size = row["min_employees"]
        leads.append(
            LeadOut(
                **row,
                classification=fit.classification,
                classification_reason=fit.reason,
                is_manual=manual is not None,
                hidden_by=fit.hidden_by,
                is_ideal_size=size is not None
                and criteria.ideal_min_employees <= size <= criteria.ideal_max_employees,
                ownership=ownership[row["subject_key"]],
            )
        )
    return sorted(leads, key=lambda lead: not lead.is_ideal_size)


def _finance_names(conn: Connection) -> list[str]:
    """Businesses the directory itself lists as deposit takers or insurers."""
    rows = conn.execute(
        """SELECT DISTINCT name FROM businesses
           WHERE naics_code BETWEEN 522110 AND 522190 OR naics_code BETWEEN 524110 AND 524139"""
    )
    return [row["name"] for row in rows]


def _public_among(conn: Connection, keys: list[str]) -> set[str]:
    rows = conn.execute("SELECT name_key FROM public_companies WHERE name_key = ANY(%s)", (keys,))
    return {row["name_key"] for row in rows}


def set_ideal_size(conn: Connection, vertical: str, smallest: int, largest: int) -> bool:
    updated = conn.execute(
        """UPDATE verticals SET ideal_min_employees = %s, ideal_max_employees = %s
           WHERE slug = %s""",
        (smallest, largest, vertical),
    )
    return updated.rowcount > 0


def classify_lead(
    conn: Connection, vertical: str, business_id: UUID, classification: str | None
) -> LeadOut | None:
    """Overrule the rules for one lead, or return it to them with None."""
    lead = _lead(conn, vertical, business_id)
    if lead is None:
        return None
    if classification is None:
        conn.execute(
            "DELETE FROM lead_classifications WHERE vertical_id = %s AND business_id = %s",
            (lead["vertical_id"], business_id),
        )
    else:
        conn.execute(
            """INSERT INTO lead_classifications VALUES (%s, %s, %s)
               ON CONFLICT (vertical_id, business_id)
               DO UPDATE SET classification = excluded.classification""",
            (lead["vertical_id"], business_id, classification),
        )
    return next(
        (found for found in list_leads(conn, vertical) or [] if found.id == business_id), None
    )


def _lead(conn: Connection, vertical: str, business_id: UUID) -> DictRow | None:
    return conn.execute(
        """SELECT b.*, v.id AS vertical_id FROM businesses b
           JOIN verticals v ON b.naics_code = ANY(v.naics_codes)
           WHERE v.slug = %s AND b.id = %s""",
        (vertical, business_id),
    ).fetchone()


def decide_lead(conn: Connection, vertical: str, business_id: UUID, decision: str | None) -> bool:
    """Record why a lead is not being pursued, or clear it with None."""
    lead = _lead(conn, vertical, business_id)
    if lead is None:
        return False
    conn.execute(
        "DELETE FROM lead_decisions WHERE vertical_id = %s AND business_id = %s",
        (lead["vertical_id"], business_id),
    )
    if decision:
        conn.execute(
            "INSERT INTO lead_decisions VALUES (%s, %s, %s)",
            (lead["vertical_id"], business_id, decision),
        )
    return True


def pursue_lead(conn: Connection, vertical: str, business_id: UUID) -> ProspectOut | None:
    """Turn a lead into a prospect. Pursuing it twice returns the same prospect."""
    lead = _lead(conn, vertical, business_id)
    if lead is None:
        return None
    existing = conn.execute(
        """SELECT c.slug FROM prospects p JOIN companies c ON c.id = p.company_id
           WHERE p.business_id = %s""",
        (business_id,),
    ).fetchone()
    if existing:
        return get_prospect(conn, existing["slug"])
    decide_lead(conn, vertical, business_id, None)

    slug = base = _slug(lead["name"])
    number = 2
    while (
        taken := conn.execute(
            """SELECT c.id, c.is_sample, p.business_id FROM companies c
               LEFT JOIN prospects p ON p.company_id = c.id WHERE c.slug = %s""",
            (slug,),
        ).fetchone()
    ) and (taken["is_sample"] or taken["business_id"]):
        slug, number = f"{base}-{number}", number + 1
    # A company added by hand under the same name is completed from the directory.
    company = conn.execute(
        """INSERT INTO companies (slug, name, website, location, industry, phone, employee_range)
           VALUES (%(slug)s, %(name)s, %(website)s, %(address)s, %(naics_description)s, %(phone)s,
                   %(employee_range)s)
           ON CONFLICT (slug) DO UPDATE SET
               website = coalesce(companies.website, excluded.website),
               location = coalesce(companies.location, excluded.location),
               industry = excluded.industry, phone = excluded.phone,
               employee_range = excluded.employee_range
           RETURNING id""",
        {**lead, "slug": slug},
    ).fetchall()[0]
    conn.execute(
        """INSERT INTO prospects (company_id, vertical_id, business_id) VALUES (%s, %s, %s)
           ON CONFLICT (company_id) DO UPDATE SET
               vertical_id = excluded.vertical_id, business_id = excluded.business_id""",
        (company["id"], lead["vertical_id"], business_id),
    )
    # What was known about a company added by hand stays with it.
    moved = {
        "old": f"company:{company['id']}",
        "new": f"directory:{lead['directory']}:{lead['match_key']}",
    }
    for table in ("ownership_checks", "ownership_corrections", "news_articles", "news_findings"):
        conn.execute(
            f"""UPDATE {table} SET subject_key = %(new)s WHERE subject_key = %(old)s
                AND NOT EXISTS (SELECT FROM {table} WHERE subject_key = %(new)s)""",
            moved,
        )
    return get_prospect(conn, slug)


# Directory imports


def directory_is_due(conn: Connection, directory: str, max_age_days: int) -> bool:
    row = conn.execute(
        """SELECT FROM directory_imports WHERE directory = %s
           AND imported_at > now() - make_interval(days => %s)""",
        (directory, max_age_days),
    ).fetchone()
    return row is None


def save_directory(conn: Connection, directory: str, found: list[DirectoryBusiness]) -> None:
    with conn.transaction():
        first = not conn.execute(
            "SELECT FROM directory_imports WHERE directory = %s LIMIT 1", (directory,)
        ).rowcount
        with conn.cursor() as cursor:
            cursor.executemany(
                """INSERT INTO businesses (directory, match_key, naics_code, name,
                       naics_description, employee_range, min_employees, address, phone, website,
                       location_count, is_baseline, first_seen_at, last_seen_at)
                   VALUES (%(directory)s, %(match_key)s, %(naics_code)s, %(name)s,
                       %(naics_description)s, %(employee_range)s, %(min_employees)s, %(address)s,
                       %(phone)s, %(website)s, %(location_count)s, %(first)s, now(), now())
                   ON CONFLICT (directory, match_key, naics_code) DO UPDATE SET
                       name = excluded.name, naics_description = excluded.naics_description,
                       employee_range = excluded.employee_range,
                       min_employees = excluded.min_employees, address = excluded.address,
                       phone = excluded.phone, website = excluded.website,
                       location_count = excluded.location_count, last_seen_at = now()""",
                [{**b.model_dump(), "directory": directory, "first": first} for b in found],
            )
        conn.execute(
            "INSERT INTO directory_imports (directory, business_count) VALUES (%s, %s)",
            (directory, len(found)),
        )


def public_companies_due(conn: Connection, max_age_days: int) -> bool:
    row = conn.execute(
        """SELECT FROM public_companies
           WHERE loaded_at > now() - make_interval(days => %s) LIMIT 1""",
        (max_age_days,),
    ).fetchone()
    return row is None


def save_public_companies(conn: Connection, names: list[str]) -> None:
    keys = sorted({key for name in names if (key := public_key(name))})
    with conn.transaction():
        conn.execute("DELETE FROM public_companies")
        conn.execute("INSERT INTO public_companies (name_key) SELECT unnest(%s::text[])", (keys,))


# Prospects

PROSPECT = f"""
    SELECT {COMPANY_KEY} AS subject_key, c.slug, c.name, c.website, c.ticker, c.location,
           c.industry, c.phone, c.employee_range,
           v.slug AS vertical_slug, v.name AS vertical_name, p.stage,
           run.finished_at AS researched_at, t.trigger
    FROM prospects p
    JOIN companies c ON c.id = p.company_id
    LEFT JOIN businesses b ON b.id = p.business_id
    LEFT JOIN verticals v ON v.id = p.vertical_id
    LEFT JOIN LATERAL (
        SELECT id, finished_at FROM research_runs
        WHERE company_id = c.id AND status = 'completed'
        ORDER BY created_at DESC LIMIT 1) run ON true
    LEFT JOIN LATERAL (
        SELECT to_jsonb(r) AS trigger FROM reasons_to_call r
        WHERE r.run_id = run.id OR r.subject_key = {COMPANY_KEY}
        ORDER BY r.happened_on DESC LIMIT 1) t ON true
"""


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "company"


def list_prospects(conn: Connection) -> list[ProspectOut]:
    rows = conn.execute(
        PROSPECT + "ORDER BY (t.trigger->>'happened_on') DESC NULLS LAST, p.created_at DESC"
    )
    return _with_ownership(conn, rows.fetchall())


def _with_ownership(conn: Connection, rows: list[DictRow]) -> list[ProspectOut]:
    ownership = _ownership(conn, [row["subject_key"] for row in rows])
    return [ProspectOut(**row, ownership=ownership[row["subject_key"]]) for row in rows]


def get_prospect(conn: Connection, slug: str) -> ProspectOut | None:
    rows = conn.execute(PROSPECT + "WHERE c.slug = %s", (slug,)).fetchall()
    return next(iter(_with_ownership(conn, rows)), None)


def add_company(conn: Connection, new: NewCompany) -> ProspectOut | None:
    """Return None when a company with this name already exists."""
    slug = _slug(new.name)
    row = conn.execute(
        """INSERT INTO companies (slug, name, website, ticker, location)
           VALUES (%s, %s, %s, upper(%s), %s)
           ON CONFLICT (slug) DO NOTHING RETURNING id""",
        (slug, new.name, new.website, new.ticker, new.location),
    ).fetchone()
    if row is None:
        return None
    conn.execute(
        """INSERT INTO prospects (company_id, vertical_id)
           VALUES (%s, (SELECT id FROM verticals WHERE slug = %s))""",
        (row["id"], new.vertical),
    )
    return get_prospect(conn, slug)


def set_stage(conn: Connection, slug: str, stage: str) -> ProspectOut | None:
    conn.execute(
        """WITH moved AS (
               UPDATE prospects SET stage = %(stage)s
               WHERE company_id = (SELECT id FROM companies WHERE slug = %(slug)s)
               RETURNING company_id)
           INSERT INTO prospect_stage_events (company_id, stage)
           SELECT company_id, %(stage)s FROM moved ON CONFLICT DO NOTHING""",
        {"slug": slug, "stage": stage},
    )
    return get_prospect(conn, slug)


# Ownership


def _ownership(conn: Connection, keys: list[str]) -> dict[str, OwnershipOut]:
    """What is known about each company. A person's correction wins over the checks."""
    known: dict[str, dict[str, Any]] = {key: {} for key in keys}
    checks = conn.execute(
        """SELECT k.*,
                  (SELECT coalesce(json_agg(e ORDER BY e.position), '[]')
                   FROM ownership_evidence e WHERE e.check_id = k.id) AS evidence,
                  (SELECT coalesce(json_agg(s ORDER BY s.position), '[]')
                   FROM ownership_check_sources s WHERE s.check_id = k.id) AS sources
           FROM ownership_checks k WHERE k.is_current AND k.subject_key = ANY(%s)""",
        (keys,),
    )
    for row in checks:
        known[row["subject_key"]] = {
            "ownership": row["ownership"],
            "parent_name": row["parent_name"],
            "checked_at": row["finished_at"],
            "checked_ownership": row["ownership"],
            "checked_parent_name": row["parent_name"],
            "confidence": row["confidence"],
            "reason": row["reason"],
            "evidence": row["evidence"],
            "sources": row["sources"],
        }
    newest = conn.execute(
        """SELECT DISTINCT ON (subject_key) subject_key, status, error FROM ownership_checks
           WHERE subject_key = ANY(%s) ORDER BY subject_key, created_at DESC""",
        (keys,),
    )
    for row in newest:
        known[row["subject_key"]] |= {
            "is_checking": row["status"] in ("queued", "checking"),
            "error": row["error"],
        }
    corrections = conn.execute(
        """SELECT DISTINCT ON (subject_key) * FROM ownership_corrections
           WHERE subject_key = ANY(%s) ORDER BY subject_key, id DESC""",
        (keys,),
    )
    for row in corrections:
        if row["ownership"]:
            known[row["subject_key"]] |= {
                "ownership": row["ownership"],
                "parent_name": row["parent_name"],
                "is_manual": True,
                "note": row["note"],
                "decided_at": row["created_at"],
            }
    return {key: OwnershipOut.model_validate(values) for key, values in known.items()}


def lead_key(conn: Connection, vertical: str, business_id: UUID) -> str | None:
    lead = _lead(conn, vertical, business_id)
    return f"directory:{lead['directory']}:{lead['match_key']}" if lead else None


def company_key(conn: Connection, slug: str) -> str | None:
    """None for the fictional samples too: they are never looked up."""
    row = conn.execute(
        f"""SELECT {COMPANY_KEY} AS key FROM companies c
            JOIN prospects p ON p.company_id = c.id LEFT JOIN businesses b ON b.id = p.business_id
            WHERE c.slug = %s AND NOT c.is_sample""",
        (slug,),
    ).fetchone()
    return row["key"] if row else None


def correct_ownership(conn: Connection, key: str, change: OwnershipCorrection) -> OwnershipOut:
    conn.execute(
        """INSERT INTO ownership_corrections (subject_key, ownership, parent_name, note)
           VALUES (%s, %s, %s, %s)""",
        (key, change.ownership, change.parent_name, change.note),
    )
    return _ownership(conn, [key])[key]


def queue_ownership_checks(conn: Connection, keys: list[str]) -> int:
    """Queue a check for each company that has none waiting."""
    queued = conn.execute(
        """INSERT INTO ownership_checks (subject_key, name, website, location)
           SELECT DISTINCT ON (key) key, name, website, location FROM (
               SELECT 'directory:' || directory || ':' || match_key AS key, name, website,
                      address AS location, last_seen_at, min_employees FROM businesses
               UNION ALL
               SELECT 'company:' || id, name, website, location, created_at, NULL FROM companies
               WHERE NOT is_sample) known
           WHERE key = ANY(%s)
           ORDER BY key, last_seen_at DESC, website IS NULL, min_employees DESC NULLS LAST
           ON CONFLICT (subject_key) WHERE status IN ('queued', 'checking') DO NOTHING""",
        (keys,),
    )
    return queued.rowcount


def start_ownership_check(conn: Connection, key: str) -> OwnershipOut:
    queue_ownership_checks(conn, [key])
    return _ownership(conn, [key])[key]


def queue_unchecked_leads(conn: Connection, vertical: str) -> int | None:
    """Queue the vertical's potential leads that have no answer yet."""
    leads = list_leads(conn, vertical)
    if leads is None:
        return None
    ids = [
        lead.id
        for lead in leads
        if (lead.hidden_by is None or lead.status != "new") and lead.ownership.checked_at is None
    ]
    rows = conn.execute(
        f"SELECT {BUSINESS_KEY} AS key FROM businesses b WHERE id = ANY(%s)", (ids,)
    )
    return queue_ownership_checks(conn, [row["key"] for row in rows])


def claim_ownership_check(conn: Connection) -> tuple[UUID, int, Subject, str] | None:
    """Take the oldest waiting check, or one whose worker has stopped responding."""
    stale = f"started_at < now() - interval '{OWNERSHIP_STALE_MINUTES} minutes'"
    with conn.transaction():
        conn.execute(
            f"""UPDATE ownership_checks SET status = 'failed', finished_at = now(),
                       error = 'The check stopped unexpectedly several times. Try again.'
                WHERE status = 'checking' AND attempt >= %s AND {stale}""",
            (MAX_ATTEMPTS,),
        )
        row = conn.execute(
            f"""UPDATE ownership_checks
                SET status = 'checking', attempt = attempt + 1, started_at = now()
                WHERE id = (SELECT id FROM ownership_checks
                            WHERE status = 'queued' OR (status = 'checking' AND {stale})
                            ORDER BY created_at, name LIMIT 1 FOR UPDATE SKIP LOCKED)
                RETURNING *"""
        ).fetchone()
    if row is None:
        return None
    subject = Subject(
        slug=str(row["id"]), name=row["name"], website=row["website"], location=row["location"]
    )
    return row["id"], row["attempt"], subject, row["subject_key"]


def fail_ownership_check(conn: Connection, check_id: UUID, attempt: int, error: str) -> None:
    """The last answer, if there is one, stays."""
    conn.execute(
        """UPDATE ownership_checks SET status = 'failed', finished_at = now(), error = %s
           WHERE id = %s AND attempt = %s AND status = 'checking'""",
        (error, check_id, attempt),
    )


def complete_ownership_check(
    conn: Connection,
    check_id: UUID,
    attempt: int,
    analyzer: str,
    sources: Sequence[tuple[Collector, SourceFinished]],
    conclusion: OwnershipConclusion,
) -> None:
    """Store the answer with its evidence, and show it.

    An earlier conclusion stays on show when the source that supported it could not be read this
    time: that is a gap in the check, not news about the company.
    """
    found = {item.url: (event.source, item) for _, event in sources for item in event.evidence}
    unread = [
        event.source
        for _, event in sources
        if event.status not in (SourceStatus.COLLECTED, SourceStatus.EMPTY)
    ]
    with conn.transaction():
        done = conn.execute(
            """UPDATE ownership_checks SET status = 'completed', finished_at = now(),
                      analyzer = %(analyzer)s, ownership = %(ownership)s,
                      parent_name = %(parent_name)s, confidence = %(confidence)s,
                      reason = %(reason)s
               WHERE id = %(id)s AND attempt = %(attempt)s AND status = 'checking'
               RETURNING subject_key""",
            {
                **conclusion.model_dump(exclude={"citations"}),
                "id": check_id,
                "attempt": attempt,
                "analyzer": analyzer,
            },
        ).fetchone()
        if done is None:
            return  # Another worker has taken this check over.
        for position, (collector, event) in enumerate(sources):
            conn.execute(
                "INSERT INTO ownership_check_sources VALUES (%s, %s, %s, %s, %s, %s)",
                (check_id, event.source, collector.label, position, event.status, event.detail),
            )
        for position, citation in enumerate(conclusion.citations):
            source, item = found[citation.url]
            conn.execute(
                """INSERT INTO ownership_evidence
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                (
                    check_id,
                    position,
                    source,
                    item.url,
                    item.title,
                    item.publisher,
                    item.published_on,
                    item.retrieved_at,
                    citation.quote,
                ),
            )
        if conclusion.ownership is Ownership.UNKNOWN:
            keeps = conn.execute(
                """SELECT FROM ownership_checks k JOIN ownership_evidence e ON e.check_id = k.id
                   WHERE k.subject_key = %s AND k.is_current AND k.ownership <> 'unknown'
                     AND e.source = ANY(%s) LIMIT 1""",
                (done["subject_key"], unread),
            ).fetchone()
            if keeps is not None:
                return
        conn.execute(
            "UPDATE ownership_checks SET is_current = false WHERE subject_key = %s AND is_current",
            (done["subject_key"],),
        )
        conn.execute("UPDATE ownership_checks SET is_current = true WHERE id = %s", (check_id,))


# News


NEWS_WINDOW_DAYS = 180


def watched_companies(conn: Connection) -> list[Company]:
    """Every company in a vertical, pursued or not, and those added by hand."""
    rows = conn.execute(
        f"""WITH {LISTED}
            SELECT DISTINCT ON (key) key, name, location FROM (
                SELECT {BUSINESS_KEY} AS key, b.name, b.address AS location FROM listed b
                WHERE EXISTS (SELECT FROM verticals v WHERE b.naics_code = ANY(v.naics_codes))
                UNION ALL
                SELECT {COMPANY_KEY}, c.name, c.location FROM companies c
                JOIN prospects p ON p.company_id = c.id
                LEFT JOIN businesses b ON b.id = p.business_id
                WHERE NOT c.is_sample) known
            ORDER BY key"""
    )
    return [Company(row["key"], row["name"], row["location"]) for row in rows]


def news_progress(conn: Connection) -> dict[str, NewsSourceOut]:
    rows = conn.execute("SELECT * FROM news_sources ORDER BY label")
    return {row["source"]: NewsSourceOut.model_validate(row) for row in rows}


def known_articles(conn: Connection, matches: Sequence[Match]) -> set[tuple[str, str]]:
    rows = conn.execute(
        "SELECT subject_key, url FROM news_articles WHERE url = ANY(%s)",
        ([match.article.url for match in matches],),
    )
    return {(row["subject_key"], row["url"]) for row in rows}


def save_news(
    conn: Connection, source: str, label: str, batch: NewsBatch, companies: Sequence[Company]
) -> None:
    """Store new articles, and rewrite what the news reports about their companies."""
    named = {company.key: company for company in companies}
    with conn.transaction():
        changed = set()
        for key, article in batch.matches:
            stored = conn.execute(
                """INSERT INTO news_articles (subject_key, source, url, title, publisher,
                       published_on, seen_on, retrieved_at, excerpt)
                   VALUES (%(key)s, %(source)s, %(url)s, %(title)s, %(publisher)s,
                       %(published_on)s, %(seen_on)s, %(retrieved_at)s, %(excerpt)s)
                   ON CONFLICT (subject_key, url) DO NOTHING""",
                {**article.model_dump(), "key": key, "source": source},
            )
            if stored.rowcount:
                changed.add(key)
        for key in changed:
            _analyse_news(conn, named[key])
        conn.execute(
            """INSERT INTO news_sources (source, label, read_from, read_until, is_behind)
               VALUES (%(source)s, %(label)s, %(read_from)s, %(read_until)s, %(is_behind)s)
               ON CONFLICT (source) DO UPDATE SET label = excluded.label, checked_at = now(),
                   read_from = least(news_sources.read_from, excluded.read_from),
                   read_until = excluded.read_until, is_behind = excluded.is_behind,
                   error = NULL""",
            {
                "source": source,
                "label": label,
                "read_from": batch.read_from,
                "read_until": batch.read_until,
                "is_behind": batch.is_behind,
            },
        )


def fail_news(conn: Connection, source: str, label: str, since: datetime, error: str) -> None:
    """The next attempt starts from the same place, so nothing is skipped."""
    conn.execute(
        """INSERT INTO news_sources (source, label, read_from, read_until, error)
           VALUES (%s, %s, %s, %s, %s)
           ON CONFLICT (source) DO UPDATE SET checked_at = now(), error = excluded.error""",
        (source, label, since, since, error),
    )


def _analyse_news(conn: Connection, company: Company) -> None:
    subject = Subject(slug=company.key, name=company.name, location=company.location)
    findings = RuleBasedAnalyzer().analyze(subject, _articles(conn, company.key))
    conn.execute("DELETE FROM news_findings WHERE subject_key = %s", (company.key,))
    for finding in findings:
        conn.execute(
            """WITH f AS (
                   INSERT INTO news_findings (subject_key, category, statement, published_on,
                                              confidence, confidence_reason)
                   VALUES (%(key)s, %(category)s, %(statement)s, %(published_on)s,
                           %(confidence)s, %(confidence_reason)s)
                   RETURNING id)
               INSERT INTO news_finding_articles
               SELECT f.id, a.id FROM f, news_articles a
               WHERE a.subject_key = %(key)s AND a.url = ANY(%(evidence_urls)s)""",
            {**finding.model_dump(), "key": company.key},
        )


def _articles(conn: Connection, key: str) -> list[Evidence]:
    rows = conn.execute(
        """SELECT *, 'news' AS kind FROM news_articles WHERE subject_key = %s
           AND coalesce(published_on, seen_on, retrieved_at::date) > current_date - %s::int
           ORDER BY coalesce(published_on, seen_on) DESC NULLS LAST, url""",
        (key, NEWS_WINDOW_DAYS),
    )
    return [Evidence.model_validate(row) for row in rows]


def stored_news(conn: Connection, key: str | None) -> list[Evidence] | None:
    """Articles that name the company. None when no source has been read at all."""
    read = conn.execute("SELECT FROM news_sources WHERE read_until > read_from LIMIT 1").fetchone()
    return _articles(conn, key) if key and read is not None else None


def vertical_news(conn: Connection, vertical: str) -> NewsOut | None:
    """News about the vertical's potential leads and prospects, latest first."""
    leads = list_leads(conn, vertical)
    if leads is None:
        return None
    shown = {
        lead.id: lead
        for lead in leads
        if lead.status == "prospect" or (lead.status == "new" and lead.hidden_by is None)
    }
    keys = conn.execute(
        f"SELECT b.id, {BUSINESS_KEY} AS key FROM businesses b WHERE b.id = ANY(%s)",
        (list(shown),),
    )
    companies = {row["key"]: (shown[row["id"]].name, shown[row["id"]].company_slug) for row in keys}
    by_hand = conn.execute(
        """SELECT c.name, c.slug, 'company:' || c.id AS key FROM prospects p
           JOIN companies c ON c.id = p.company_id JOIN verticals v ON v.id = p.vertical_id
           WHERE v.slug = %s AND p.business_id IS NULL""",
        (vertical,),
    )
    companies |= {row["key"]: (row["name"], row["slug"]) for row in by_hand}
    return _news(conn, companies)


def prospect_news(conn: Connection, slug: str) -> NewsOut | None:
    key, company = company_key(conn, slug), get_prospect(conn, slug)
    if key is None or company is None:
        return None
    return _news(conn, {key: (company.name, slug)})


def _news(conn: Connection, companies: dict[str, tuple[str, str | None]]) -> NewsOut:
    articles = {
        row["id"]: row
        for row in conn.execute(
            """SELECT *, 'news' AS kind FROM news_articles WHERE subject_key = ANY(%s)
               ORDER BY coalesce(published_on, seen_on) DESC NULLS LAST, title""",
            (list(companies),),
        )
    }
    findings = conn.execute(
        """SELECT f.*, r.finding_id IS NOT NULL AS is_reason_to_call,
                  (SELECT array_agg(article_id) FROM news_finding_articles
                   WHERE finding_id = f.id) AS article_ids
           FROM news_findings f LEFT JOIN reasons_to_call r ON r.finding_id = f.id
           WHERE f.subject_key = ANY(%s)""",
        (list(companies),),
    ).fetchall()
    cited = {article_id for row in findings for article_id in row["article_ids"]}

    def latest(items: list[EvidenceOut]) -> date:
        return max((d for i in items if (d := i.published_on or i.seen_on)), default=date.min)

    found = []
    for key, (name, slug) in companies.items():
        reported = [
            FindingOut(
                **f,
                evidence=[
                    EvidenceOut.model_validate(articles[a])
                    for a in articles
                    if a in f["article_ids"]
                ],
            )
            for f in findings
            if f["subject_key"] == key
        ]
        reported.sort(key=lambda f: latest(f.evidence), reverse=True)
        mentions = [
            EvidenceOut.model_validate(a)
            for a in articles.values()
            if a["subject_key"] == key and a["id"] not in cited
        ]
        if reported or mentions:
            found.append(
                CompanyNews(name=name, company_slug=slug, findings=reported, mentions=mentions)
            )

    def order(company: CompanyNews) -> tuple[bool, date]:
        everything = [e for f in company.findings for e in f.evidence] + company.mentions
        return any(f.is_reason_to_call for f in company.findings), latest(everything)

    return NewsOut(
        companies=sorted(found, key=order, reverse=True),
        sources=list(news_progress(conn).values()),
    )


# Runs, as read by the API


def enqueue_run(conn: Connection, slug: str) -> UUID | None:
    """Queue a run, or return the one already active. None when there is no such company."""
    row = conn.execute(
        """INSERT INTO research_runs (company_id) SELECT id FROM companies WHERE slug = %(slug)s
           ON CONFLICT (company_id) WHERE status IN ('queued', 'collecting', 'analyzing')
           DO UPDATE SET company_id = excluded.company_id
           RETURNING id""",
        {"slug": slug},
    ).fetchone()
    return row["id"] if row else None


def list_runs(conn: Connection, slug: str | None = None, limit: int = 30) -> list[RunSummary]:
    rows = conn.execute(
        RUN_COLUMNS
        + """WHERE %(slug)s::text IS NULL OR c.slug = %(slug)s
             ORDER BY r.created_at DESC LIMIT %(limit)s""",
        {"slug": slug, "limit": limit},
    )
    return [RunSummary.model_validate(row) for row in rows]


def get_run(conn: Connection, run_id: UUID) -> RunDetail | None:
    run = conn.execute(RUN_COLUMNS + "WHERE r.id = %s", (run_id,)).fetchone()
    if run is None:
        return None
    sources = conn.execute(
        "SELECT * FROM research_run_sources WHERE run_id = %s ORDER BY position", (run_id,)
    ).fetchall()
    evidence_count = conn.execute(
        "SELECT count(*) AS n FROM evidence WHERE run_id = %s", (run_id,)
    ).fetchall()[0]["n"]
    findings = conn.execute(
        """SELECT f.*, EXISTS (
               SELECT FROM reasons_to_call r WHERE r.finding_id = f.id) AS is_reason_to_call
           FROM findings f WHERE f.run_id = %s
           ORDER BY f.published_on DESC NULLS LAST, f.statement""",
        (run_id,),
    ).fetchall()
    cited: dict[UUID, list[EvidenceOut]] = {}
    for row in conn.execute(
        """SELECT fe.finding_id, e.* FROM finding_evidence fe
           JOIN evidence e ON e.id = fe.evidence_id
           WHERE e.run_id = %s ORDER BY e.published_on NULLS LAST, e.url""",
        (run_id,),
    ):
        cited.setdefault(row["finding_id"], []).append(EvidenceOut.model_validate(row))
    return RunDetail(
        **run,
        sources=[SourceOut.model_validate(s) for s in sources],
        evidence_count=evidence_count,
        findings=[FindingOut(**f, evidence=cited[f["id"]]) for f in findings],
    )


# Runs, as worked on by the worker


def claim_run(conn: Connection) -> tuple[UUID, int, Subject] | None:
    """Take the oldest waiting run, or one whose worker has stopped responding."""
    with conn.transaction():
        conn.execute(
            """UPDATE research_runs SET status = 'failed', finished_at = now(),
                      error = 'Research stopped unexpectedly several times. Try again.'
               WHERE status IN ('collecting', 'analyzing') AND attempt >= %s
                 AND heartbeat_at < now() - make_interval(secs => %s)""",
            (MAX_ATTEMPTS, STALE_AFTER_SECONDS),
        )
        run = conn.execute(
            """UPDATE research_runs SET status = 'collecting', attempt = attempt + 1,
                      started_at = now(), heartbeat_at = now()
               WHERE id = (
                   SELECT id FROM research_runs
                   WHERE status = 'queued' OR (status IN ('collecting', 'analyzing')
                         AND heartbeat_at < now() - make_interval(secs => %s))
                   ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
               RETURNING id, attempt, company_id""",
            (STALE_AFTER_SECONDS,),
        ).fetchone()
        if run is None:
            return None
        # A restarted run begins again, without leftovers from the earlier attempt.
        conn.execute("DELETE FROM findings WHERE run_id = %s", (run["id"],))
        conn.execute("DELETE FROM evidence WHERE run_id = %s", (run["id"],))
        conn.execute("DELETE FROM research_run_sources WHERE run_id = %s", (run["id"],))
        company = conn.execute(
            "SELECT slug, name, website, ticker, location, is_sample FROM companies WHERE id = %s",
            (run["company_id"],),
        ).fetchone()
    return run["id"], run["attempt"], Subject.model_validate(company)


class ClaimedRun:
    """Writes for one attempt at a run. Every write first confirms the attempt still owns it."""

    def __init__(self, conn: Connection, run_id: UUID, attempt: int) -> None:
        self._conn = conn
        self.run_id = run_id
        self._attempt = attempt

    def _set(self, assignments: str, **values: Any) -> None:
        updated = self._conn.execute(
            f"UPDATE research_runs SET heartbeat_at = now() {assignments} "
            "WHERE id = %(id)s AND attempt = %(attempt)s "
            "AND status IN ('collecting', 'analyzing')",
            {"id": self.run_id, "attempt": self._attempt, **values},
        )
        if updated.rowcount == 0:
            raise LostRun(self.run_id)

    def heartbeat(self) -> None:
        with self._conn.transaction():
            self._set("")

    def plan_sources(self, collectors: Sequence[Collector]) -> None:
        with self._conn.transaction():
            self._set("")
            for position, collector in enumerate(collectors):
                self._conn.execute(
                    "INSERT INTO research_run_sources VALUES (%s, %s, %s, %s, %s)",
                    (self.run_id, collector.name, collector.label, position, SourceStatus.PENDING),
                )

    def source_started(self, source: str) -> None:
        with self._conn.transaction():
            self._set("")
            self._update_source(source, SourceStatus.COLLECTING, "")

    def source_finished(self, event: SourceFinished) -> None:
        with self._conn.transaction():
            self._set("")
            self._update_source(event.source, event.status, event.detail)
            for item in event.evidence:
                # The first source to capture a URL keeps it.
                self._conn.execute(
                    """INSERT INTO evidence (run_id, source, kind, url, title, publisher,
                                             published_on, seen_on, retrieved_at, excerpt,
                                             source_codes)
                       VALUES (%(run_id)s, %(source)s, %(kind)s, %(url)s, %(title)s, %(publisher)s,
                               %(published_on)s, %(seen_on)s, %(retrieved_at)s, %(excerpt)s,
                               %(source_codes)s)
                       ON CONFLICT (run_id, url) DO NOTHING""",
                    {**item.model_dump(), "run_id": self.run_id, "source": event.source},
                )

    def _update_source(self, source: str, status: SourceStatus, detail: str) -> None:
        self._conn.execute(
            "UPDATE research_run_sources SET status = %s, detail = %s "
            "WHERE run_id = %s AND source = %s",
            (status, detail, self.run_id, source),
        )

    def start_analysis(self, analyzer: str) -> list[Evidence]:
        """Move on to analysis and return the evidence as stored."""
        with self._conn.transaction():
            self._set(", status = 'analyzing', analyzer = %(analyzer)s", analyzer=analyzer)
            rows = self._conn.execute(
                "SELECT * FROM evidence WHERE run_id = %s ORDER BY retrieved_at, url",
                (self.run_id,),
            ).fetchall()
        return [Evidence.model_validate(row) for row in rows]

    def complete(self, findings: list[Finding]) -> None:
        with self._conn.transaction():
            self._set(", status = 'completed', finished_at = now()")
            for finding in findings:
                self._conn.execute(
                    """WITH f AS (
                           INSERT INTO findings (run_id, category, statement, published_on,
                                                 confidence, confidence_reason)
                           VALUES (%(run_id)s, %(category)s, %(statement)s, %(published_on)s,
                                   %(confidence)s, %(confidence_reason)s)
                           RETURNING id)
                       INSERT INTO finding_evidence
                       SELECT f.id, e.id FROM f, evidence e
                       WHERE e.run_id = %(run_id)s AND e.url = ANY(%(evidence_urls)s)""",
                    {**finding.model_dump(), "run_id": self.run_id},
                )

    def fail(self, error: str) -> None:
        with self._conn.transaction():
            self._set(", status = 'failed', finished_at = now(), error = %(error)s", error=error)
