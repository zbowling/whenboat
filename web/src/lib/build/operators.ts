// The operators credited in the static HTML (the board's footer, About
// and noscript fallback, and whenboat.com's footer): every operator in the
// manifest of the timetable built into this site
// (public/data/<region>-snapshot.deflate), so the static credit always names
// the operators whose times the site can show. At runtime the board replaces
// it with the live manifest's (main.ts drawSource).
// Rules: docs/platforms/web.md, "How the board works".

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateRawSync } from "node:zlib";
import { parseSnapshot } from "../client/snapshot";
import { OPERATOR_ATTRIBUTION, OPERATOR_FALLBACK, REGION } from "../config";

export interface OperatorCredit {
  name: string;
  url: string;
  /** The manifest's own words, without the closing full stop: `Timetable data from Golden Gate Ferry`. */
  credit: string;
}

/** Relative to web/, where every build, test and script runs. */
const snapshotFile = resolve(`public/data/${REGION}-snapshot.deflate`);

/** Operators of the bundled timetable, in the manifest's order. Never empty. */
export function bundledOperators(file = snapshotFile): OperatorCredit[] {
  const fallback = [{ ...OPERATOR_FALLBACK, credit: OPERATOR_ATTRIBUTION.replace(/\.\s*$/, "") }];
  let operators: OperatorCredit[] = [];
  try {
    const snapshot = parseSnapshot(JSON.parse(inflateRawSync(readFileSync(file)).toString("utf8")), REGION);
    operators = (snapshot?.manifest.operators ?? []).map((o) => ({
      name: o.name,
      url: o.url,
      credit: o.attribution.replace(/\.\s*$/, ""),
    }));
  } catch {
    /* no readable snapshot: the fallback below */
  }
  return operators.length ? operators : fallback;
}
