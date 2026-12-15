CREATE TABLE IF NOT EXISTS weg_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  user_tag TEXT,
  event_type TEXT NOT NULL,
  event_ts INTEGER NOT NULL,
  received_at TEXT NOT NULL,
  app_version TEXT,
  device_type TEXT,
  os TEXT,
  browser TEXT,
  orientation TEXT,
  screen_w INTEGER,
  screen_h INTEGER,
  zone_name TEXT,
  pos_x REAL,
  pos_y REAL,
  pos_z REAL,
  active_seconds INTEGER,
  fps REAL,
  draw_calls INTEGER,
  action_name TEXT,
  duration_ms INTEGER,
  error_message TEXT,
  ip TEXT,
  country TEXT,
  region TEXT,
  city TEXT,
  colo TEXT,
  isp TEXT,
  payload_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_weg_events_session_ts ON weg_events (session_id, event_ts);
CREATE INDEX IF NOT EXISTS idx_weg_events_type_ts ON weg_events (event_type, event_ts);
CREATE INDEX IF NOT EXISTS idx_weg_events_visitor ON weg_events (visitor_id);
CREATE INDEX IF NOT EXISTS idx_weg_events_received_at ON weg_events (received_at);

CREATE VIEW IF NOT EXISTS weg_sessions AS
SELECT
  session_id,
  visitor_id,
  MAX(user_tag) AS user_tag,
  MAX(app_version) AS app_version,
  MAX(device_type) AS device_type,
  MAX(os) AS os,
  MAX(browser) AS browser,
  MAX(ip) AS ip,
  MAX(country) AS country,
  MAX(region) AS region,
  MAX(city) AS city,
  MAX(isp) AS isp,
  MIN(event_ts) AS started_at,
  MAX(event_ts) AS last_event_at,
  MIN(received_at) AS first_received_at,
  MAX(received_at) AS last_received_at,
  MAX(COALESCE(active_seconds, 0)) AS active_seconds,
  COUNT(*) AS event_count,
  SUM(CASE WHEN event_type = 'runtime_error' THEN 1 ELSE 0 END) AS error_count,
  MAX(CASE WHEN event_type = 'first_frame_ready' THEN 1 ELSE 0 END) AS reached_first_frame,
  MIN(CASE WHEN event_type = 'first_frame_ready' THEN duration_ms END) AS first_frame_ms,
  GROUP_CONCAT(DISTINCT zone_name) AS zones_visited
FROM weg_events
GROUP BY session_id, visitor_id;
