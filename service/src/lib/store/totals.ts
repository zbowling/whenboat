// The monthly totals of what riders chose to share, in D1 (migrations-sharing/).
import type { SharedTotal, SharedTotals } from "../../api/sharing.ts";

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
}
