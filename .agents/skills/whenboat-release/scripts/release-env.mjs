// The release env file, for asc.mjs and play-upload.mjs.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Read the release env file the shell scripts use: RELEASE_ENV, or
// .private/release.env in the main checkout of the repo or worktree this runs
// in (worktrees have no .private/). Values already in the environment win.
// Only plain KEY=value lines; a leading ~/ is expanded.
export function loadReleaseEnv() {
  let file = process.env.RELEASE_ENV;
  if (!file) {
    try {
      const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      file = path.join(path.dirname(common), '.private', 'release.env');
    } catch {
      return;
    }
  }
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    let v = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
    if (v.startsWith('~/')) v = path.join(os.homedir(), v.slice(2));
    process.env[m[1]] = v;
  }
}
