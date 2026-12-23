-- Visitor ids are random browser-local identifiers. Keep raw events intact.
CREATE TABLE IF NOT EXISTS weg_opt_out (
  visitor_id TEXT PRIMARY KEY NOT NULL,
  changed_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS weg_report_revision (
  id INTEGER PRIMARY KEY CHECK(id=1),
  revision INTEGER NOT NULL,
  archived INTEGER NOT NULL
);
INSERT OR IGNORE INTO weg_report_revision VALUES (1,1,0);
CREATE TRIGGER IF NOT EXISTS weg_opt_out_added AFTER INSERT ON weg_opt_out
BEGIN UPDATE weg_report_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS weg_opt_out_removed AFTER DELETE ON weg_opt_out
BEGIN UPDATE weg_report_revision SET revision=revision+1 WHERE id=1; END;

-- Materialize automation/test/suspected session flags so report views avoid full-table scans on every read.
CREATE TABLE IF NOT EXISTS weg_excluded_session_flags (
  visitor_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  PRIMARY KEY (visitor_id, session_id)
) WITHOUT ROWID;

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
