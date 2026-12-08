#!/usr/bin/env bash
# Secret scanning with gitleaks and the rules in .gitleaks.toml (see .github/workflows/secret-scan.yml).
#
#   secret-scan.sh self-test             every custom rule (and one default rule) flags a sample built
#                                        at run time; local and placeholder values pass; output stays
#                                        redacted
#   secret-scan.sh pr <base> <head>      a pull request's commits, judged by the rules on main; plus the
#                                        whole history when the pull request changes the scanning setup
#   secret-scan.sh push <before> <after> the commits a push to main added
#   secret-scan.sh full                  the whole history of every branch
#
# Run from the repository root with GITLEAKS set to the gitleaks binary; self-test also needs jq.
# Locally: GITLEAKS="$(command -v gitleaks)" bash .github/scripts/secret-scan.sh self-test
#
# Inline "gitleaks:allow" comments and .gitleaksignore files are ignored: exceptions live only in
# .gitleaks.toml. Findings print as REDACTED, because Actions logs of a public repository are public.
# Samples below are assembled from pieces so that this file never matches a rule itself.
set -euo pipefail

: "${GITLEAKS:?set GITLEAKS to the path of the gitleaks binary}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/no-ignores"

# scan <rules.toml> [--log-opts=<git log options>]
scan() {
  local rules=$1
  shift
  "$GITLEAKS" git . --config "$rules" --no-banner --redact --verbose \
    --ignore-gitleaks-allow --gitleaks-ignore-path "$work/no-ignores" "$@"
}

rand_hex() { od -An -vtx1 -N"$1" /dev/urandom | tr -d ' \n'; }

failures=0
fail() {
  echo "::error::secret-scan self-test: $*"
  failures=$((failures + 1))
}

# expect_leak <rule id> <secret part of the sample> <sample line>
expect_leak() {
  local rule=$1 secret=$2 sample=$3 rc=0
  printf '%s\n' "$sample" |
    "$GITLEAKS" stdin --config .gitleaks.toml --no-banner --redact --verbose \
      --report-format json --report-path "$work/report.json" >"$work/out.txt" 2>&1 || rc=$?
  if [ "$rc" -ne 1 ]; then
    fail "$rule did not flag its sample (gitleaks exit code $rc)"
    return
  fi
  if ! jq -e --arg id "$rule" 'any(.[]; .RuleID == $id)' "$work/report.json" >/dev/null; then
    fail "$rule did not flag its sample (only other rules did)"
    return
  fi
  if grep -qF -- "$secret" "$work/out.txt" "$work/report.json"; then
    fail "gitleaks printed the $rule sample without redacting it"
    return
  fi
  echo "ok: $rule flags its sample, and the output is redacted"
}

# expect_clean <label> <sample line>
expect_clean() {
  local label=$1 sample=$2 rc=0
  printf '%s\n' "$sample" |
    "$GITLEAKS" stdin --config .gitleaks.toml --no-banner --redact --verbose >"$work/out.txt" 2>&1 || rc=$?
  if [ "$rc" -ne 0 ]; then
    fail "$label was flagged, or gitleaks failed (exit code $rc)"
    cat "$work/out.txt"
    return
  fi
  echo "ok: $label is not flagged"
}

self_test() {
  local pg='postgres''ql' rds='redi''ss' secret
  "$GITLEAKS" version

  secret=$(rand_hex 12)
  expect_leak storelens-postgres-url-password "$secret" \
    "DATABASE_URL=${pg}://postgres.$(rand_hex 5):${secret}@aws-0-us-east-1.pooler.supabase.com:5432/postgres"
  secret=$(rand_hex 16)
  expect_leak storelens-redis-url-password "$secret" \
    "REDIS_URL=${rds}://default:${secret}@usw1-sample-$(rand_hex 3).upstash.io:6379"
  secret="A$(rand_hex 20)"
  expect_leak storelens-upstash-rest-token "$secret" "UPSTASH_REDIS_REST_""TOKEN=${secret}"
  secret=$(rand_hex 16)
  expect_leak storelens-supabase-secret-key "$secret" "SUPABASE_SERVICE_ROLE_KEY=sb_""secret_${secret}"
  secret=$(rand_hex 13 | cut -c1-25)
  expect_leak storelens-turnstile-secret-key "$secret" "TURNSTILE_SECRET_KEY=0x4AAA""AAAA${secret}"
  secret=$(rand_hex 18)
  expect_leak github-pat "$secret" "WORKER_DISPATCH_TOKEN=ghp""_${secret}"

  expect_clean "the docker-compose database URL" "DATABASE_URL=${pg}://postgres:postgres@localhost:5432/storelens"
  expect_clean "a Redis URL without a password" "REDIS_URL=redis://localhost:6379"
  expect_clean "an Upstash URL with a <password> placeholder" "REDIS_URL=${rds}://default:<password>@<db>.upstash.io:6379"
  expect_clean "Supabase's documented connection-string placeholder" \
    "${pg}://postgres.[project-ref]:[YOUR-PASSWORD]@aws-0-us-east-1.pooler.supabase.com:5432/postgres"
  expect_clean "a password taken from an environment variable" "${pg}://app:\${DB_PASSWORD}@db.example.com:5432/app"
  expect_clean "Cloudflare's documented always-pass Turnstile test secret" \
    "TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA"

  if [ "$failures" -ne 0 ]; then
    echo "::error::secret-scan self-test: $failures check(s) failed"
    exit 1
  fi
}

case "${1:-}" in
  self-test)
    self_test
    ;;
  pr)
    base=${2:?base commit}
    head=${3:?head commit}
    # The rules on main judge the pull request, so it cannot loosen them for itself. Until main
    # has a .gitleaks.toml, that means gitleaks' default rules.
    if git cat-file -e "${base}:.gitleaks.toml" 2>/dev/null; then
      git show "${base}:.gitleaks.toml" >"$work/rules-main.toml"
    else
      printf '[extend]\nuseDefault = true\n' >"$work/rules-main.toml"
    fi
    echo "Scanning the pull request's commits with the rules on main"
    scan "$work/rules-main.toml" --log-opts="${base}..${head}"
    if ! git diff --quiet "${base}...${head}" -- .gitleaks.toml .github/scripts/secret-scan.sh .github/workflows/secret-scan.yml; then
      echo "The pull request changes the scanning setup: scanning the whole history with its rules"
      scan .gitleaks.toml
    fi
    ;;
  push)
    before=${2:?before commit}
    after=${3:?after commit}
    range="${before}..${after}"
    # A new branch, or a force push whose old tip is gone: scan everything reachable.
    if [ "$before" = "0000000000000000000000000000000000000000" ] ||
      ! git cat-file -e "${before}^{commit}" 2>/dev/null; then
      range=$after
    fi
    echo "Scanning the commits pushed to main"
    scan .gitleaks.toml --log-opts="$range"
    ;;
  full)
    echo "Scanning the whole history of every branch"
    scan .gitleaks.toml
    ;;
  *)
    echo "usage: secret-scan.sh self-test | pr <base> <head> | push <before> <after> | full" >&2
    exit 2
    ;;
esac
