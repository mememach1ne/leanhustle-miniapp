-- Small app-wide switches set from the admin panel (season_mode: auto | off | newyear).
CREATE TABLE IF NOT EXISTS app_flags (
  key VARCHAR(64) PRIMARY KEY,
  value VARCHAR(256) NOT NULL,
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
