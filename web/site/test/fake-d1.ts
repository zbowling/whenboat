// A small D1 stand-in for the beta Worker's tests: Node's own SQLite
// (node:sqlite) with the real migration applied, behind the slice of the D1
// API that site/worker/store.ts uses (prepare → bind → first / run).
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { DB, Statement } from "../worker/store";

const MIGRATIONS = new URL("../../migrations/", import.meta.url);

export interface FakeD1 extends DB {
  sqlite: DatabaseSync;
  /** Every row, for assertions. */
  rows(): Record<string, unknown>[];
  /** Make the next statements fail, like an unavailable database. */
  broken: boolean;
}

export function fakeD1(): FakeD1 {
  const sqlite = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS)
    .filter((n) => n.endsWith(".sql"))
    .sort())
    sqlite.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  const db: FakeD1 = {
    sqlite,
    broken: false,
    rows: () => sqlite.prepare("SELECT * FROM signups ORDER BY created_at, email").all(),
    prepare(sql: string): Statement {
      // D1 numbers its parameters ?1, ?2…; node:sqlite binds them positionally the same way.
      const make = (values: unknown[]): Statement => ({
        bind: (...v: unknown[]) => make(v),
        first: <T>() => {
          if (db.broken) return Promise.reject(new Error("D1 unavailable"));
          return Promise.resolve((sqlite.prepare(sql).get(...(values as SQLInputValue[])) ?? null) as T | null);
        },
        run: () => {
          if (db.broken) return Promise.reject(new Error("D1 unavailable"));
          const r = sqlite.prepare(sql).run(...(values as SQLInputValue[]));
          return Promise.resolve({ meta: { changes: Number(r.changes) } });
        },
      });
      return make([]);
    },
  };
  return db;
}
