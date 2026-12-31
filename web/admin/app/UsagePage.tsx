// The Usage page shows the devices that share counts, per day, by feature, platform or app version.
// Rules: docs/platforms/admin.md, "Pages" (what is counted: docs/flows/sharing.md).
import { useState } from "react";
import type { Usage, UsageBy } from "../lib/api";
import { day } from "../lib/time";
import { DayColumns, nameOf } from "./charts";
import { Answer, DaysPicker, DayTable, Empty, FIELD } from "./parts";
import { useLive } from "./use-live";

const BY: { id: UsageBy; label: string }[] = [
  { id: "feature", label: "Feature" },
  { id: "platform", label: "Platform" },
  { id: "version", label: "App version" },
];

export function UsagePage() {
  const [days, setDays] = useState(28);
  const [by, setBy] = useState<UsageBy>("feature");
  // By platform or version, only app opens: every other sum would count a device once per feature.
  const usage = useLive<Usage>(`usage?days=${days}&by=${by}${by === "feature" ? "" : "&feature=open"}`);
  const data = usage.data;
  const rows = data ? [...data.series].sort((a, b) => b.total - a.total) : [];
  const most = Math.max(1, ...rows.flatMap((r) => r.counts));
  return (
    <>
      <h1 className="text-[28px] font-semibold">Usage</h1>
      <p className="mt-1 max-w-[68ch] text-muted-foreground">
        {by === "feature"
          ? "How many devices used each feature in a day, from riders who chose to share it."
          : "How many devices opened the app in a day, from riders who chose to share it."}{" "}
        A count has no rider, device or place in it. Daily numbers are close estimates.
      </p>
      <div className="mt-5 flex flex-wrap items-end gap-4">
        <DaysPicker days={days} onPick={setDays} />
        <label className="grid gap-1 text-[13px] text-muted-foreground">
          Counted by
          <select
            className={FIELD}
            value={by}
            onChange={(e) => {
              setBy(e.target.value as UsageBy);
            }}
          >
            {BY.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Answer live={usage}>
        {(data) => (
          <>
            <p className="mt-6 text-[13px] text-muted-foreground">
              {day(data.dates[0] ?? "")} to {day(data.dates.at(-1) ?? "")}, a column per day. The tallest is {most}.
              Today isn’t over.
            </p>
            <div className="mt-2 border-t border-border">
              {rows.length === 0 && <Empty>No counts in this time.</Empty>}
              {rows.map((r) => (
                <DayColumns key={r.name} {...r} dates={data.dates} most={most} />
              ))}
            </div>
            <DayTable dates={data.dates} columns={rows.map((r) => ({ name: nameOf(r.name), counts: r.counts }))} />
          </>
        )}
      </Answer>
    </>
  );
}
