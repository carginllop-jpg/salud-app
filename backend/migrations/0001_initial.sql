-- Esquema inicial del servicio de sincronización.
-- Todas las marcas de tiempo son milisegundos UNIX en UTC.

CREATE TABLE groups (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

CREATE TABLE group_cursors (
  group_id TEXT PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE,
  value INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER,
  revoked_at INTEGER
);

CREATE INDEX idx_devices_group ON devices(group_id);

CREATE TABLE pairing_codes (
  code_hash TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  created_by_device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  used_by_device_id TEXT
);

CREATE INDEX idx_pairing_codes_group ON pairing_codes(group_id);
CREATE INDEX idx_pairing_codes_expiry ON pairing_codes(expires_at);

CREATE TABLE records (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  entity TEXT NOT NULL,
  id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  cursor INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  payload TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by_device_id TEXT NOT NULL,
  last_mutation_key TEXT NOT NULL,
  PRIMARY KEY (group_id, id)
);

CREATE INDEX idx_records_cursor ON records(group_id, cursor);

CREATE TABLE mutation_results (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  entity TEXT NOT NULL,
  record_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  cursor INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, idempotency_key)
);

CREATE INDEX idx_mutation_results_created ON mutation_results(created_at);

CREATE TABLE rate_limits (
  bucket TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (bucket, window_start)
);

CREATE INDEX idx_rate_limits_window ON rate_limits(window_start);
