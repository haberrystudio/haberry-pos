-- The page setting moves from one global value to one per printer.
--
-- A shared setting meant that working around an awkward printer silently
-- changed how every other one printed: switching the Black Copper to the
-- driver's own paper size also made the Speed-X eject a blank page before each
-- receipt, and ruined label stickers, which are cut to a size the shop measured
-- by hand.
--
-- The old key is removed rather than migrated. Its value cannot be attributed
-- to a printer after the fact, and the default is the setting that works
-- everywhere; a shop that needs another one picks it per printer, with the
-- test slip to show which.

DELETE FROM settings WHERE key = 'print_page_mode';
