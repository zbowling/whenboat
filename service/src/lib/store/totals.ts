// The monthly totals of what riders chose to share, in D1 (migrations-sharing/).
// Rules: docs/flows/sharing.md "Send what was shared", "Read the counts".
import type { SharedTotal, SharedTotals, StoredTotal } from "../../api/sharing.ts";

export class D1Totals implements SharedTotals {
  private readonly db: D1Database;
  constructor(db: D1Database) {
    this.db = db;
  }

  async add(month: string, t: SharedTotal): Promise<void> {
    await this.db
      .prepare(
        "INSERT INTO shared_totals (month, kind, subject, distance, platform, app_version, total) VALUES (?, ?, ?, ?, ?, ?, 1) " +
          "ON CONFLICT DO UPDATE SET total = total + 1",
      )
      .bind(month, t.kind, t.subject, t.distance, t.platform, t.appVersion)
      .run();
  }

  /** Every total, newest month first. */
  async list(): Promise<StoredTotal[]> {
    const { results } = await this.db
      .prepare(
        "SELECT month, kind, subject, distance, platform, app_version AS appVersion, total FROM shared_totals " +
          "ORDER BY month DESC, kind DESC, subject, distance, platform, app_version",
      )
      .all<StoredTotal>();
    return results;
  }
}
