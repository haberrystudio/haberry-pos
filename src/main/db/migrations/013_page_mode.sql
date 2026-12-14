-- How the page is described to the printer.
--
--   'measured' - the receipt is measured and an exact custom page is requested,
--                so the roll is cut to the content and no paper is wasted.
--   'printer'  - no page size is sent and the driver uses its own. Slower and
--                wastes a little paper, but some thermal drivers refuse a
--                custom size and feed a blank page instead.

INSERT OR IGNORE INTO settings (key, value) VALUES ('print_page_mode', 'measured');
