-- Long runs of very fast clicking that a mod user's own client measured (mod/core/.../game/ClickWatch.java).
-- Private: AspireBot reads new rows (GET /sightings/cps-flags) and tells the owner. Nothing public reads them.
-- Numbered 021 so it can't clash with 020 on fix/spb-wrong-pb-and-reset. Safe to re-run.
CREATE TABLE IF NOT EXISTS cps_flags (
  id               BIGSERIAL PRIMARY KEY,
  user_id          BIGINT NOT NULL REFERENCES users ON DELETE CASCADE,
  mc_name          CITEXT NOT NULL,
  mode             TEXT,
  started_at       TIMESTAMPTZ NOT NULL,
  seconds          INT NOT NULL,
  clicks           INT NOT NULL,
  avg_cps          REAL NOT NULL,
  min_cps          INT NOT NULL,
  max_cps          INT NOT NULL,
  interval_mean_ms REAL NOT NULL,
  interval_sd_ms   REAL NOT NULL,
  mod_version      TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, started_at)
);
CREATE INDEX IF NOT EXISTS cps_flags_name ON cps_flags (mc_name, created_at DESC);
