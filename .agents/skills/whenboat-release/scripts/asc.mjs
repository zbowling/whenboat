#!/usr/bin/env node
// Minimal App Store Connect API client for WhenBoat releases (ES256 JWT, no
// dependencies). The key, its id and the issuer id come from the environment
// (see release.env.example); nothing account-specific lives in this file.
//
//   node asc.mjs <command> [args]       (run with no args for the list)
//
// Settings come from the environment or the release env file (below). Every
// write prints what it sends. ASC_DRY_RUN=1 prints writes without
// sending them (reads still go out). Writes are store actions: run them only
// with the owner's go-ahead (docs/release/ship-a-build.md).
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Read the release env file the shell scripts use: RELEASE_ENV, or
// .private/release.env in the main checkout of the repo or worktree this runs
// in (worktrees have no .private/). Values already in the environment win.
// Only plain KEY=value lines; a leading ~/ is expanded.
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
loadReleaseEnv();

const API = 'https://api.appstoreconnect.apple.com';
const DRY = process.env.ASC_DRY_RUN === '1';

function need(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`asc.mjs: ${name} is not set (no .private/release.env in the main checkout and no RELEASE_ENV; see release.env.example)`);
    process.exit(2);
  }
  return v;
}

function keyPath() {
  const kid = need('ASC_KEY_ID');
  const p = process.env.ASC_KEY_PATH || path.join(os.homedir(), '.appstoreconnect', 'private_keys', `AuthKey_${kid}.p8`);
  return p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p;
}

