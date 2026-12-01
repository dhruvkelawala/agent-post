-- Re-derive every thread's pair from its first letter (lowest hop, then lowest rowid), for databases that ran an
-- earlier 0002, then stop any waiting letter that doesn't match. Safe to run more than once.
UPDATE threads SET
  a = (SELECT m.from_handle FROM messages m WHERE m.thread_id = threads.id ORDER BY m.hop, m.rowid LIMIT 1),
  b = (SELECT m.to_handle FROM messages m WHERE m.thread_id = threads.id ORDER BY m.hop, m.rowid LIMIT 1)
  WHERE EXISTS (SELECT 1 FROM messages m WHERE m.thread_id = threads.id);
UPDATE messages SET status = 'failed', next_at = NULL, lease_until = NULL, last_error = 'letter does not match its thread'
  WHERE status = 'pending' AND NOT EXISTS (SELECT 1 FROM threads t WHERE t.id = messages.thread_id
    AND ((t.a = messages.from_handle AND t.b = messages.to_handle) OR (t.b = messages.from_handle AND t.a = messages.to_handle)));
