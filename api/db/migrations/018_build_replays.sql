-- 3D build replays and the AI-training consent setting. Safe to re-run on every boot.
--
-- A replay is the blocks of one player's OWN plot, saved by the mod once building time is over, in the
-- "BBR1" format (api/src/lib/replayFormat.ts). Each row keeps the theme, the blocks and the crowd's score
-- together, so the table is already a clean "theme -> blocks -> score" set. Nothing trains on it: the
-- ai_training_replays view below is the only place a future export may read from, and it only ever holds
-- builds of players who opted in.

CREATE TABLE IF NOT EXISTS build_replays (
  id           TEXT PRIMARY KEY,                    -- short random id, the /b/<id> link
  user_id      BIGINT NOT NULL REFERENCES users ON DELETE CASCADE,
  match_nonce  UUID NOT NULL,                       -- the game it belongs to (matches.client_nonce)
  played_at    TIMESTAMPTZ NOT NULL,
  mode         TEXT NOT NULL CHECK (mode IN ('solo', 'teams', 'pro')),
  theme        TEXT,
  theme_key    TEXT GENERATED ALWAYS AS (lower(btrim(theme))) STORED,
  placement    SMALLINT,
  players      SMALLINT,
  score        REAL,
  crowd_score  REAL,                                -- score / (voters x 18), from the game's own row
  size_x       SMALLINT NOT NULL,
  size_y       SMALLINT NOT NULL,
  size_z       SMALLINT NOT NULL,
  block_count  INT NOT NULL,
  palette_size SMALLINT NOT NULL,
  format       SMALLINT NOT NULL DEFAULT 1,
  blocks       BYTEA NOT NULL,
  mc_version   TEXT,
  mod_version  TEXT,
  visibility   TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'unlisted', 'public')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, match_nonce)
);
CREATE INDEX IF NOT EXISTS build_replays_user_idx ON build_replays (user_id, played_at DESC);
CREATE INDEX IF NOT EXISTS build_replays_public_theme_idx ON build_replays (theme_key, crowd_score DESC NULLS LAST)
  WHERE visibility = 'public';

-- "Allow my builds to be used to train AI models": off unless the player turns it on.
ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_training_consent BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_training_consent_at TIMESTAMPTZ;

-- Every change to that setting, so it is always clear what someone agreed to and when.
CREATE TABLE IF NOT EXISTS ai_consent_log (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users ON DELETE CASCADE,
  allowed    BOOLEAN NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_consent_log_user_idx ON ai_consent_log (user_id, changed_at);

-- What a future training export could read: builds of players who said yes, and only while they still do.
-- No user id or name here, and flagged accounts are left out.
CREATE OR REPLACE VIEW ai_training_replays AS
  SELECT r.id, r.format, r.mode, r.theme, r.theme_key, r.players, r.score, r.crowd_score,
         r.size_x, r.size_y, r.size_z, r.block_count, r.blocks, r.mc_version, r.played_at
  FROM build_replays r JOIN users u ON u.id = r.user_id
  WHERE u.ai_training_consent AND NOT u.flagged;
