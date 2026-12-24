-- Which ad an order came from (only for people who said yes to cookies; empty text: agreed, no ad), and our own daily counts.
-- `acts` holds numbers only: no visitor id, no address, no contact. Rows older than 12 months are erased by the landing worker.
ALTER TABLE leads ADD COLUMN ad_source TEXT;
ALTER TABLE leads ADD COLUMN paid_amount INTEGER;
CREATE TABLE IF NOT EXISTS acts (
  day TEXT NOT NULL, event TEXT NOT NULL, product TEXT NOT NULL, path TEXT NOT NULL, campaign TEXT NOT NULL, ad TEXT NOT NULL DEFAULT '',
  n INTEGER NOT NULL DEFAULT 0, told INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event, product, path, campaign, ad)
) WITHOUT ROWID;
