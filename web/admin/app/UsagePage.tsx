import { useState } from "react";
import type { Usage, UsageBy } from "../lib/api";
import { day } from "../lib/time";
import { DayColumns, nameOf } from "./charts";
import { Answer, Empty } from "./parts";
import { useLive } from "./use-live";

const BY: { id: UsageBy; label: string }[] = [
  { id: "feature", label: "Feature" },
  { id: "platform", label: "Platform" },
  { id: "version", label: "App version" },
];

const field = "h-10 cursor-pointer rounded-md border border-input bg-background px-3 text-[15px]";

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
        A count has no rider, device or place in it.
      </p>
      <div className="mt-5 flex flex-wrap items-end gap-4">
        <label className="grid gap-1 text-[13px] text-muted-foreground">
          Time
          <select
            className={field}
            value={days}
            onChange={(e) => {
              setDays(Number(e.target.value));
            }}
          >
            <option value={7}>Last 7 days</option>
            <option value={28}>Last 28 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </label>
        <label className="grid gap-1 text-[13px] text-muted-foreground">
          Counted by
          <select
            className={field}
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
            <details className="mt-6">
              <summary className="cursor-pointer text-primary">Show the numbers</summary>
              <div className="mt-3 max-h-[420px] overflow-auto">
                <table className="text-right text-[13px] tabular-nums">
                  <thead>
                    <tr>
                      <th scope="col" className="py-1 pr-4 text-left font-semibold">
                        Day
                      </th>
                      {rows.map((r) => (
                        <th key={r.name} scope="col" className="px-3 py-1 font-semibold whitespace-nowrap">
                          {nameOf(r.name)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.dates.map((date, i) => (
                      <tr key={date} className="border-t border-border">
                        <th scope="row" className="py-1 pr-4 text-left font-normal whitespace-nowrap">
                          {day(date)}
                        </th>
                        {rows.map((r) => (
                          <td key={r.name} className="px-3">
                            {r.counts[i]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </Answer>
    </>
  );
}
