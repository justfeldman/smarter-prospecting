-- Businesses outside Canada stay, but nothing tells them apart any more.
DROP INDEX directory_listings_by_reading;
ALTER TABLE directory_listings DROP COLUMN country;
ALTER TABLE companies DROP COLUMN country;
CREATE INDEX directory_listings_by_reading ON directory_listings (seen_at);
