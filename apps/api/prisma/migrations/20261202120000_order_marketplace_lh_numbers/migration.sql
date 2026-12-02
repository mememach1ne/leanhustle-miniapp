-- Marketplace of an order (Poizon by default) + new «LH-1078» numbering.
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "marketplace" VARCHAR(16) NOT NULL DEFAULT 'poizon';

-- The LH sequence continues after L077: the first new order is LH-1078.
INSERT INTO "order_sequences" ("prefix", "last_value", "created_at", "updated_at")
VALUES ('LH', 1077, NOW(), NOW())
ON CONFLICT ("prefix") DO NOTHING;
