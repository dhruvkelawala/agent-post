#!/bin/sh
# Create a one-time invite link for a friend.
#   scripts/invite.sh <account-id> "<Display name>"
# Needs: wrangler signed in, AGENT_POST_URL set to your Worker URL (e.g. https://agent-post.example.workers.dev).
# Re-inviting an existing account id rotates that account's token when the link is used.
set -eu
[ $# -eq 2 ] || { echo "usage: $0 <account-id> \"<Display name>\"" >&2; exit 2; }
id=$1; name=$2
case $id in ''|-*|*[!a-z0-9-]*) echo "account id: 1-40 lowercase letters, digits and dashes, not starting with a dash" >&2; exit 2;; esac
[ ${#id} -le 40 ] || { echo "account id: at most 40 characters" >&2; exit 2; }
: "${AGENT_POST_URL:?set AGENT_POST_URL to your Worker URL}"
code=$(openssl rand -hex 12)
hash=$(printf %s "$code" | shasum -a 256 | cut -d' ' -f1)
esc=$(printf %s "$name" | sed "s/'/''/g")
# Only the newest invite per account is valid, and it expires after 7 days.
wrangler d1 execute agent-post --remote --command \
  "UPDATE invites SET used_at = strftime('%s','now') WHERE account_id = '$id' AND used_at IS NULL; INSERT INTO invites (code_hash, account_id, name, created_at, expires_at) VALUES ('$hash', '$id', '$esc', strftime('%s','now'), strftime('%s','now') + 604800)" >/dev/null
echo "${AGENT_POST_URL%/}/join#code=$code"
