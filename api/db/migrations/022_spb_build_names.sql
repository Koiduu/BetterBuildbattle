-- Speed Builders: one display name per build, "Window (Simple)". Builds were stored under whatever name the first
-- player's mod sent ("Window", "window simple"), so the list showed what looked like the same build twice.
-- The id (name + difficulty) is the real identity; the name is rebuilt from it. Safe to re-run.
UPDATE spb_builds
SET name = initcap(replace(regexp_replace(id, '_(simple|easy|medium|hard|insane)$', ''), '_', ' '))
           || ' (' || initcap(substring(id from '_(simple|easy|medium|hard|insane)$')) || ')'
WHERE id ~ '_(simple|easy|medium|hard|insane)$'
  AND name IS DISTINCT FROM initcap(replace(regexp_replace(id, '_(simple|easy|medium|hard|insane)$', ''), '_', ' '))
           || ' (' || initcap(substring(id from '_(simple|easy|medium|hard|insane)$')) || ')';
