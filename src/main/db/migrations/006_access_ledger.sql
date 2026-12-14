-- Staff advances show up in the Kharcha list so the owner sees money leaving
-- the drawer — but they are NOT a cost. The salary that repays them already is,
-- and counting both would understate profit twice over. The
-- is_owner_withdrawal flag means exactly that: shown, not counted in P&L.
INSERT INTO expense_categories (name, is_owner_withdrawal, sort_order)
VALUES ('Staff Peshgi', 1, 9);
