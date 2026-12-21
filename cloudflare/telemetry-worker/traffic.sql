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

CREATE VIEW IF NOT EXISTS weg_excluded_sessions AS
  SELECT session_id,visitor_id,
    CASE WHEN max(o.visitor_id IS NOT NULL) THEN 'browser'
         WHEN max(e.payload_json LIKE '%HeadlessChrome/%') THEN 'automation'
         ELSE 'test' END AS reason
  FROM weg_events e LEFT JOIN weg_opt_out o USING(visitor_id)
  WHERE o.visitor_id IS NOT NULL OR
    (e.event_type='page_boot' AND e.payload_json LIKE '%HeadlessChrome/%') OR
    lower(e.user_tag) LIKE 'qa%' OR lower(e.user_tag) LIKE 'test%' OR lower(e.user_tag) LIKE '%-qa%'
  GROUP BY visitor_id,session_id;

CREATE VIEW IF NOT EXISTS weg_report_events AS
  SELECT e.* FROM weg_events e WHERE NOT EXISTS
  (SELECT 1 FROM weg_excluded_sessions x WHERE x.visitor_id=e.visitor_id AND x.session_id=e.session_id);

CREATE VIEW IF NOT EXISTS weg_report_sessions AS
  SELECT s.* FROM weg_sessions s WHERE NOT EXISTS
  (SELECT 1 FROM weg_excluded_sessions x WHERE x.visitor_id=s.visitor_id AND x.session_id=s.session_id);
