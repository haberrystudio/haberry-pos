-- A handset is a unique unit, not a quantity, so it cannot live in `products`.
-- The bill line points at the unit instead, which is what lets an IMEI be
-- traced from purchase to sale to a return months later.
ALTER TABLE invoice_items ADD COLUMN handset_unit_id INTEGER REFERENCES handset_units(id);
CREATE INDEX idx_invoice_items_handset ON invoice_items (handset_unit_id);
