// Response validators compiled from contracts/openapi.yaml (OpenAPI 3.1 →
// JSON Schema 2020-12), so tests check the real contract, not a copy.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Ajv2020, { type AnySchema, type ValidateFunction } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { parse } from "yaml";
import { SERVICE_ROOT } from "./feeds.ts";

type JsonObject = Record<string, unknown>;
const isObject = (v: unknown): v is JsonObject => typeof v === "object" && v !== null && !Array.isArray(v);

/** Walks a parsed document; undefined when any step is missing. */
function at(value: unknown, ...path: string[]): unknown {
  let v = value;
  for (const k of path) v = isObject(v) ? v[k] : undefined;
  return v;
}

export const spec: unknown = parse(readFileSync(join(SERVICE_ROOT, "contracts", "openapi.yaml"), "utf8"));

const rewrite = (node: unknown): unknown => {
  if (Array.isArray(node)) return node.map(rewrite);
  if (!isObject(node)) return node;
  const out: JsonObject = {};
  for (const [k, v] of Object.entries(node)) {
    out[k] =
      k === "$ref" && typeof v === "string" ? v.replace("#/components/schemas/", "contract#/$defs/") : rewrite(v);
  }
  return out;
};

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ $id: "contract", $defs: rewrite(at(spec, "components", "schemas")) as JsonObject });

function responseFor(path: string, method: string, status: string): unknown {
  const r = at(spec, "paths", path, method, "responses", status);
  if (r === undefined) throw new Error(`contract has no ${method.toUpperCase()} ${path} ${status}`);
  const ref = at(r, "$ref");
  return typeof ref === "string" ? at(spec, "components", "responses", ref.split("/").pop() ?? "") : r;
}

const compiled = new Map<string, ValidateFunction>();

/** Throws with ajv's errors when `body` does not match the documented response. */
export function assertMatches(path: string, method: string, status: number, body: unknown): void {
  const id = `${method} ${path} ${status}`;
  let validate = compiled.get(id);
  if (!validate) {
    const schema = at(responseFor(path, method, String(status)), "content", "application/json", "schema");
    if (schema === undefined) throw new Error(`contract has no JSON body for ${id}`);
    validate = ajv.compile(rewrite(schema) as AnySchema);
    compiled.set(id, validate);
  }
  if (!validate(body)) {
    throw new Error(
      `${id} violates the contract: ${ajv.errorsText(validate.errors)}\n${JSON.stringify(body).slice(0, 500)}`,
    );
  }
}

/** Throws when `body` is not a request the contract allows. */
export function assertRequest(path: string, body: unknown): void {
  const schema = at(spec, "paths", path, "post", "requestBody", "content", "application/json", "schema");
  if (schema === undefined) throw new Error(`contract has no request body for ${path}`);
  if (!ajv.validate(rewrite(schema) as AnySchema, body)) throw new Error(ajv.errorsText());
}

export function documentedStatuses(path: string, method: string): string[] {
  const responses = at(spec, "paths", path, method, "responses");
  return isObject(responses) ? Object.keys(responses) : [];
}

const cacheDoc = at(spec, "components", "headers", "CacheControl", "description");

/** Cache-Control values from the contract's CacheControl header description. */
export const CONTRACT_CACHE: Record<string, string> = Object.fromEntries(
  [...(typeof cacheDoc === "string" ? cacheDoc : "").matchAll(/^([^:\n]+):\s*`([^`]+)`/gm)].map((m) => [
    (m[1] ?? "").trim(),
    m[2] ?? "",
  ]),
);
