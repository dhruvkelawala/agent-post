-- Upgrade a database created with the first schema.sql (before the 2 Dec 2026 security fixes).
ALTER TABLE invites ADD COLUMN expires_at INTEGER;
ALTER TABLE messages ADD COLUMN lease_until INTEGER;
CREATE TABLE IF NOT EXISTS threads (id TEXT PRIMARY KEY, a TEXT NOT NULL, b TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tests (account_id TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS join_attempts (key TEXT NOT NULL, at INTEGER NOT NULL);
-- Each existing thread belongs to the two agents of its first letter.
INSERT OR IGNORE INTO threads (id, a, b, created_at)
  SELECT thread_id, from_handle, to_handle, MIN(created_at) FROM messages GROUP BY thread_id;
-- Unused invites expire 7 days after they were made; only the newest unused invite per account stays valid.
UPDATE invites SET expires_at = created_at + 604800 WHERE expires_at IS NULL;
UPDATE invites SET used_at = strftime('%s','now') WHERE used_at IS NULL AND rowid NOT IN (SELECT MAX(rowid) FROM invites WHERE used_at IS NULL GROUP BY account_id);
CREATE UNIQUE INDEX IF NOT EXISTS m_thread_hop ON messages (thread_id, hop);
CREATE INDEX IF NOT EXISTS i_account ON invites (account_id, used_at);
CREATE INDEX IF NOT EXISTS t_account ON tests (account_id, at);
CREATE INDEX IF NOT EXISTS j_key ON join_attempts (key, at);
