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
status=$(curl -s -o /dev/null -w '%{http_code}' "$api/spaces/$space")
test "$status" = 401
echo "The demo works: $members sample members, one new invite, suggestions with reasons, and strangers are refused."
