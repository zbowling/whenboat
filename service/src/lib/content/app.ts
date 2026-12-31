// The app pack's index (docs/domain/content-packs.md): words and settings that
// replace the ones built into the apps, and rules as a script. The apps' readers follow the same
// rules (`AppPack` in Swift and Kotlin; service/fixtures/content/app.json).
import { isObject } from "../json.ts";
import { areFiles, isRevision, isText, type ContentPack } from "./pack.ts";

/** A breaking change to the index has a new number, and so a new address. */
export const APP_FORMAT = 1;
export const APP_INDEX_KEY = `content/app/${APP_FORMAT}.json`;

/** The rules the apps can run as a script (web/src/lib/rules), if the pack has one. */
export const RULES_FILE = "rules";

export interface AppPack extends ContentPack {
  /** Templates by language and key, as in the string catalogs. */
  text: Record<string, Record<string, string>>;
  /** Switches and numbers by name. An app leaves out what it doesn't know or allow. */
  settings: Record<string, unknown>;
}

const isWords = (v: unknown): v is Record<string, string> => isObject(v) && Object.values(v).every(isText);

/** The pack an index describes, or null when any of it is wrong. */
export function readAppPack(index: unknown): AppPack | null {
  if (!isObject(index) || index.format !== APP_FORMAT) return null;
  const { revision, files = {}, text = {}, settings = {} } = index;
  if (!isRevision(revision) || !areFiles(files, []) || !isObject(settings)) return null;
  if (!isObject(text) || !Object.values(text).every(isWords)) return null;
  return { revision, files, text: text as AppPack["text"], settings };
}
