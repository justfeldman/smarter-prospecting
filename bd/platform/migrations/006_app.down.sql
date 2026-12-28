-- The faster check_list_limits stays: it enforces the same limits.
ALTER TABLE research_runs DROP COLUMN details;
ALTER TABLE companies DROP COLUMN notes;
DROP TABLE imports, research_queue, directory_listings;
