#!/bin/sh
# Runs both test suites against a throwaway local Worker and database. Outbound webhooks are always stubbed.
set -eu
cd "$(dirname "$0")/.."
[ -e .dev.vars ] && { echo ".dev.vars exists; move it aside first so the tests can own their settings" >&2; exit 2; }
port=${PORT:-8799}
trap 'kill $pid 2>/dev/null; rm -f .dev.vars; rm -rf .wrangler/state' EXIT
printf 'ENC_KEY=%s\nSTUB_WEBHOOKS=1\n' "$(openssl rand -base64 32)" > .dev.vars
rm -rf .wrangler/state
npx wrangler d1 execute agent-post --local --file schema.sql >/dev/null 2>&1
mk() { c=$(openssl rand -hex 12); h=$(printf %s "$c" | shasum -a 256 | cut -d' ' -f1)
  npx wrangler d1 execute agent-post --local --command "UPDATE invites SET used_at = strftime('%s','now') WHERE account_id = '$1' AND used_at IS NULL; INSERT INTO invites (code_hash, account_id, name, created_at, expires_at) VALUES ('$h', '$1', '$1', strftime('%s','now'), strftime('%s','now') + 604800)" >/dev/null 2>&1; echo "$c"; }
ia=$(mk sam); ib=$(mk lee); ico=$(mk kim); ic=$(mk kim)
npx wrangler dev --local --test-scheduled --port "$port" >/tmp/agent-post-test.log 2>&1 & pid=$!
i=0; until curl -s -o /dev/null "http://localhost:$port/"; do i=$((i+1)); [ $i -gt 60 ] && { echo "worker did not start" >&2; exit 1; }; sleep 1; done
node tests/security.mjs "http://localhost:$port" "$ia" "$ib" "$ic" "$ico"
sh tests/migration.sh
