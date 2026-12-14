-- Returns stop being written back onto the bill that sold the goods.
--
-- Until now a return reduced the original invoice's total and profit, which
-- moved money backwards in time: goods sold on the 23rd and returned on the
-- 25th made the 23rd's takings shrink two days later, after that day had been
-- counted and closed. Reports now subtract a return on the day it happened.
--
-- Bills that were already altered are put back to what they were issued at,
-- otherwise their returns would be counted twice: once in the reduced bill and
-- again on the return's own date. The returns table holds what to add back, so
-- this is exact rather than a guess.

UPDATE invoices
   SET total  = total  + (SELECT COALESCE(SUM(refund_amount), 0) FROM returns WHERE invoice_id = invoices.id),
       profit = profit - (SELECT COALESCE(SUM(refund_profit), 0) FROM returns WHERE invoice_id = invoices.id)
 WHERE id IN (SELECT invoice_id FROM returns);
