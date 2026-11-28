-- Crews: a named team of up to 20 players (CREW_MAX_MEMBERS) with a short tag like [ASP].
-- Free for everyone; one crew per player. Owner and officers invite and kick; the owner can hand over.
-- Later work can point LFG lobbies and per-team Discord voice channels at crews.id.
-- Safe to re-run (every boot runs migrations from 003 on). Numbered 019: 017 and 018 are kept for GTB cheater spotting and 3D replays.

CREATE TABLE IF NOT EXISTS crews (
  id          BIGSERIAL PRIMARY KEY,
  name        CITEXT UNIQUE NOT NULL CHECK (length(name) BETWEEN 3 AND 24),
  tag         CITEXT UNIQUE NOT NULL CHECK (tag ~ '^[A-Za-z0-9]{2,5}$'),
  color       CHAR(1) NOT NULL DEFAULT 'b' CHECK (color ~ '^[0-9a-f]$'),   -- a Minecraft colour code, so the mod can show it
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 200),
  invite_code TEXT UNIQUE NOT NULL,
  banner      TEXT,                                                       -- cosmetic, shown while the owner has a paid plan
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The primary key on user_id is the "one crew per player" rule.
CREATE TABLE IF NOT EXISTS crew_members (
  user_id   BIGINT PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  crew_id   BIGINT NOT NULL REFERENCES crews ON DELETE CASCADE,
  role      TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'officer', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crew_members_crew_idx ON crew_members (crew_id);
CREATE UNIQUE INDEX IF NOT EXISTS crew_members_one_owner_idx ON crew_members (crew_id) WHERE role = 'owner';

-- When an owner's account goes away, the longest-serving officer (else member) takes over; an empty crew is removed.
CREATE OR REPLACE FUNCTION crew_owner_left() RETURNS trigger AS $$
DECLARE heir BIGINT;
BEGIN
  SELECT user_id INTO heir FROM crew_members WHERE crew_id = OLD.crew_id
  ORDER BY (role = 'officer') DESC, joined_at LIMIT 1;
  IF heir IS NULL THEN
    DELETE FROM crews WHERE id = OLD.crew_id;
  ELSE
    UPDATE crew_members SET role = 'owner' WHERE user_id = heir;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS crew_owner_left ON crew_members;
CREATE TRIGGER crew_owner_left AFTER DELETE ON crew_members
  FOR EACH ROW WHEN (OLD.role = 'owner') EXECUTE FUNCTION crew_owner_left();

-- Recent activity on the crew page: joined, left, kicked, promoted, demoted, owner, renamed, created, challenge.
CREATE TABLE IF NOT EXISTS crew_events (
  id       BIGSERIAL PRIMARY KEY,
  crew_id  BIGINT NOT NULL REFERENCES crews ON DELETE CASCADE,
  kind     TEXT NOT NULL,
  actor    TEXT,               -- Minecraft names, kept as text so the history survives account deletion
  target   TEXT,
  detail   TEXT,
  at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crew_events_crew_idx ON crew_events (crew_id, at DESC);

-- Player reports about a crew's name, tag or description. Reviewed in the admin panel.
CREATE TABLE IF NOT EXISTS crew_reports (
  id          BIGSERIAL PRIMARY KEY,
  crew_id     BIGINT NOT NULL REFERENCES crews ON DELETE CASCADE,
  reporter_id BIGINT REFERENCES users ON DELETE SET NULL,
  reason      TEXT NOT NULL CHECK (length(reason) <= 300),
  status      TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'dismissed', 'actioned')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crew_reports_status_idx ON crew_reports (status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS crew_reports_once_idx ON crew_reports (crew_id, reporter_id) WHERE status = 'new';

-- One crew challenge a week, picked from crew_weekly_pool in achievements.yaml.
CREATE TABLE IF NOT EXISTS crew_weekly_challenges (
  week_start DATE PRIMARY KEY,
  id         TEXT NOT NULL,
  text       TEXT NOT NULL,
  xp         INT  NOT NULL,
  target     INT  NOT NULL
);
CREATE TABLE IF NOT EXISTS crew_weekly_results (
  crew_id      BIGINT NOT NULL REFERENCES crews ON DELETE CASCADE,
  week_start   DATE NOT NULL,
  progress     INT NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  PRIMARY KEY (crew_id, week_start)
);
