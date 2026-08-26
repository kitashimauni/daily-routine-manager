import { chmod, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { spawnSync } from "node:child_process";

const wrapperSource = await readFile(new URL("./deploy-production.sh", import.meta.url), "utf8");
const secret = "deploy-test-sentinel-secret";

async function writeExecutable(path, content) {
  await writeFile(path, content, "utf8");
  await chmod(path, 0o755);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function findBash() {
  const candidates = process.env.BASH_PATH
    ? [process.env.BASH_PATH]
    : process.platform === "win32"
      ? ["C:\\Program Files\\Git\\bin\\bash.exe", "bash"]
      : ["bash"];
  for (const candidate of candidates) {
    const result = spawnSync(candidate, ["--version"], { encoding: "utf8" });
    if (result.status === 0) return candidate;
  }
  throw new Error("A working Bash executable is required for the deployment wrapper regression test.");
}

function toShellPath(value) {
  if (process.platform !== "win32") return value;
  const match = value.match(/^([A-Za-z]):[\\/](.*)$/);
  return match ? `/${match[1].toLowerCase()}/${match[2].replaceAll("\\", "/")}` : value.replaceAll("\\", "/");
}

const bashPath = findBash();
const tempRoot = await mkdtemp(join(tmpdir(), "daily-routine-manager-deploy-test-"));
const repoRoot = join(tempRoot, "repo");
const scriptsDir = join(repoRoot, "scripts");
const mockBin = join(tempRoot, "bin");
const logPath = join(tempRoot, "events.log");
const envFilePath = join(repoRoot, ".env.production");
const composeFilePath = join(repoRoot, "compose.prod.yaml");
const wrapperPath = join(scriptsDir, "deploy-production.sh");
const shellRepoRoot = toShellPath(repoRoot);
const shellMockBin = toShellPath(mockBin);
const shellLogPath = toShellPath(logPath);
const shellWrapperPath = toShellPath(wrapperPath);
const shellLockPath = toShellPath(join(tempRoot, "deploy.lock"));

await mkdir(scriptsDir, { recursive: true });
await mkdir(mockBin, { recursive: true });
await writeFile(wrapperPath, wrapperSource, "utf8");
await chmod(wrapperPath, 0o755);
await writeFile(envFilePath, `DATABASE_URL=postgresql://routine:${secret}@postgres:5432/routine_manager\n`, "utf8");
await writeFile(composeFilePath, "services:\n  app:\n    image: test\n", "utf8");

await writeExecutable(join(mockBin, "git"), `#!/usr/bin/env bash
set -u
log_event() { printf '%s\\n' "$1" >> "$MOCK_LOG"; }
if [[ "\${1:-}" == "-C" ]]; then shift 2; fi
case "\${1:-}" in
  rev-parse)
    if [[ "\${2:-}" == "--show-toplevel" ]]; then printf '%s\\n' "$MOCK_REPO_ROOT"; else printf '%s\\n' "$MOCK_SHA"; fi
    ;;
  branch)
    printf 'main\\n'
    ;;
  status)
    if [[ "\${MOCK_DIRTY:-0}" == "1" ]]; then printf ' M local-change\\n'; fi
    ;;
  pull)
    log_event pull
    if [[ "\${MOCK_PULL_FAIL:-0}" == "1" ]]; then exit 23; fi
    ;;
  *)
    ;;
esac
`);

await writeExecutable(join(mockBin, "docker"), `#!/usr/bin/env bash
set -u
args="$*"
log_event() { printf '%s\\n' "$1" >> "$MOCK_LOG"; }
if [[ "$args" == *" logs "* ]]; then
  log_event logs
  if [[ "\${MOCK_DIAGNOSTICS_FAIL:-0}" == "1" ]]; then exit 71; fi
  printf 'migrate and app logs\\n'
elif [[ "$args" == *" run "*backup* ]]; then
  log_event backup
  if [[ "\${MOCK_BACKUP_FAIL:-0}" == "1" ]]; then exit 41; fi
  printf 'backup complete\\n'
elif [[ "$args" == *" ps"* ]]; then
  log_event ps
  if [[ "\${MOCK_DIAGNOSTICS_FAIL:-0}" == "1" ]]; then exit 72; fi
  printf 'app running\\n'
fi
`);

await writeExecutable(join(mockBin, "mise"), `#!/usr/bin/env bash
set -u
printf 'release\\n' >> "$MOCK_LOG"
if [[ "\${MOCK_RELEASE_FAIL:-0}" == "1" ]]; then exit 37; fi
`);

if (process.platform === "win32") {
  await writeExecutable(join(mockBin, "flock"), `#!/usr/bin/env bash
set -u
if [[ "\${MOCK_LOCK_FAIL:-0}" == "1" ]]; then exit 73; fi
`);
}

const baseEnvironment = {
  ...process.env,
  PATH: process.platform === "win32" ? [mockBin, process.env.PATH].filter(Boolean).join(";") : [mockBin, process.env.PATH].filter(Boolean).join(delimiter),
  MOCK_LOG: shellLogPath,
  MOCK_REPO_ROOT: shellRepoRoot,
  MOCK_SHA: "0123456789abcdef0123456789abcdef01234567",
  ENV_FILE: ".env.production",
  COMPOSE_FILE: "compose.prod.yaml",
  DEPLOY_LOCK_FILE: shellLockPath,
};

async function runCase(overrides = {}) {
  await writeFile(logPath, "", "utf8");
  const environment = { ...baseEnvironment };
  for (const key of ["MOCK_DIRTY", "MOCK_PULL_FAIL", "MOCK_BACKUP_FAIL", "MOCK_RELEASE_FAIL", "MOCK_DIAGNOSTICS_FAIL", "MOCK_LOCK_FAIL"]) delete environment[key];
  Object.assign(environment, overrides);
  const bashCommand = `PATH="${shellMockBin}:$PATH"; export PATH; exec bash "$1"`;
  const result = spawnSync(bashPath, ["-c", bashCommand, "deploy-production-test", shellWrapperPath], { cwd: repoRoot, env: environment, encoding: "utf8" });
  const events = (await readFile(logPath, "utf8")).trim().split(/\r?\n/).filter(Boolean);
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  assert(!output.includes(secret), "Deployment output must not expose the environment secret.");
  return { result, events, output };
}

try {
  const dirty = await runCase({ MOCK_DIRTY: "1" });
  assert(dirty.result.status !== 0, "Dirty worktree must stop the deployment.");
  assert(dirty.events.length === 0, "Dirty worktree must not call pull, backup, or release.");

  const pullFailure = await runCase({ MOCK_PULL_FAIL: "1" });
  assert(pullFailure.result.status === 23, `git pull failure must preserve its exit code (got ${pullFailure.result.status}). Events: ${pullFailure.events.join(",")}. Output: ${pullFailure.output}`);
  assert(!pullFailure.events.includes("backup") && !pullFailure.events.includes("release"), "git pull failure must not continue to backup or release.");

  const backupFailure = await runCase({ MOCK_BACKUP_FAIL: "1" });
  assert(backupFailure.result.status === 41, "Backup failure must preserve its exit code.");
  assert(backupFailure.events.join(",") === "pull,backup", "Backup must run after pull and before release.");

  const releaseFailure = await runCase({ MOCK_RELEASE_FAIL: "1", MOCK_DIAGNOSTICS_FAIL: "1" });
  assert(releaseFailure.result.status === 37, "Release failure must preserve its exit code when diagnostics fail.");
  assert(releaseFailure.events.join(",") === "pull,backup,release,ps,logs", "Release failure must attempt both diagnostics after release.");

  const success = await runCase();
  assert(success.result.status === 0, `Expected successful deploy wrapper, got ${success.result.status}.`);
  assert(success.events.join(",") === "pull,backup,release,ps", "Successful deploy must run pull, backup, release, then status.");
  assert(success.output.includes("Production deploy succeeded for 0123456789abcdef0123456789abcdef01234567."), "Success output must include the deploy target SHA.");

  console.log("Production deploy wrapper regression tests passed.");
} finally {
  await rm(tempRoot, { force: true, recursive: true });
}
