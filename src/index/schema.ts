export const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA temp_store = MEMORY;

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY,
  path TEXT UNIQUE NOT NULL,
  mtime INTEGER NOT NULL,
  size INTEGER NOT NULL,
  kind TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_files_kind ON files(kind);

-- Files that could not be read on the last attempt (removed on success).
CREATE TABLE IF NOT EXISTS failures (
  path TEXT PRIMARY KEY,
  error TEXT NOT NULL,
  at INTEGER NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
  text,
  file_id UNINDEXED,
  location_json UNINDEXED,
  tokenize='trigram'
);
`;

// v2: heading / row info in locations, csv + txt kinds, failures table.
// A version change drops the index so it is rebuilt from the files.
export const SCHEMA_VERSION = "2";
