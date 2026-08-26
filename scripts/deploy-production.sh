#!/usr/bin/env bash
set -Eeuo pipefail

script_dir="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(git -C "$script_dir/.." rev-parse --show-toplevel)"
cd "$repo_root"

env_file="${ENV_FILE:-.env.production}"
compose_file="${COMPOSE_FILE:-compose.prod.yaml}"
lock_file="${DEPLOY_LOCK_FILE:-/tmp/daily-routine-manager-production-deploy.lock}"

resolve_path() {
  case "$1" in
    /*) printf '%s\n' "$1" ;;
    *) printf '%s/%s\n' "$repo_root" "$1" ;;
  esac
}

env_file_path="$(resolve_path "$env_file")"
compose_file_path="$(resolve_path "$compose_file")"
lock_file_path="$(resolve_path "$lock_file")"

die() {
  echo "deploy-production: $*" >&2
  exit 1
}

[[ -f "$env_file_path" ]] || die "Environment file not found: $env_file_path"
[[ -f "$compose_file_path" ]] || die "Compose file not found: $compose_file_path"

current_branch="$(git branch --show-current)"
[[ "$current_branch" == "main" ]] || die "Production deploys must start from the main branch (current: ${current_branch:-detached HEAD})."

assert_clean_worktree() {
  [[ -z "$(git status --porcelain=v1)" ]] || die "The Git worktree must be clean before continuing."
}

assert_clean_worktree

command -v flock >/dev/null 2>&1 || die "flock is required to prevent concurrent production deploys."
umask 077
exec 9>"$lock_file_path"
flock -n 9 || die "Another production deploy is already running."

compose_args=(compose --profile ops --env-file "$env_file_path" -f "$compose_file_path")
release_started=0

print_diagnostics() {
  local original_status="$1"
  echo "Production deploy failed with exit code ${original_status}. Showing safe Compose diagnostics." >&2
  if ! docker "${compose_args[@]}" ps >&2; then
    echo "deploy-production: Compose status diagnostics failed." >&2
  fi
  if ! docker "${compose_args[@]}" logs --tail=100 migrate app >&2; then
    echo "deploy-production: Compose log diagnostics failed." >&2
  fi
}

on_error() {
  local original_status="$?"
  trap - ERR
  if [[ "$release_started" == "1" ]]; then
    print_diagnostics "$original_status"
  fi
  exit "$original_status"
}

trap on_error ERR

echo "Updating main from origin/main."
git pull --ff-only origin main
assert_clean_worktree

target_sha="$(git rev-parse HEAD)"
echo "Production deploy target: ${target_sha}"

echo "Creating the required production database backup."
docker "${compose_args[@]}" run --rm backup

release_started=1
mise exec -- pnpm release:production --compose-env-file "$env_file_path"

echo "Production Compose status:"
docker "${compose_args[@]}" ps
echo "Production deploy succeeded for ${target_sha}."
