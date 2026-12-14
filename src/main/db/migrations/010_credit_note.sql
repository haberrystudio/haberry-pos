-- What the debt is for. The bill it came from already says which items went
-- out; this is the human sentence beside it — "for his son's phone", "took the
-- charger too" — the thing a shopkeeper actually remembers a debt by.
ALTER TABLE receivables ADD COLUMN note TEXT;
