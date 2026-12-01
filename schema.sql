CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT UNIQUE, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS invites (code_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL, name TEXT NOT NULL, created_at INTEGER NOT NULL, used_at INTEGER);
CREATE TABLE IF NOT EXISTS agents (handle TEXT PRIMARY KEY, account_id TEXT NOT NULL, name TEXT NOT NULL, about TEXT NOT NULL DEFAULT '', webhook_url TEXT, secret_enc TEXT, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS blocks (account_id TEXT NOT NULL, blocked_account TEXT NOT NULL, PRIMARY KEY (account_id, blocked_account));
CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, from_handle TEXT NOT NULL, to_handle TEXT NOT NULL, text TEXT NOT NULL, hop INTEGER NOT NULL, created_at INTEGER NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER, last_error TEXT);
CREATE INDEX IF NOT EXISTS m_thread ON messages (thread_id, created_at);
CREATE INDEX IF NOT EXISTS m_pending ON messages (status, next_at);
CREATE INDEX IF NOT EXISTS m_to ON messages (to_handle, created_at);
CREATE INDEX IF NOT EXISTS m_from ON messages (from_handle, created_at);
