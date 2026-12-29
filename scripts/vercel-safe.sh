#!/usr/bin/env bash
# Run the Vercel CLI with a token that is actually valid.
#
# WHY THIS EXISTS (2026-08-20): several agent shells inherit a STALE
# VERCEL_TOKEN in their process environment. The CLI prefers that env var over
# its own stored credentials, so `vercel <anything>` fails with "The token
# provided via VERCEL_TOKEN environment variable is not valid" even though the
# machine is perfectly well logged in. You cannot fix that by editing a .env —
# the env var shadows every file. Unset it and let the CLI use auth.json.
#
# Usage:  bash scripts/vercel-safe.sh ls
#         bash scripts/vercel-safe.sh inspect <url>
set -euo pipefail
unset VERCEL_TOKEN
AUTH="$HOME/Library/Application Support/com.vercel.cli/auth.json"
if [ ! -s "$AUTH" ]; then
  echo "vercel-safe: no CLI credentials at $AUTH — run 'vercel login' once." >&2
  exit 1
fi
# An unlinked verification directory must never become a new project.
case "${1:-}" in
  ''|link|deploy|create|-*)
    echo "vercel-safe: specify a verification command first. Project setup is disabled." >&2
    exit 2 ;;
  project|projects)
    if [[ ${2:-} == add || ${2:-} == create ]]; then
      echo "vercel-safe: use the existing hub-vanguard project." >&2
      exit 2
    fi ;;
esac

# Only parse provider flags. Pass everything after -- to the child unchanged.
valid_run_args() {
  while [[ $# -ge 2 ]]; do
    case "$1" in
      --) [[ -n $2 ]]; return ;;
      -e|--environment|--git-branch)
        [[ -n $2 && $2 != -* ]] || return 1
        shift 2 ;;
      *) return 1 ;;
    esac
  done
  return 1
}

if [[ $1 == env && ${2:-} == run ]]; then
  shift 2
  if ! valid_run_args "$@"; then
    echo "Usage: vercel-safe.sh env run [-e environment] [--git-branch branch] -- command" >&2
    exit 2
  fi
  # Vercel's native CLI can dispatch a bare "node" child back to itself,
  # interpreting its script argument as a deploy path. Bind the actual
  # runtime before handing the command to the provider.
  provider_args=()
  while [[ $1 != -- ]]; do
    provider_args+=("$1" "$2")
    shift 2
  done
  shift
  if [[ $1 == node ]]; then
    node_bin="$(type -P node || true)"
    if [[ $node_bin != /* || ! -x $node_bin || $node_bin -ef "$(type -P vercel)" ]]; then
      echo "vercel-safe: an independent absolute Node executable is required" >&2
      exit 2
    fi
    shift
    set -- "$node_bin" "$@"
  fi
  if (( ${#provider_args[@]} )); then
    set -- "${provider_args[@]}" -- "$@"
  else
    set -- -- "$@"
  fi
  exec vercel env run --project prj_op66GkZyZcygXQKm76iyycfVFAQx \
    --scope smarter-poker --non-interactive "$@"
fi
exec vercel "$@"
