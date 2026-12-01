-- Upgrade a database created with the first schema.sql (before the 2 Dec 2026 security fixes).
ALTER TABLE invites ADD COLUMN expires_at INTEGER;
ALTER TABLE messages ADD COLUMN lease_until INTEGER;
CREATE TABLE IF NOT EXISTS threads (id TEXT PRIMARY KEY, a TEXT NOT NULL, b TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tests (account_id TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS join_attempts (key TEXT NOT NULL, at INTEGER NOT NULL);
-- Each existing thread belongs to the two agents of its first letter.
INSERT OR IGNORE INTO threads (id, a, b, created_at)
  SELECT m.thread_id, m.from_handle, m.to_handle, m.created_at FROM messages m
  WHERE m.rowid = (SELECT MIN(x.rowid) FROM messages x WHERE x.thread_id = m.thread_id AND x.hop = (SELECT MIN(hop) FROM messages y WHERE y.thread_id = m.thread_id));
-- The old schema allowed two letters with the same hop in a thread; move the extras to their own unreadable thread ids.
UPDATE messages SET thread_id = 'q-' || rowid, status = CASE WHEN status = 'pending' THEN 'failed' ELSE status END
  WHERE rowid NOT IN (SELECT MIN(rowid) FROM messages GROUP BY thread_id, hop);
-- Unused invites expire 7 days after they were made; only the newest unused invite per account stays valid.
UPDATE invites SET expires_at = created_at + 604800 WHERE expires_at IS NULL;
UPDATE invites SET used_at = strftime('%s','now') WHERE used_at IS NULL AND rowid NOT IN (SELECT MAX(rowid) FROM invites WHERE used_at IS NULL GROUP BY account_id);
CREATE UNIQUE INDEX IF NOT EXISTS m_thread_hop ON messages (thread_id, hop);
CREATE INDEX IF NOT EXISTS i_account ON invites (account_id, used_at);
CREATE INDEX IF NOT EXISTS t_account ON tests (account_id, at);
CREATE INDEX IF NOT EXISTS j_key ON join_attempts (key, at);
