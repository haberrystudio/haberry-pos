-- "Peshgi" sat too close to customer "Udhaar" in the interface. Staff say
-- "advance" anyway, and it cannot be mistaken for anything else.
UPDATE expense_categories SET name = 'Staff Advance' WHERE name = 'Staff Peshgi';

-- Daily attendance marking is not how a shop this size works. Days worked are
-- entered once, at payout. The attendance table stays for history but nothing
-- writes to it any more.
