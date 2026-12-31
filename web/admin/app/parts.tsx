// The few pieces every page shares: sections, tables, and what a page says while it waits or when a read fails.
// Rules: docs/platforms/admin.md.
import type { ReactNode } from "react";
import type { ApiError } from "../lib/api";
import { ago, day } from "../lib/time";
import { useNow, type Live } from "./use-live";

export function Section({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-10 first:mt-0">
      <h2 className="text-[17px] font-semibold">{title}</h2>
      {note && <p className="mt-1 max-w-[68ch] text-muted-foreground">{note}</p>}
      <div className="mt-3 border-t border-border">{children}</div>
    </section>
  );
}

/** What a list shows when it has no rows. */
export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="py-4 text-muted-foreground">{children}</p>
);

export const FIELD = "h-10 cursor-pointer rounded-md border border-input bg-background px-3 text-[15px]";

export const DaysPicker = ({ days, onPick }: { days: number; onPick: (days: number) => void }) => (
  <label className="grid w-fit gap-1 text-[13px] text-muted-foreground">
    Time
    <select
      className={FIELD}
      value={days}
      onChange={(e) => {
        onPick(Number(e.target.value));
      }}
    >
      <option value={7}>Last 7 days</option>
      <option value={28}>Last 28 days</option>
      <option value={90}>Last 90 days</option>
    </select>
  </label>
);

/** Why a part of the page has nothing to show, in the API's words. */
export function Problem({ error }: { error: ApiError }) {
  return (
    <p role="alert" className="mt-4 rounded-md bg-accent px-4 py-3">
      {error.status === 404 ? `The API doesn’t offer this here: ${error.message}.` : error.message}
    </p>
  );
}

/** An answer of the API. When a later read failed, says so above the answer it still has. */
export function Answer<T>({ live, children }: { live: Live<T>; children: (data: T) => ReactNode }) {
  const { data, error, readAt } = live;
  return (
    <>
      {error && <Problem error={error} />}
      {error && readAt !== null && <ReadBefore readAt={readAt} />}
      {data !== null ? children(data) : !error && <Loading />}
    </>
  );
}
const ReadBefore = ({ readAt }: { readAt: number }) => (
  <p className="mt-2 text-muted-foreground">This is from {ago(useNow() - readAt)}.</p>
);

export const Loading = () => <p className="py-4 text-muted-foreground">Loading…</p>;

interface DayTableProps {
  dates: string[];
  /** Null on a day with no reading, which isn't a zero. */
  columns: { name: string; counts: (number | null)[] }[];
}

/** The numbers behind a page's columns, a row per day, for reading without a pointer. */
export const DayTable = ({ dates, columns }: DayTableProps) => (
  <details className="mt-6">
    <summary className="cursor-pointer text-primary">Show the numbers</summary>
    <div className="mt-3 max-h-[420px] overflow-auto">
      <table className="text-right text-[13px] tabular-nums">
        <thead>
          <tr>
            <th scope="col" className="py-1 pr-4 text-left font-semibold">
              Day
            </th>
            {columns.map((r) => (
              <th key={r.name} scope="col" className="px-3 py-1 font-semibold whitespace-nowrap">
                {r.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dates.map((date, i) => (
            <tr key={date} className="border-t border-border">
              <th scope="row" className="py-1 pr-4 text-left font-normal whitespace-nowrap">
                {day(date)}
              </th>
              {columns.map((r) => (
                <td key={r.name} className="px-3">
                  {r.counts[i] === null ? "Not read" : r.counts[i]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </details>
);
