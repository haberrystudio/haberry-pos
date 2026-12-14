-- Receipt appearance.
--
-- These live in `settings` rather than as columns on `business` because they
-- are taste- and printer-level choices a shopkeeper changes while holding a
-- test print, not part of the shop's identity. INSERT OR IGNORE so an upgrade
-- never overwrites a shop that has already tuned them.

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('rc_show_name',    'true'),
  ('rc_show_address', 'true'),
  ('rc_show_phone',   'true'),
  ('rc_show_policy',  'true'),
  ('rc_policy1',      'Exchange within 7 days with this receipt'),
  ('rc_policy2',      'Sale items and used sets are not returnable'),
  -- Paper width in millimetres, and the unprintable edge to keep clear on each
  -- side. A thermal head cannot reach the very edge of the roll, so printing
  -- from x=0 clipped the left of every line. 4 mm suits an 80 mm roll.
  ('rc_paper_mm',     '80'),
  ('rc_side_mm',      '4');