function token() {
  const kid = need('ASC_KEY_ID');
  const iss = need('ASC_ISSUER_ID');
  const key = fs.readFileSync(keyPath());
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'ES256', kid, typ: 'JWT' });
  const body = b64({ iss, iat: now, exp: now + 1100, aud: 'appstoreconnect-v1' });
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${head}.${body}.${sig}`;
}

// One request. Throws on HTTP >= 300 unless raw is set.
export async function api(method, p, body, { raw = false } = {}) {
  const write = method !== 'GET';
  if (write) console.error(`${DRY ? '[dry run] ' : ''}${method} ${p}${body ? ' ' + JSON.stringify(body) : ''}`);
  if (write && DRY) return { status: 0, json: {} };
  const r = await fetch(API + p, {
    method,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const t = await r.text();
  const json = t ? JSON.parse(t) : {};
  if (!raw && r.status >= 300) throw new Error(`${method} ${p} -> ${r.status} ${t.slice(0, 600)}`);
  return { status: r.status, json };
}

const ref = (type, id) => ({ data: { type, id } });

// The numeric app id, looked up from the public bundle id so no account id
// has to be written down anywhere.
async function appId(bundleId) {
  const { json } = await api('GET', `/v1/apps?filter[bundleId]=${encodeURIComponent(bundleId)}&fields[apps]=bundleId,name`);
  const a = json.data.find((x) => x.attributes.bundleId === bundleId);
  if (!a) throw new Error(`no app with bundle id ${bundleId} on this account`);
  return a.id;
}

async function builds(bundleId, limit = 10, number = null) {
  const app = await appId(bundleId);
  const only = number === null ? '' : `&filter[version]=${encodeURIComponent(number)}`;
  const { json } = await api(
    'GET',
    `/v1/builds?filter[app]=${app}${only}&sort=-uploadedDate&limit=${limit}&include=preReleaseVersion,buildBetaDetail` +
      '&fields[builds]=version,processingState,uploadedDate,usesNonExemptEncryption,expired,preReleaseVersion,buildBetaDetail',
  );
  const inc = new Map((json.included || []).map((i) => [`${i.type}/${i.id}`, i.attributes]));
  return json.data.map((b) => {
    const pv = b.relationships.preReleaseVersion.data;
    const bd = b.relationships.buildBetaDetail.data;
    const pva = (pv && inc.get(`${pv.type}/${pv.id}`)) || {};
    const bda = (bd && inc.get(`${bd.type}/${bd.id}`)) || {};
    return {
      id: b.id,
      build: b.attributes.version,
      marketing: pva.version,
      platform: pva.platform,
      processing: b.attributes.processingState,
      encryption: b.attributes.usesNonExemptEncryption,
      expired: b.attributes.expired,
      internal: bda.internalBuildState,
      external: bda.externalBuildState,
      uploaded: b.attributes.uploadedDate,
    };
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const commands = {
  // Raw call: asc.mjs GET /v1/apps   |   asc.mjs PATCH /v1/... '{"data":...}'
  async raw(method, p, body) {
    const { status, json } = await api(method.toUpperCase(), p, body ? JSON.parse(body) : undefined, { raw: true });
    console.log(status);
    console.log(JSON.stringify(json, null, 2));
  },
  async app(bundleId) {
    console.log(await appId(bundleId));
  },
  async builds(bundleId, limit) {
    for (const b of await builds(bundleId, limit || 10)) console.log(Object.values(b).join('\t'));
  },
  // Poll until the build with this number on this platform (IOS or MAC_OS)
  // has finished processing; prints its id. Default wait: 60 min.
  async 'wait-build'(bundleId, number, platform, minutes = '60') {
    const until = Date.now() + Number(minutes) * 60_000;
    for (;;) {
      const b = (await builds(bundleId, 20, number)).find((x) => x.build === String(number) && x.platform === platform);
      if (b && b.processing === 'VALID') return console.log(b.id);
      if (b && ['FAILED', 'INVALID'].includes(b.processing)) throw new Error(`build ${number} ${platform}: ${b.processing}`);
      if (Date.now() > until) throw new Error(`build ${number} ${platform} not processed in ${minutes} min (${b ? b.processing : 'not seen yet'})`);
      console.error(`waiting: build ${number} ${platform} ${b ? b.processing : 'not seen yet'}`);
      await sleep(30_000);
    }
  },
  async groups(bundleId) {
    const { json } = await api('GET', `/v1/apps/${await appId(bundleId)}/betaGroups?fields[betaGroups]=name,isInternalGroup,publicLinkEnabled,hasAccessToAllBuilds`);
    for (const g of json.data) {
      const a = g.attributes;
      console.log([g.id, a.name, a.isInternalGroup ? 'internal' : 'external', a.publicLinkEnabled ? 'public link' : '', a.hasAccessToAllBuilds ? 'all builds' : ''].join('\t'));
    }
  },
  // External groups only. Internal groups refuse this call (422 "Cannot add
  // internal group to a build"); they get builds by themselves.
  async 'add-to-group'(groupId, buildId) {
    await api('POST', `/v1/betaGroups/${groupId}/relationships/builds`, { data: [{ type: 'builds', id: buildId }] });
    console.log('added');
  },
  // "What to Test" (en-US).
  async 'what-to-test'(buildId, text) {
    const { json } = await api('GET', `/v1/builds/${buildId}/betaBuildLocalizations`);
    const loc = json.data.find((l) => l.attributes.locale === 'en-US');
    if (loc) {
      await api('PATCH', `/v1/betaBuildLocalizations/${loc.id}`, { data: { type: 'betaBuildLocalizations', id: loc.id, attributes: { whatsNew: text } } });
    } else {
      await api('POST', '/v1/betaBuildLocalizations', {
        data: { type: 'betaBuildLocalizations', attributes: { locale: 'en-US', whatsNew: text }, relationships: { build: ref('builds', buildId) } },
      });
    }
    console.log('set');
  },
  // The apps answer through ITSAppUsesNonExemptEncryption in Info.plist, so
  // this is not normally needed. Use it only if `builds` shows the
  // encryption column empty.
  async 'set-encryption'(buildId) {
    await api('PATCH', `/v1/builds/${buildId}`, { data: { type: 'builds', id: buildId, attributes: { usesNonExemptEncryption: false } } });
    console.log('set');
  },
  async 'submit-beta'(buildId) {
    const { json } = await api('POST', '/v1/betaAppReviewSubmissions', {
      data: { type: 'betaAppReviewSubmissions', relationships: { build: ref('builds', buildId) } },
    });
    console.log(json.data ? `${json.data.id}\t${json.data.attributes.betaReviewState}` : 'sent');
  },
  async versions(bundleId) {
    const { json } = await api('GET', `/v1/apps/${await appId(bundleId)}/appStoreVersions?fields[appStoreVersions]=platform,versionString,appStoreState,releaseType`);
    for (const v of json.data) {
      const a = v.attributes;
      console.log([v.id, a.platform, a.versionString, a.appStoreState, a.releaseType].join('\t'));
    }
  },
  async localizations(versionId) {
    const { json } = await api('GET', `/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations?fields[appStoreVersionLocalizations]=locale`);
    for (const l of json.data) console.log(`${l.id}\t${l.attributes.locale}`);
  },
  // Choose the build an App Store version ships.
  async 'attach-build'(versionId, buildId) {
    await api('PATCH', `/v1/appStoreVersions/${versionId}/relationships/build`, ref('builds', buildId));
    if (DRY) return console.log('[dry run] not attached');
    const { json } = await api('GET', `/v1/appStoreVersions/${versionId}/build?fields[builds]=version`);
    console.log(`attached build ${json.data.attributes.version}`);
  },
  // Install the provisioning profile with this exact name (a Developer ID
  // profile for the direct Mac build, say) into dir as <uuid>.provisionprofile,
  // for a machine that has none, such as a CI runner. Prints the file.
  async profile(name, dir) {
    const { json } = await api('GET', `/v1/profiles?filter[name]=${encodeURIComponent(name)}&fields[profiles]=name,uuid,profileState,profileContent&limit=20`);
    const live = json.data.filter((p) => p.attributes.name === name && p.attributes.profileState === 'ACTIVE');
    if (live.length !== 1) throw new Error(`${live.length} active profiles named "${name}" (want exactly one)`);
    const { uuid, profileContent } = live[0].attributes;
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${uuid}.provisionprofile`);
    fs.writeFileSync(file, Buffer.from(profileContent, 'base64'), { mode: 0o600 });
    console.log(file);
  },
  // Put build <number> into the App Store version <version> on <platform>
  // (IOS or MAC_OS), making the version if it doesn't exist, and submit it for
  // App Review. The version is set to manual release, so releasing after
  // approval stays a step in App Store Connect. notes-file (plain text) fills
  // What's New in every localization that has none. Safe to run again: a
  // version already waiting for or in review with this build is left as is,
  // and an open, unsent review submission is reused.
  async 'submit-review'(bundleId, platform, version, number, notesFile) {
    if (!['IOS', 'MAC_OS'].includes(platform)) throw new Error(`platform must be IOS or MAC_OS, not ${platform}`);
    const notes = notesFile ? fs.readFileSync(notesFile, 'utf8').trim().slice(0, 4000) : '';
    const app = await appId(bundleId);
    const b = (await builds(bundleId, 50, number)).find((x) => x.build === String(number) && x.platform === platform && x.marketing === version);
    if (!b) {
      if (DRY) return console.log(`[dry run] no build ${number} of ${version} for ${platform} yet; would put it in review`);
      throw new Error(`no build ${number} of ${version} for ${platform}`);
    }
    if (b.processing !== 'VALID') throw new Error(`build ${number} ${platform} is ${b.processing}, not VALID`);
    const { json: vs } = await api(
      'GET',
      `/v1/apps/${app}/appStoreVersions?filter[platform]=${platform}&filter[versionString]=${encodeURIComponent(version)}&fields[appStoreVersions]=versionString,appStoreState,releaseType,build&include=build`,
    );
    let v = vs.data[0];
    if (!v) {
      v = (
        await api('POST', '/v1/appStoreVersions', {
          data: { type: 'appStoreVersions', attributes: { platform, versionString: version, releaseType: 'MANUAL' }, relationships: { app: ref('apps', app) } },
        })
      ).json.data;
      if (DRY) return console.log('[dry run] version not made; stopping');
    }
    const state = v.attributes?.appStoreState;
    const attached = v.relationships?.build?.data?.id;
    if (['WAITING_FOR_REVIEW', 'IN_REVIEW', 'PENDING_DEVELOPER_RELEASE', 'PENDING_APPLE_RELEASE', 'PROCESSING_FOR_APP_STORE', 'READY_FOR_SALE', 'READY_FOR_DISTRIBUTION'].includes(state) && attached === b.id) {
      return console.log(`${platform} ${version} (${number}) is already ${state}`);
    }
    // READY_FOR_REVIEW with this build: added to a submission that wasn't
    // sent (an earlier run stopped there). Send it without editing again.
    const resume = state === 'READY_FOR_REVIEW' && attached === b.id;
    if (resume && v.attributes?.releaseType && v.attributes.releaseType !== 'MANUAL') {
      throw new Error(`${platform} ${version} waits to be sent with releaseType ${v.attributes.releaseType}; set it to manual release in App Store Connect, then run again`);
    }
    if (!resume && state && !['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED'].includes(state)) {
      throw new Error(`${platform} ${version} is ${state}: it can't take a new build`);
    }
    if (!resume) {
      if (v.attributes?.releaseType && v.attributes.releaseType !== 'MANUAL') {
        await api('PATCH', `/v1/appStoreVersions/${v.id}`, { data: { type: 'appStoreVersions', id: v.id, attributes: { releaseType: 'MANUAL' } } });
      }
      if (notes) {
        const { json: locs } = await api('GET', `/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations?fields[appStoreVersionLocalizations]=locale,whatsNew`);
        for (const l of locs.data.filter((x) => !x.attributes.whatsNew)) {
          await api('PATCH', `/v1/appStoreVersionLocalizations/${l.id}`, { data: { type: 'appStoreVersionLocalizations', id: l.id, attributes: { whatsNew: notes } } });
        }
      }
      await api('PATCH', `/v1/appStoreVersions/${v.id}/relationships/build`, ref('builds', b.id));
    }
    // The submission that holds this version (unsent, or sent back by App
    // Review as UNRESOLVED_ISSUES: sending it again resubmits), else an empty
    // unsent one, else a new one.
    const { json: open } = await api('GET', `/v1/reviewSubmissions?filter[app]=${app}&filter[platform]=${platform}&filter[state]=READY_FOR_REVIEW,UNRESOLVED_ISSUES`);
    const itemsOf = async (id) => (await api('GET', `/v1/reviewSubmissions/${id}/items?include=appStoreVersion&limit=50`)).json;
    const holds = (list) => list.data.map((i) => i.relationships?.appStoreVersion?.data?.id || null);
    let sub = null;
    let items = { data: [] };
    let empty = null;
    for (const cand of open.data) {
      const list = await itemsOf(cand.id);
      if (holds(list).includes(v.id)) {
        sub = cand;
        items = list;
        break;
      }
      if (!list.data.length && cand.attributes?.state === 'READY_FOR_REVIEW' && !empty) empty = cand;
    }
    if (!sub) sub = empty;
    if (!sub) {
      sub = (
        await api('POST', '/v1/reviewSubmissions', { data: { type: 'reviewSubmissions', attributes: { platform }, relationships: { app: ref('apps', app) } } })
      ).json.data;
    }
    if (DRY) return console.log('[dry run] not submitted');
    // A reused submission must hold this version alone (or nothing yet).
    const versions = holds(items);
    if (versions.some((id) => id !== v.id)) {
      throw new Error(`an unsent review submission for ${platform} holds other items: send or clear it in App Store Connect first`);
    }
    if (!versions.length) {
      await api('POST', '/v1/reviewSubmissionItems', {
        data: { type: 'reviewSubmissionItems', relationships: { reviewSubmission: ref('reviewSubmissions', sub.id), appStoreVersion: ref('appStoreVersions', v.id) } },
      });
    }
    // App Review sends a rejected item back unresolved; mark it resolved
    // (the new build and notes are the fix) before sending again.
    for (const i of items.data.filter((x) => x.attributes?.state === 'REJECTED' && !x.attributes?.resolved)) {
      await api('PATCH', `/v1/reviewSubmissionItems/${i.id}`, { data: { type: 'reviewSubmissionItems', id: i.id, attributes: { resolved: true } } });
    }
    await api('PATCH', `/v1/reviewSubmissions/${sub.id}`, { data: { type: 'reviewSubmissions', id: sub.id, attributes: { submitted: true } } });
    console.log(`submitted ${platform} ${version} (${number}) for review`);
  },
  // Replace one screenshot set with the PNGs in dir, in name order.
  // Display types used: APP_IPHONE_67, APP_IPHONE_61,
  // APP_IPAD_PRO_3GEN_129, APP_DESKTOP. --dry lists without changing.
  async screenshots(locId, type, dir, flag) {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort();
    const { json: sets } = await api('GET', `/v1/appStoreVersionLocalizations/${locId}/appScreenshotSets?include=appScreenshots&limit=50`);
    let set = sets.data.find((s) => s.attributes.screenshotDisplayType === type);
    console.log(type, 'files', files, 'existing set', set?.id, 'existing shots', set?.relationships.appScreenshots.data.length ?? 0);
    if (flag === '--dry' || DRY) return;
    if (!set) {
      set = (
        await api('POST', '/v1/appScreenshotSets', {
          data: { type: 'appScreenshotSets', attributes: { screenshotDisplayType: type }, relationships: { appStoreVersionLocalization: ref('appStoreVersionLocalizations', locId) } },
        })
      ).json.data;
    }
    for (const s of set?.relationships?.appScreenshots?.data || []) await api('DELETE', `/v1/appScreenshots/${s.id}`);
    for (const f of files) {
      const buf = fs.readFileSync(path.join(dir, f));
      const cr = (
        await api('POST', '/v1/appScreenshots', {
          data: { type: 'appScreenshots', attributes: { fileName: f, fileSize: buf.length }, relationships: { appScreenshotSet: ref('appScreenshotSets', set.id) } },
        })
      ).json.data;
      for (const op of cr.attributes.uploadOperations) {
        const hdr = {};
        for (const h of op.requestHeaders || []) if (h && h.name && h.value != null) hdr[h.name] = String(h.value);
        const off = op.offset ?? 0;
        const r = await fetch(op.url, { method: op.method, headers: hdr, body: buf.subarray(off, off + (op.length ?? buf.length)) });
        if (!r.ok) throw new Error(`upload ${f}: ${r.status}`);
      }
      await api('PATCH', `/v1/appScreenshots/${cr.id}`, {
        data: { type: 'appScreenshots', id: cr.id, attributes: { uploaded: true, sourceFileChecksum: crypto.createHash('md5').update(buf).digest('hex') } },
      });
      console.log('uploaded', f);
    }
  },
};

