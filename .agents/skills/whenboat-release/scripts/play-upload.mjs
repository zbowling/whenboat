#!/usr/bin/env node
// Upload a signed bundle to Google Play through the Play Developer API
// (androidpublisher v3), with no dependencies: a service-account JWT for the
// token, then edits.insert, bundles.upload, tracks.update and edits.commit.
//
//   node play-upload.mjs <whenboat|woodstock> <aab> [options]
//
//   --track <name>     internal | alpha | beta | production (default internal)
//   --status <s>       draft | completed (default completed)
//   --mapping <file>   R8 mapping.txt to attach to the version
//   --notes <dir>      release-notes folder (default docs/release/store-listing/play)
//   --validate         do everything, then validate and discard the edit
//   --dry              print the plan; send nothing
//
// The package comes from android/gradle.properties, the versionCode from
// the uploaded bundle, and the release notes from <notes>/<app>/<locale>.json
// (`releaseNotes`). The service account's JSON key path is
// PLAY_SERVICE_ACCOUNT_JSON, from the environment or the release env file
// (release.env.example). A completed release on a track that needs review
// goes to Google's review when the edit is committed. Uploads are store
// actions: only with the owner's go-ahead (docs/release/ship-a-build.md).
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function loadReleaseEnv() {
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

function die(msg) {
  console.error(`play-upload.mjs: ${msg}`);
  process.exit(2);
}

function parseArgs(argv) {
  const o = { track: 'internal', status: 'completed', notes: null, mapping: null, validate: false, dry: false, rest: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--validate') o.validate = true;
    else if (a === '--dry') o.dry = true;
    else if (['--track', '--status', '--notes', '--mapping'].includes(a)) {
      if (i + 1 >= argv.length) die(`${a} needs a value`);
      o[a.slice(2)] = argv[++i];
    } else if (a.startsWith('--')) die(`unknown option ${a}`);
    else o.rest.push(a);
  }
  return o;
}

const repoRoot = () => execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();

function packageName(app) {
  const props = fs.readFileSync(path.join(repoRoot(), 'android', 'gradle.properties'), 'utf8');
  const m = props.match(new RegExp(`^${app}\\.applicationId=(.+)$`, 'm'));
  if (!m) die(`no ${app}.applicationId in android/gradle.properties`);
  return m[1].trim();
}

function releaseNotes(app, dir) {
  const folder = path.join(dir, app);
  if (!fs.existsSync(folder)) die(`no release notes folder ${folder}`);
  const notes = [];
  for (const f of fs.readdirSync(folder).filter((n) => n.endsWith('.json')).sort()) {
    const j = JSON.parse(fs.readFileSync(path.join(folder, f), 'utf8'));
    if (!j.releaseNotes) continue;
    if (j.releaseNotes.length > 500) die(`${f}: release notes are ${j.releaseNotes.length} characters (Play allows 500)`);
    notes.push({ language: j.locale, text: j.releaseNotes });
  }
  if (!notes.length) die(`no releaseNotes in ${folder}`);
  return notes;
}

async function accessToken(keyFile) {
  const sa = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  if (!sa.client_email || !sa.private_key) die('the service account file has no client_email or private_key');
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const aud = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud,
    iat: now,
    exp: now + 3000,
  })}`;
  const sig = crypto.sign('sha256', Buffer.from(unsigned), sa.private_key).toString('base64url');
  const r = await fetch(aud, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
  });
  const j = await r.json();
  if (!r.ok) die(`token request failed: HTTP ${r.status} ${j.error || ''} ${j.error_description || ''}`);
  return j.access_token;
}

const BASE = 'https://androidpublisher.googleapis.com';

async function call(tok, method, url, { json, file, type } = {}) {
  const headers = { Authorization: `Bearer ${tok}` };
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (file) {
    headers['Content-Type'] = type || 'application/octet-stream';
    body = fs.readFileSync(file);
  }
  console.error(`${method} ${url.replace(BASE, '')}`);
  const r = await fetch(url, { method, headers, body });
  const text = await r.text();
  const j = text ? JSON.parse(text) : {};
  if (!r.ok) {
    const e = j.error || {};
    throw new Error(`HTTP ${r.status} ${e.status || ''}: ${e.message || text}`);
  }
  return j;
}

async function main() {
  loadReleaseEnv();
  const o = parseArgs(process.argv.slice(2));
  const [app, aab] = o.rest;
  if (!['whenboat', 'woodstock'].includes(app) || !aab) {
    console.error(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 22).join('\n'));
    process.exit(2);
  }
  if (!['internal', 'alpha', 'beta', 'production'].includes(o.track)) die(`unknown track ${o.track}`);
  if (!['draft', 'completed'].includes(o.status)) die(`unknown status ${o.status}`);
  if (!fs.existsSync(aab)) die(`no bundle at ${aab}`);
  if (o.mapping && !fs.existsSync(o.mapping)) die(`no mapping file at ${o.mapping}`);

  const pkg = packageName(app);
  const notes = releaseNotes(app, o.notes || path.join(repoRoot(), 'docs', 'release', 'store-listing', 'play'));
  const size = (fs.statSync(aab).size / 1e6).toFixed(1);
  console.error(`${pkg}: ${path.basename(aab)} (${size} MB) to ${o.track}, status ${o.status}, notes in ${notes.map((n) => n.language).join(' ')}`);
  if (o.dry) return;

  const keyFile = process.env.PLAY_SERVICE_ACCOUNT_JSON;
  if (!keyFile) die('PLAY_SERVICE_ACCOUNT_JSON is not set (see release.env.example)');
  if (!fs.existsSync(keyFile)) die('the file named by PLAY_SERVICE_ACCOUNT_JSON does not exist');
  const tok = await accessToken(keyFile);

  const app_ = `${BASE}/androidpublisher/v3/applications/${pkg}`;
  const edit = await call(tok, 'POST', `${app_}/edits`, { json: {} });
  const e = `${app_}/edits/${edit.id}`;
  try {
    const bundle = await call(tok, 'POST', `${BASE}/upload/androidpublisher/v3/applications/${pkg}/edits/${edit.id}/bundles?uploadType=media`, { file: aab });
    const vc = String(bundle.versionCode);
    console.error(`uploaded versionCode ${vc}`);
    if (o.mapping) {
      await call(tok, 'POST', `${BASE}/upload/androidpublisher/v3/applications/${pkg}/edits/${edit.id}/deobfuscationFiles/${vc}/proguard?uploadType=media`, { file: o.mapping });
    }
    const vn = execFileSync('grep', ['-m1', '-E', 'versionName = ', path.join(repoRoot(), 'android', 'app', 'build.gradle.kts')], { encoding: 'utf8' }).match(/"(.+)"/)?.[1];
    await call(tok, 'PUT', `${e}/tracks/${o.track}`, {
      json: { track: o.track, releases: [{ name: vn ? `${vn} (${vc})` : vc, versionCodes: [vc], status: o.status, releaseNotes: notes }] },
    });
    if (o.validate) {
      await call(tok, 'POST', `${e}:validate`);
      console.error('validated; discarding the edit');
      await call(tok, 'DELETE', e);
      return;
    }
    await call(tok, 'POST', `${e}:commit`);
    console.error(`committed: ${pkg} versionCode ${vc} on ${o.track} (${o.status})`);
  } catch (err) {
    console.error(String(err.message || err));
    await call(tok, 'DELETE', e).catch(() => {});
    process.exit(1);
  }
}

main();
