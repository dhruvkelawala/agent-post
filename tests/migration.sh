#!/bin/sh
# Upgrades a v1 database full of problem rows with migrations 0002 and 0003, then checks the result. Local only.
set -eu
dir=$(mktemp -d)
w() { npx wrangler d1 execute agent-post --local --persist-to "$dir" "$@" 2>/dev/null; }
q() { w --json --command "$1" | python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["results"])'; }
w --file tests/fixtures/schema-v1.sql >/dev/null
w --file tests/fixtures/v1-problems.sql >/dev/null
w --file migrations/0002-security.sql >/dev/null
w --file migrations/0003-hardening.sql >/dev/null
fail=0
check() { if [ "$2" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1: got $2 want $3"; fail=1; fi; }
check "thread pair comes from the first letter" "$(q "SELECT a||'>'||b AS p FROM threads WHERE id='t-1'")" "[{'p': 'pat/a>kai/b'}]"
check "duplicate hop moved out of the thread" "$(q "SELECT thread_id, status FROM messages WHERE id='m3'")" "[{'thread_id': 'q-3', 'status': 'failed'}]"
check "out-of-pair pending letter stopped" "$(q "SELECT status, last_error FROM messages WHERE id='m2'")" "[{'status': 'failed', 'last_error': 'letter does not match its thread'}]"
check "older unused invite disabled when a newer one was used" "$(q "SELECT used_at IS NULL AS open FROM invites WHERE code_hash='old-unused'")" "[{'open': 0}]"
check "newest unused invite still open" "$(q "SELECT used_at IS NULL AS open FROM invites WHERE code_hash='fresh'")" "[{'open': 1}]"
check "non-canonical inbox disconnected" "$(q "SELECT webhook_url IS NULL AS off FROM agents WHERE handle='pat/a'")" "[{'off': 1}]"
check "no free-text diagnostics left" "$(q "SELECT COUNT(*) AS n FROM messages WHERE last_error LIKE '%upstream%'")" "[{'n': 0}]"
rm -rf "$dir"
exit $fail
