/**
 * The file that Prospect Map kept its data in before this database. The app still reads one, once,
 * and the preview still works with one in the browser's memory.
 */

/** What brings a file from any earlier version up to date. */
export const MIGRATIONS = [
  // 1: companies and lists. The first release had no version number, hence IF NOT EXISTS.
  `
      CREATE TABLE IF NOT EXISTS companies (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, naics INTEGER, activity TEXT, staff TEXT,
        phone TEXT, website TEXT, email TEXT, address TEXT NOT NULL, area TEXT,
        lng REAL NOT NULL, lat REAL NOT NULL,
        -- When the directory last contained it. Saved companies are kept after they leave it.
        seen_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS lists (
        id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        is_daily INTEGER NOT NULL, created_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS list_companies (
        list_id INTEGER NOT NULL REFERENCES lists ON DELETE CASCADE,
        company_id TEXT NOT NULL REFERENCES companies,
        PRIMARY KEY (list_id, company_id)
      ) STRICT;
  `,
  // 2: research, contacts and notes.
  `
      CREATE TABLE research (
        company_id TEXT PRIMARY KEY REFERENCES companies,
        status TEXT NOT NULL CHECK (status IN ('queued', 'done', 'unavailable')),
        finished_at TEXT, reason TEXT,
        -- Findings as JSON, without people.
        findings TEXT
      ) STRICT;
      CREATE TABLE contacts (
        id INTEGER PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies,
        name TEXT NOT NULL COLLATE NOCASE, title TEXT, email TEXT, phone TEXT,
        source_url TEXT, is_edited INTEGER NOT NULL,
        -- Kept when removed, so that research does not bring the person back.
        is_removed INTEGER NOT NULL DEFAULT 0,
        UNIQUE (company_id, name)
      ) STRICT;
      CREATE TABLE notes (company_id TEXT PRIMARY KEY REFERENCES companies, text TEXT NOT NULL) STRICT;
  `,
  // 3: from one city's directory to Canada, and from openings for AI to fit for video ads.
  `
      ALTER TABLE companies ADD COLUMN segment TEXT NOT NULL DEFAULT 'other';
      ALTER TABLE companies ADD COLUMN locations INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE companies ADD COLUMN city TEXT;
      ALTER TABLE companies ADD COLUMN province TEXT;
      -- An empty date makes the app read the new directory at once. Saved companies stay.
      UPDATE companies SET city = 'Mississauga', province = 'ON', seen_at = '';
      ALTER TABLE companies DROP COLUMN naics;
      ALTER TABLE companies DROP COLUMN staff;
      ALTER TABLE companies DROP COLUMN area;
      DELETE FROM companies WHERE id NOT IN (
        SELECT company_id FROM list_companies UNION SELECT company_id FROM research
        UNION SELECT company_id FROM contacts UNION SELECT company_id FROM notes);
      UPDATE research SET findings = json_remove(findings, '$.signals') WHERE findings IS NOT NULL;
      CREATE TABLE checks (
        company_id TEXT PRIMARY KEY REFERENCES companies,
        status TEXT NOT NULL CHECK (status IN ('queued', 'done', 'unavailable')),
        finished_at TEXT, reason TEXT, evidence TEXT
      ) STRICT;
      -- What the user found out. It outranks what we read.
      CREATE TABLE answers (
        company_id TEXT NOT NULL REFERENCES companies,
        question TEXT NOT NULL CHECK (question IN ('ads', 'footage', 'capacity')),
        answer TEXT NOT NULL CHECK (answer IN ('yes', 'no')),
        PRIMARY KEY (company_id, question)
      ) STRICT;
      CREATE TABLE pipeline (
        company_id TEXT PRIMARY KEY REFERENCES companies,
        stage TEXT NOT NULL CHECK (stage IN
          ('research', 'qualified', 'contact', 'ready', 'contacted', 'notFit')),
        follow_up TEXT, changed_at TEXT NOT NULL
      ) STRICT;
      ALTER TABLE list_companies ADD COLUMN is_top INTEGER NOT NULL DEFAULT 0;
  `,
  // 4: more than one country.
  "ALTER TABLE companies ADD COLUMN country TEXT NOT NULL DEFAULT 'CA'",
  // 5: outreach. The list of statuses grew, which SQLite can only do with a new table.
  `
      ALTER TABLE pipeline RENAME TO old_pipeline;
      CREATE TABLE pipeline (
        company_id TEXT PRIMARY KEY REFERENCES companies,
        stage TEXT NOT NULL, follow_up TEXT, changed_at TEXT NOT NULL
      ) STRICT;
      INSERT INTO pipeline SELECT * FROM old_pipeline;
      DROP TABLE old_pipeline;
      CREATE TABLE outreach (
        company_id TEXT NOT NULL REFERENCES companies, at TEXT NOT NULL,
        kind TEXT NOT NULL, text TEXT NOT NULL, reason TEXT, PRIMARY KEY (company_id, at)
      ) STRICT;
      CREATE TABLE sender (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        name TEXT NOT NULL, email TEXT NOT NULL, business TEXT NOT NULL, address TEXT NOT NULL
      ) STRICT;
  `,
  // 6: the engine that opens new areas.
  `
      CREATE TABLE growth_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1), is_on INTEGER NOT NULL,
        rounds_per_day INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE growth_rounds (
        at TEXT PRIMARY KEY, country TEXT NOT NULL, region TEXT NOT NULL, segment TEXT NOT NULL,
        reason TEXT NOT NULL, is_new_ground INTEGER NOT NULL, sites INTEGER NOT NULL,
        strong INTEGER NOT NULL, people INTEGER NOT NULL, picked INTEGER NOT NULL, problem TEXT
      ) STRICT;
  `,
];
