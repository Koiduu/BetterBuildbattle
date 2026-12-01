-- Speed Builders: a player clearing their own best on a build (/bb pb reset), e.g. after the mod filed a time under
-- the wrong build. Games played before the reset don't set a best on that build again, so a game still waiting to
-- upload on the player's PC can't bring the wrong time back. Safe to re-run (every boot runs migrations from 003 on).

CREATE TABLE IF NOT EXISTS spb_best_resets (
  user_id    BIGINT NOT NULL REFERENCES users ON DELETE CASCADE,
  build_id   TEXT NOT NULL,
  removed_ms INT,                                   -- the best that was cleared, if there was one
  reset_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, build_id)
);
