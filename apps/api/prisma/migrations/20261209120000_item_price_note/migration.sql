-- What staff checks before buying an item: the client typed the price
-- (client_price) or the size isn't confirmed in stock (stock_unconfirmed).
ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS price_note VARCHAR(24);
ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS price_range VARCHAR(32);
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS price_note VARCHAR(24);
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS price_range VARCHAR(32);
