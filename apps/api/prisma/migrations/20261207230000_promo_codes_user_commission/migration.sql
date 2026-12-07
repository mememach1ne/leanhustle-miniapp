-- Personal commission for a client (friends: 0%). NULL = usual commission + loyalty.
ALTER TABLE users ADD COLUMN IF NOT EXISTS commission_percent DECIMAL(5,2);

-- Promo codes that lower the commission (giveaways in the channel).
CREATE TABLE IF NOT EXISTS promo_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) NOT NULL UNIQUE,
  -- minus: commission − value percentage points; set: commission becomes value %.
  kind VARCHAR(8) NOT NULL,
  value DECIMAL(5,2) NOT NULL,
  max_activations INTEGER,
  activations INTEGER NOT NULL DEFAULT 0,
  orders_per_activation INTEGER NOT NULL DEFAULT 1,
  expires_at TIMESTAMPTZ(6),
  note VARCHAR(200),
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS promo_activations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  promo_id UUID NOT NULL REFERENCES promo_codes(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  orders_left INTEGER NOT NULL,
  activated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT promo_activations_promo_user_key UNIQUE (promo_id, user_id)
);
CREATE INDEX IF NOT EXISTS promo_activations_user_idx ON promo_activations(user_id);

-- Which promo activation an order used (given back if the order is cancelled).
ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_activation_id UUID;
