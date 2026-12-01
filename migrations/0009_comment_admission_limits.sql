-- Enforce per-source rolling windows and public comment duplicate checks in
-- the same serialized inserts that store each comment/report. The existing
-- leading-column indexes serve these counts and lookups.
CREATE TRIGGER IF NOT EXISTS comments_ip_window_limit
BEFORE INSERT ON comments
BEGIN
  SELECT CASE
    WHEN NEW.author_is_admin = 0 AND EXISTS (
      SELECT 1 FROM comments
      WHERE slug = NEW.slug
        AND author_name = NEW.author_name
        AND lang IS NEW.lang
        AND body = NEW.body
        AND created_at > strftime(
          '%Y-%m-%dT%H:%M:%fZ', NEW.created_at, '-60 minutes'
        )
    ) THEN RAISE(ABORT, 'DUPLICATE_COMMENT')
  END;

  SELECT CASE
    WHEN NEW.ip_hash IS NOT NULL AND (
      SELECT COUNT(*) FROM comments
      WHERE ip_hash = NEW.ip_hash
        AND created_at > strftime(
          '%Y-%m-%dT%H:%M:%fZ', NEW.created_at, '-10 minutes'
        )
    ) >= 5 THEN RAISE(ABORT, 'COMMENT_RATE_LIMIT')
  END;
END;

-- A repeat report is idempotent even when its source has reached the cap: let
-- the unique index handle it rather than the rate-limit trigger.
CREATE TRIGGER IF NOT EXISTS comment_reports_ip_window_limit
BEFORE INSERT ON comment_reports
WHEN NEW.ip_hash IS NOT NULL
 AND NOT EXISTS (
   SELECT 1 FROM comment_reports
   WHERE comment_id = NEW.comment_id AND ip_hash = NEW.ip_hash
 )
 AND (
   SELECT COUNT(*) FROM comment_reports
   WHERE ip_hash = NEW.ip_hash
     AND created_at > strftime(
       '%Y-%m-%dT%H:%M:%fZ', NEW.created_at, '-10 minutes'
     )
 ) >= 10
BEGIN
  SELECT RAISE(ABORT, 'REPORT_RATE_LIMIT');
END;
