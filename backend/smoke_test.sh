#!/bin/sh
# Check a running demo: enter the sample space, then read and change something in it.
set -eu
api="${1:-http://127.0.0.1:8000}/api/v1"
jar=$(mktemp)
trap 'rm -f "$jar"' EXIT
field() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }

csrf=$(curl -fsS -c "$jar" --json '{"role":"organiser"}' "$api/auth/demo" | field 'd["csrf_token"]')
space=$(curl -fsS -b "$jar" "$api/spaces" | field 'd["items"][0]["id"]')
members=$(curl -fsS -b "$jar" "$api/spaces/$space/members?limit=100" | field 'len(d["items"])')
test "$members" -ge 60
curl -fsS -b "$jar" -H "X-CSRF-Token: $csrf" --json '{}' "$api/spaces/$space/invites" >/dev/null
curl -fsS -b "$jar" "$api/spaces/$space/organiser/gaps" >/dev/null
reasons=$(curl -fsS -b "$jar" "$api/spaces/$space/suggestions" | field 'len(d["items"][0]["reasons"])')
test "$reasons" -ge 2

# Book a session between the two sample accounts, and cancel it again.
mine=$(curl -fsS -b "$jar" "$api/spaces" | field 'd["items"][0]["my_membership_id"]')
skill=$(curl -fsS -b "$jar" "$api/spaces/$space/me/skills" \
  | field '[s["skill"]["id"] for s in d["items"] if s["direction"] == "teach"][0]')
send() { # jar, token, path, body
  curl -fsS -b "$1" -H "X-CSRF-Token: $2" -H "Idempotency-Key: $(python3 -c 'import uuid; print(uuid.uuid4())')" \
    --json "$4" "$api/spaces/$space/$3"
}
other=$(mktemp)
trap 'rm -f "$jar" "$other"' EXIT
token=$(curl -fsS -c "$other" --json '{"role":"member"}' "$api/auth/demo" | field 'd["csrf_token"]')
at=$(python3 -c 'import datetime as d; print((d.datetime.now(d.UTC) + d.timedelta(days=30)).strftime("%Y-%m-%dT%H:00:00Z"))')
request=$(send "$other" "$token" requests "{\"to\":\"$mine\",\"skill_id\":\"$skill\",\"starts_at\":\"$at\"}" | field 'd["id"]')
session=$(send "$jar" "$csrf" "requests/$request/accept" '' | field 'd["id"]')
affected=$(send "$other" "$token" "sessions/$session/cancel" '{"version":1}' | field 'len(d["affected"])')
test "$affected" = 1

status=$(curl -s -o /dev/null -w '%{http_code}' "$api/spaces/$space")
test "$status" = 401
echo "The demo works: $members sample members, one new invite, suggestions with reasons, one session booked and cancelled, and strangers are refused."
