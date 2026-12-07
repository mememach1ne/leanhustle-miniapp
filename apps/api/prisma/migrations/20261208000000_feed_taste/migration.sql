-- «Для вас» feed: what a card is (from its title) and what each client looked at.
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS item_type VARCHAR(16);
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS audience VARCHAR(8);

CREATE TABLE IF NOT EXISTS user_product_events (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- view | search | photo
  kind VARCHAR(8) NOT NULL,
  spu_id VARCHAR(32),
  brand VARCHAR(64),
  item_type VARCHAR(16),
  audience VARCHAR(8),
  price_usd DECIMAL(10,2),
  query VARCHAR(200),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_product_events_user_idx ON user_product_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS user_product_events_created_idx ON user_product_events(created_at);
