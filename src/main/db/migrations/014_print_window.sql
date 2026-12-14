-- The printable window, replacing the single symmetric margin.
--
-- A thermal printer's page and the strip it can actually burn are different
-- rectangles, and the strip is not always centred: insetting the slip evenly
-- fixed one printer's left edge and pushed another's right edge off the paper.
-- These two numbers describe the window directly, and the test slip's ruler is
-- how a shop measures them instead of guessing.
--
-- A shop that had already tuned the old rc_side_mm keeps that offset; the
-- reader falls back to it when rc_left_mm is absent.

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('rc_print_width_mm', '68'),
  ('rc_left_mm',        '5');
