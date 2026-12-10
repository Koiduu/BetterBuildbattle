-- Speed Builders: builds without a difficulty ("window", not "window_simple") came from mods that sent the name
-- alone, so their times can't be tied to a difficulty and they showed up next to the real builds. They are moved
-- out of spb_builds / spb_personal_bests into archive tables, so they appear nowhere but are not lost. Runs once
-- (migrations run on every boot), so rows restored on purpose are not archived again.
-- To bring them back:
--   INSERT INTO spb_builds SELECT * FROM spb_builds_legacy ON CONFLICT DO NOTHING;
--   INSERT INTO spb_personal_bests SELECT * FROM spb_personal_bests_legacy ON CONFLICT DO NOTHING;
DO $$
BEGIN
  CREATE TABLE IF NOT EXISTS one_time_migrations (
    name TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  INSERT INTO one_time_migrations (name) VALUES ('023_archive_legacy_spb_builds') ON CONFLICT DO NOTHING;
  IF FOUND THEN
    CREATE TABLE IF NOT EXISTS spb_builds_legacy (LIKE spb_builds INCLUDING ALL);
    CREATE TABLE IF NOT EXISTS spb_personal_bests_legacy (LIKE spb_personal_bests INCLUDING ALL);

    INSERT INTO spb_personal_bests_legacy
      SELECT * FROM spb_personal_bests WHERE build_id !~ '_(simple|easy|medium|hard|insane)$'
      ON CONFLICT DO NOTHING;
    INSERT INTO spb_builds_legacy
      SELECT * FROM spb_builds WHERE id !~ '_(simple|easy|medium|hard|insane)$'
      ON CONFLICT DO NOTHING;

    DELETE FROM spb_personal_bests WHERE build_id !~ '_(simple|easy|medium|hard|insane)$';
    DELETE FROM spb_builds WHERE id !~ '_(simple|easy|medium|hard|insane)$';
  END IF;
END $$;
