#!/usr/bin/env bash
# Checks a deployed environment from outside, as a browser would.
#   scripts/smoke.sh staging.example.com
# SMOKE_BASE overrides the URL (for trying it locally); SMOKE_ENV the expected environment.
# Waits up to a minute first, since a new Custom Domain or route can take a moment to answer.
# SMOKE_TRIES and SMOKE_PAUSE_S change how long it waits.
set -uo pipefail
host="${1:?usage: smoke.sh <host>}"
base="${SMOKE_BASE:-https://$host}"
expected_env="${SMOKE_ENV:-staging}"
tries="${SMOKE_TRIES:-12}"
pause="${SMOKE_PAUSE_S:-5}"
failed=0
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

pass() { echo "ok: $1"; }
fail() { echo "::error::smoke: $1"; failed=1; }
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

for _ in $(seq 1 "$tries"); do
  [ "$(status "$base/health")" = "200" ] && break
  echo "waiting for $base/health"; sleep "$pause"
done

env_name=$(curl -sS "$base/health" | jq -r '.env // empty' 2>/dev/null)
if [ "$env_name" = "$expected_env" ]; then pass "API answers on /health as $expected_env"
else fail "API /health says environment '$env_name', expected $expected_env"; fi

curl -sS -D "$tmp/headers" -o "$tmp/index.html" "$base/"
if grep -q '<div id="root"' "$tmp/index.html"; then pass "web app serves its page"; else fail "web app page missing"; fi
if grep -qi "^content-security-policy: default-src 'self'" "$tmp/headers"; then pass "content security policy is set"
else fail "content security policy missing"; fi
if [[ "$base" != https://* ]] || grep -qi "^strict-transport-security:" "$tmp/headers"; then pass "HSTS is set"
else fail "HSTS missing"; fi
code=$(status "$base/t/does-not-exist")
if [ "$code" = "200" ]; then pass "deep links load the app"; else fail "deep link returned HTTP $code"; fi
if grep -q "<div id=\"root\"" <<<"$(curl -s "$base/.vite/manifest.json")"; then pass "build manifest is not public"
else fail "build manifest is public"; fi

# As a browser asks: Cloudflare adds its analytics script only to those.
added=$(curl -s -H 'Accept: text/html' -A 'Mozilla/5.0 Chrome/140' "$base/" "$base/privacy" |
  grep -oE '<script[^>]*src="(https?:)?//[^"]*' | grep -oE '//[^/"]*' | sort -u | tr '\n' ' ')
if [ -z "$added" ]; then pass "pages carry no scripts but ours"
else fail "a script was added to our pages: $added"; fi
hashed=$(grep -oE '/assets/[^"]*\.js' "$tmp/index.html" | head -1)
if curl -s -o /dev/null -D - "$base$hashed" | tr -d '\r' | grep -qix 'cache-control: public, max-age=31536000, immutable'
then pass "hashed files are kept for a year"; else fail "hashed files have the wrong Cache-Control"; fi

# Google Play and the App Store open these without the app, and without signing in. Just after a
# deploy, some of Cloudflare's servers still answer with the version before.
shows() { # <path> <what its heading says>
  for try in $(seq 1 "$tries"); do
    grep -q "<h1[^>]*>[^<]*$2" <<<"$(curl -sL "$base/$1")" && return 0
    [ "$try" = "$tries" ] || { echo "waiting for $base/$1"; sleep "$pause"; }
  done
  return 1
}
for page in "privacy:Privacy policy" "terms:Terms" "support:Help" "delete-account:Delete your"; do
  if shows "${page%%:*}" "${page#*:}"; then pass "/${page%%:*} is public"
  else fail "/${page%%:*} doesn't show its page"; fi
done

curl -sS -D "$tmp/nonce" -o /dev/null "$base/v1/auth/nonce"
if grep -qi "^set-cookie: __Host-prism_nonce=.*secure" "$tmp/nonce"; then pass "sign-in nonce comes in a host-only secure cookie"
else fail "sign-in nonce cookie missing or not secure"; fi

if [ "$expected_env" != "development" ]; then
  code=$(status -X POST -H 'X-Prism-Request: 1' -H 'Content-Type: application/json' -d '{}' "$base/dev/sign-in")
  if [ "${code:0:1}" != "2" ]; then pass "development sign-in is not reachable (HTTP $code)"
  else fail "development sign-in answered HTTP $code"; fi
fi
code=$(status -X POST -H 'X-Prism-Request: 1' "$base/v1/auth/refresh")
if [ "$code" = "401" ]; then pass "refresh without a session is refused"; else fail "refresh without a session gave HTTP $code"; fi
code=$(status -X POST -H 'X-Prism-Request: 1' -H 'Origin: https://evil.example' "$base/v1/auth/refresh")
if [ "$code" = "403" ]; then pass "sign-in calls from another site are refused"
else fail "a call from another site gave HTTP $code"; fi

exit $failed
