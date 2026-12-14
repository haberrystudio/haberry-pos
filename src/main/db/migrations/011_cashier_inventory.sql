-- A cashier sells; they do not change what the shop owns. Adding stock, editing
-- an item, creating a category or entering a handset all alter the inventory
-- the owner is accountable for, so they move behind the owner's login.
UPDATE roles
   SET permissions = '{"sell":true,"give_udhaar":true,"price_override":true,"day_close":true,"view_reports":false,"edit_bill":false,"manage_products":false,"admin":false}'
 WHERE name = 'cashier';
