-- Which ad an order came from (only for people who said yes to cookies), and our own daily counts.
-- `acts` holds numbers only: no visitor id, no address, no contact. Rows older than 12 months are erased by the landing worker.
ALTER TABLE leads ADD COLUMN ad_source TEXT;
CREATE TABLE IF NOT EXISTS acts (
  day TEXT NOT NULL, event TEXT NOT NULL, product TEXT NOT NULL, path TEXT NOT NULL, campaign TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0, told INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event, product, path, campaign)
) WITHOUT ROWID;
