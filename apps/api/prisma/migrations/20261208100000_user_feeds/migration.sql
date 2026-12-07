-- The client's «Для вас» feed is kept until they press «Обновить» (a new seed),
-- so reloading the page doesn't lose the card they were looking at.
CREATE TABLE IF NOT EXISTS user_feeds (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  seed VARCHAR(16) NOT NULL,
  ids TEXT[] NOT NULL DEFAULT '{}',
  gift_seed VARCHAR(16),
  gift_ids TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
