// Paid parking sessions from payment transactions (docs/domain/parking.md
// "Paid sessions"). A paid session is not a parked car: it says when parking
// was paid for, never when a space was taken or given up. Pure.

import { parseInstant } from "../time.ts";
import type { ISODateTime } from "../types.ts";

export type Transaction =
  /** Starts a session. */
  | { ref: string; kind: "payment"; lot: string; start: ISODateTime; end: ISODateTime }
  /** Moves a session's end. `of`: the payment, or an extension of it. */
  | { ref: string; kind: "extension"; of: string; end: ISODateTime }
  /** Takes back the payment or extension `of`. */
  | { ref: string; kind: "refund" | "void"; of: string };

export interface PaidSession {
  /** The first payment's `ref`. */
  ref: string;
  lot: string;
  start: ISODateTime;
  end: ISODateTime;
}

export interface Sessions {
  sessions: PaidSession[];
  /** Transactions left out, for the import's report: they name a missing payment, reuse a `ref`, or end before they start. */
  unmatched: string[];
  conflicting: string[];
  invalid: string[];
}

export function paidSessions(transactions: readonly Transaction[]): Sessions {
  const byRef = new Map<string, Transaction>();
  const conflicting = new Set<string>();
  const same = (a: Transaction, b: Transaction) => {
    const flat = (t: Transaction) => JSON.stringify(Object.entries(t).sort(([x], [y]) => (x < y ? -1 : 1)));
    return flat(a) === flat(b);
  };
  for (const t of transactions) {
    const known = byRef.get(t.ref);
    if (known && !same(known, t)) conflicting.add(t.ref);
    byRef.set(t.ref, t);
  }
  for (const ref of conflicting) byRef.delete(ref);

  /** The payment a transaction belongs to, through any chain of extensions. */
  const paymentOf = (t: Transaction): Extract<Transaction, { kind: "payment" }> | null => {
    const seen = new Set<string>();
    let at: Transaction | undefined = t;
    while (at && at.kind !== "payment") {
      if (seen.has(at.ref)) return null;
      seen.add(at.ref);
      at = byRef.get(at.of);
    }
    return at ?? null;
  };

  const undone = new Set<string>();
  const unmatched: string[] = [];
  for (const t of byRef.values()) {
    if (t.kind === "payment") continue;
    if (!paymentOf(t)) unmatched.push(t.ref);
    else if (t.kind !== "extension") undone.add(t.of);
  }

  const ends = new Map<string, ISODateTime>();
  for (const t of byRef.values()) {
    if (t.kind !== "payment" && t.kind !== "extension") continue;
    const payment = paymentOf(t);
    if (!payment || undone.has(t.ref) || undone.has(payment.ref)) continue;
    const known = ends.get(payment.ref);
    if (known === undefined || parseInstant(t.end) > parseInstant(known)) ends.set(payment.ref, t.end);
  }

  const sessions: PaidSession[] = [];
  const invalid: string[] = [];
  for (const [ref, end] of ends) {
    const p = byRef.get(ref);
    if (p?.kind !== "payment") continue;
    if (parseInstant(p.end) > parseInstant(p.start)) sessions.push({ ref, lot: p.lot, start: p.start, end });
    else invalid.push(ref);
  }
  sessions.sort((a, b) => parseInstant(a.start) - parseInstant(b.start) || (a.ref < b.ref ? -1 : 1));
  return { sessions, unmatched: unmatched.sort(), conflicting: [...conflicting].sort(), invalid: invalid.sort() };
}

/** Sessions paid for at an instant. A session has ended at its `end`. */
export const activeAt = (sessions: readonly PaidSession[], lot: string, at: number): number =>
  sessions.filter((s) => s.lot === lot && parseInstant(s.start) <= at && at < parseInstant(s.end)).length;
