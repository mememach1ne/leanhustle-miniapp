-- Shop search over the whole catalog: brand per card, trigram index over
-- title + article + brand, cached query parses, crawl progress.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS brand VARCHAR(64);
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS search_text TEXT
  GENERATED ALWAYS AS (lower(title || ' ' || coalesce(article, '') || ' ' || coalesce(brand, ''))) STORED;
CREATE INDEX IF NOT EXISTS catalog_products_search_trgm_idx ON catalog_products USING gin (search_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS catalog_products_brand_idx ON catalog_products (brand);

CREATE TABLE IF NOT EXISTS catalog_query_cache (
  query       VARCHAR(200) PRIMARY KEY,
  parsed      JSONB        NOT NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS catalog_crawl_state (
  id                INT          PRIMARY KEY DEFAULT 1,
  position          INT          NOT NULL DEFAULT 0,
  cycle_started_at  TIMESTAMPTZ,
  cycle_finished_at TIMESTAMPTZ,
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now()
);
INSERT INTO catalog_crawl_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
