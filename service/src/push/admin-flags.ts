// Answers the admin API's feature flags, the app pack's settings switched in the
// published index (lib/content/flags.ts).
// Rules: docs/domain/content-packs.md "Switching a setting".

import committed from "../../content/app.json" with { type: "json" };
import { badRequest, notFound, unavailable } from "../api/http.ts";
import { APP_INDEX_KEY, readAppPack } from "../lib/content/app.ts";
import {
  allows,
  flagNamed,
  flagStates,
  switchesOf,
  withSwitch,
  type Flag,
  type FlagValue,
} from "../lib/content/flags.ts";
import { contentFileKey, type Fields } from "../lib/content/pack.ts";
import { errorText } from "../lib/errors.ts";
import { getJSON, putJSON } from "../lib/store/types.ts";
import { onlyFields, type Body } from "./app.ts";
import type { PushDeps } from "./run.ts";

type Deps = Pick<PushDeps, "objects" | "store" | "now" | "log">;

const MAX_CHANGES = 20;
/** Tries at a write that another writer got in front of. */
const MAX_WRITES = 3;

interface Stored {
  index: Fields;
  etag: string | null;
}

async function readIndex(deps: Deps): Promise<Stored | null> {
  const stored = await getJSON<Fields>(deps.objects, APP_INDEX_KEY);
  if (!stored) return null;
  if (!readAppPack(stored.value)) throw unavailable("the published app pack is unusable");
  return { index: stored.value, etag: stored.etag };
}

/** The pack every app came with, for the first switch before anything is published. */
async function firstIndex(deps: Deps): Promise<Stored> {
  const pack = readAppPack(committed);
  if (!pack) throw unavailable("the committed app pack is unusable");
  for (const file of Object.values(pack.files))
    if (!(await deps.objects.head(contentFileKey(file.sha256))))
      throw unavailable("the app pack has files that aren't published; publish it first");
  return { index: committed, etag: null };
}

export async function listFlags(deps: Deps) {
  const [stored, changes] = await Promise.all([readIndex(deps), deps.store.flagChanges(MAX_CHANGES)]);
  return {
    revision: stored ? Number(stored.index.revision) : null,
    flags: flagStates(stored?.index ?? null),
    changes: changes.map(({ at, ...c }) => ({ at: new Date(at).toISOString(), ...c })),
  };
}

function valueFrom(flag: Flag, body: Body): FlagValue | null {
  onlyFields(body, ["value"]);
  const { value } = body;
  if (value === null || allows(flag, value)) return value;
  throw badRequest(
    typeof flag.builtIn === "boolean"
      ? "value must be true, false or null"
      : `value must be a whole number from ${flag.min ?? 0} to ${flag.max ?? 0}, or null`,
  );
}

/**
 * Sets a switch, or takes it off with null.
 * Flow: docs/flows/app-content.md#switch-a-setting
 */
export async function putFlag(deps: Deps, name: string, body: Body, preview: boolean, by: string) {
  const flag = flagNamed(name);
  if (!flag) throw notFound(`no flag ${name}`);
  const value = valueFrom(flag, body);
  for (let i = 0; i < MAX_WRITES; i++) {
    const { index, etag } = (await readIndex(deps)) ?? (await firstIndex(deps));
    const next = withSwitch(index, name, value);
    const result = {
      preview,
      changed: next !== null,
      revision: etag === null && !next ? null : Number((next ?? index).revision),
      flag: flagStates(next ?? index).find((f) => f.name === name),
    };
    if (!next || preview) return result;
    const condition = etag === null ? { ifNoneMatch: "*" as const } : { ifMatch: etag };
    if ((await putJSON(deps.objects, APP_INDEX_KEY, next, condition)) === null) continue;
    const before = (switchesOf(index)?.[name] ?? null) as FlagValue | null;
    try {
      await deps.store.recordFlagChange({ at: deps.now(), name, from: before, to: value, by });
    } catch (e) {
      // The switch is on its way to the apps; a missing line in the log mustn't say it failed.
      deps.log(`flag change not recorded: ${errorText(e)}`);
    }
    return result;
  }
  throw unavailable("the flags are being changed by someone else; try again");
}
