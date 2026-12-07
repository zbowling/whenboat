// A LocationProvider for unit tests: the grant is whatever the test sets,
// and every fix waits until the test answers it. It records each call, so a
// test can prove a fix was (or wasn't) asked for.
import type { Access, FixResult, LocationProvider } from "../src/lib/client/location";

export class FakeLocation implements LocationProvider {
  supported = true;
  state: Access;
  /** How many times a fix was asked for. */
  calls = 0;
  readonly #waiting: ((r: FixResult) => void)[] = [];
  readonly #watchers: ((a: Access) => void)[] = [];

  constructor(state: Access = "prompt") {
    this.state = state;
  }

  /** While set, a read of the grant waits for it (a slow Permissions API query). */
  accessGate: Promise<unknown> | null = null;

  async access(): Promise<Access> {
    await this.accessGate;
    return this.state;
  }

  watchAccess(onChange: (a: Access) => void): void {
    this.#watchers.push(onChange);
  }

  /** The grant changed (the Permissions API's `change`). */
  setAccess(a: Access): void {
    this.state = a;
    for (const w of this.#watchers) w(a);
  }

  currentFix(): Promise<FixResult> {
    this.calls++;
    return new Promise((resolve) => this.#waiting.push(resolve));
  }

  /** Fixes still waiting for an answer. */
  get pending(): number {
    return this.#waiting.length;
  }

  /**
   * Answers the oldest waiting fix. The browser's no (`denied`) leaves the
   * grant at `denied`, as a real Block does; `dismiss` is a prompt closed
   * without an answer, which leaves it at `prompt`.
   */
  answer(r: FixResult, dismiss = false): void {
    if (r.kind === "denied" && !dismiss) this.state = "denied";
    const next = this.#waiting.shift();
    if (!next) throw new Error("no fix is waiting");
    next(r);
  }
}
