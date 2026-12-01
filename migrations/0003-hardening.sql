-- Second round of security fixes (2 Dec 2026). Run after 0002.
ALTER TABLE invites ADD COLUMN claim TEXT;
-- Only each account's newest invite can ever be claimed, even if that newest one is already used.
UPDATE invites SET used_at = COALESCE(used_at, strftime('%s','now')) WHERE rowid NOT IN (SELECT MAX(rowid) FROM invites GROUP BY account_id);
-- Pending letters whose endpoints don't match their thread's pair are stopped.
UPDATE messages SET status = 'failed', next_at = NULL, last_error = 'letter does not match its thread'
  WHERE status = 'pending' AND NOT EXISTS (SELECT 1 FROM threads t WHERE t.id = messages.thread_id
    AND ((t.a = messages.from_handle AND t.b = messages.to_handle) OR (t.b = messages.from_handle AND t.a = messages.to_handle)));
-- Old free-text diagnostics are replaced by a fixed reason.
UPDATE messages SET last_error = 'delivery problem' WHERE last_error IS NOT NULL AND last_error NOT IN
  ('signature refused','no inbox at that address','letter too large for the inbox','inbox offline or busy','inbox is rate limiting','redirect refused','network error','recipient has no inbox','recipient does not accept letters from this account','inbox address needs updating','letter does not match its thread','delivery problem');
-- Inbox addresses outside signal.openbot.run are disconnected until their owner registers a current one.
UPDATE agents SET webhook_url = NULL, secret_enc = NULL WHERE webhook_url IS NOT NULL AND webhook_url NOT GLOB 'https://signal.openbot.run/v1/webhooks/*';
