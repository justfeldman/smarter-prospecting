-- Businesses in more than one country. Everything until now was in Canada.
ALTER TABLE companies
    ADD COLUMN country text NOT NULL DEFAULT 'CA' CHECK (country ~ '^[A-Z]{2}$');
ALTER TABLE directory_listings
    ADD COLUMN country text NOT NULL DEFAULT 'CA' CHECK (country ~ '^[A-Z]{2}$');

-- Each country's directory is read by itself, so the newest reading is one per country.
DROP INDEX directory_listings_by_reading;
CREATE INDEX directory_listings_by_reading ON directory_listings (country, seen_at);
