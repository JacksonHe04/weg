-- Idempotent online migration for weg-telemetry D1:
-- 1. Materialize non-browser excluded sessions (automation/test/historical suspected) into weg_excluded_session_flags
-- 2. Maintain flags automatically via an AFTER INSERT trigger (zero extra writes for normal users)
-- 3. Replace full-table-scanning report views with PK/index-backed views

CREATE TABLE IF NOT EXISTS weg_excluded_session_flags (
  visitor_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  PRIMARY KEY (visitor_id, session_id)
) WITHOUT ROWID;

-- Preserve all existing non-browser exclusions (including historical suspected sessions) before swapping views.
INSERT OR IGNORE INTO weg_excluded_session_flags (visitor_id, session_id, reason)
SELECT visitor_id, session_id, reason
FROM weg_excluded_sessions
WHERE reason <> 'browser';

CREATE TRIGGER IF NOT EXISTS weg_events_flag_excluded AFTER INSERT ON weg_events
WHEN (NEW.event_type='page_boot' AND NEW.payload_json LIKE '%HeadlessChrome/%')
  OR lower(NEW.user_tag) LIKE 'qa%'
  OR lower(NEW.user_tag) LIKE 'test%'
  OR lower(NEW.user_tag) LIKE '%-qa%'
BEGIN
  INSERT OR IGNORE INTO weg_excluded_session_flags (visitor_id, session_id, reason)
  VALUES (
    NEW.visitor_id,
    NEW.session_id,
    CASE WHEN NEW.event_type='page_boot' AND NEW.payload_json LIKE '%HeadlessChrome/%' THEN 'automation' ELSE 'test' END
  );
END;

DROP VIEW IF EXISTS weg_excluded_sessions;
CREATE VIEW weg_excluded_sessions AS
  SELECT session_id, visitor_id, reason FROM weg_excluded_session_flags
  UNION
  SELECT DISTINCT e.session_id, e.visitor_id, 'browser' AS reason
  FROM weg_opt_out o
  JOIN weg_events e ON e.visitor_id = o.visitor_id
  WHERE NOT EXISTS (
    SELECT 1 FROM weg_excluded_session_flags f
    WHERE f.visitor_id = e.visitor_id AND f.session_id = e.session_id
  );

DROP VIEW IF EXISTS weg_report_events;
CREATE VIEW weg_report_events AS
  SELECT e.* FROM weg_events e
  WHERE NOT EXISTS (SELECT 1 FROM weg_opt_out o WHERE o.visitor_id = e.visitor_id)
    AND NOT EXISTS (
      SELECT 1 FROM weg_excluded_session_flags f
      WHERE f.visitor_id = e.visitor_id AND f.session_id = e.session_id
    );

DROP VIEW IF EXISTS weg_report_sessions;
CREATE VIEW weg_report_sessions AS
  SELECT s.* FROM weg_sessions s
  WHERE NOT EXISTS (SELECT 1 FROM weg_opt_out o WHERE o.visitor_id = s.visitor_id)
    AND NOT EXISTS (
      SELECT 1 FROM weg_excluded_session_flags f
      WHERE f.visitor_id = s.visitor_id AND f.session_id = s.session_id
    );