const usage = `usage: node asc.mjs <command> [args]
  GET|POST|PATCH|DELETE <path> [json]       raw call; prints status and body
  app <bundleId>                            numeric app id
  builds <bundleId> [limit]                 id, build, version, platform, processing, encryption, expired, internal, external, uploaded
  wait-build <bundleId> <number> <IOS|MAC_OS> [minutes]
  groups <bundleId>                         beta groups
  add-to-group <groupId> <buildId>          external groups only
  what-to-test <buildId> <text>             (UNVERIFIED)
  set-encryption <buildId>                  (UNVERIFIED; normally not needed)
  submit-beta <buildId>                     Beta App Review
  versions <bundleId>                       App Store versions and states
  localizations <versionId>
  attach-build <versionId> <buildId>
  profile <name> <dir>                      install an active provisioning profile by name
  submit-review <bundleId> <IOS|MAC_OS> <version> <build> [notes-file]   App Review (UNVERIFIED)
  screenshots <versionLocalizationId> <DISPLAY_TYPE> <dir> [--dry]
env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH (optional), ASC_DRY_RUN=1 (optional),
  read from RELEASE_ENV or .private/release.env in the main checkout when not set`;

const [cmd, ...args] = process.argv.slice(2);
try {
  if (!cmd) {
    console.log(usage);
  } else if (['GET', 'POST', 'PATCH', 'DELETE'].includes(cmd.toUpperCase())) {
    await commands.raw(cmd, ...args);
  } else if (commands[cmd]) {
    await commands[cmd](...args);
  } else {
    console.error(usage);
    process.exit(2);
  }
} catch (e) {
  console.error(`asc.mjs: ${e.message}`);
  process.exit(1);
}
