-- Debts that did not come from a bill.
--
-- Two things the shop does that the software could not record:
--
--   lent_cash / lent_goods - money or an item handed to someone on trust. The
--     item is often not stock at all: a charger off the owner's own desk, a
--     fan, a tool. There is nothing to take out of inventory, only something
--     owed back.
--
--   legacy - a sale that happened before this software existed. A customer who
--     is nine months into a twelve month plan has to arrive already nine months
--     in, with the real start date and the real amount already paid, or the
--     shop has to keep the old register open beside the screen.
--
-- They share a shape with every other receivable, so they share the table.
-- 'sale' is what everything created until now was.

ALTER TABLE receivables ADD COLUMN kind TEXT NOT NULL DEFAULT 'sale';
