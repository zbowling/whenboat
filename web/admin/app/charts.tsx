// The dashboard's two charts, both one color: a bar per name, and a small
// column per day. Heights and widths are SVG attributes, so the page needs no
// inline style.
// Rules: docs/platforms/admin.md.
import { useState } from "react";
import { FEATURE_NAMES, type Usage } from "../lib/api";
import { day } from "../lib/time";

export const nameOf = (name: string) => FEATURE_NAMES[name] ?? name;
const n = new Intl.NumberFormat("en-US");

/** The total of each name, largest first. */
export const TotalBars = ({ usage }: { usage: Usage }) => (
  <Bars caption="Uses of each feature" rows={[...usage.series].sort((a, b) => b.total - a.total)} />
);

/** A bar per name, in the order given. */
export function Bars({ caption, rows }: { caption: string; rows: { name: string; total: number }[] }) {
  const most = Math.max(1, ...rows.map((r) => r.total));
  return (
    <table className="w-full">
      <caption className="sr-only">{caption}</caption>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name} className="border-b border-border">
            <th scope="row" className="w-[128px] py-2 pr-3 text-left font-normal sm:w-[150px]">
              {nameOf(r.name)}
            </th>
            <td className="py-2">
              <svg aria-hidden="true" className="block h-3 w-full">
                <rect width={`${(100 * r.total) / most}%`} height="12" rx="3" className="fill-primary" />
              </svg>
            </td>
            <td className="w-[72px] py-2 text-right tabular-nums">{n.format(r.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const HEIGHT = 56;
const STEP = 10;

/** One name over time: a column per day, on a scale every row shares. */
export function DayColumns({
  name,
  dates,
  counts,
  total,
  most,
  say = (count) => n.format(count),
  inAll = `${n.format(total)} in all`,
}: {
  name: string;
  dates: string[];
  counts: number[];
  total: number;
  most: number;
  /** One day's number in words. */
  say?: (count: number) => string;
  /** All the days in words. */
  inAll?: string;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const shown = picked === null ? null : { date: dates[picked] ?? "", count: counts[picked] ?? 0 };
  const width = dates.length * STEP;
  return (
    <div className="grid gap-x-6 border-b border-border py-3 sm:grid-cols-[150px_1fr]">
      <div>
        <h2 className="font-semibold">{nameOf(name)}</h2>
        <p className="text-muted-foreground tabular-nums">
          {shown ? `${say(shown.count)} on ${day(shown.date)}` : inAll}
        </p>
      </div>
      <svg
        role="img"
        aria-label={`${nameOf(name)}: ${inAll}, from ${day(dates[0] ?? "")} to ${day(dates.at(-1) ?? "")}`}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        preserveAspectRatio="none"
        className="h-14 w-full"
        onPointerLeave={() => {
          setPicked(null);
        }}
      >
        <line x1="0" x2={width} y1={HEIGHT} y2={HEIGHT} className="stroke-border" vectorEffect="non-scaling-stroke" />
        {counts.map((count, i) => {
          const h = count === 0 ? 0 : Math.max(2, (count / most) * (HEIGHT - 2));
          return (
            <g
              key={dates[i]}
              onPointerEnter={() => {
                setPicked(i);
              }}
            >
              <rect x={i * STEP} width={STEP} height={HEIGHT} fill="transparent" />
              <rect
                x={i * STEP + 1}
                y={HEIGHT - h}
                width={STEP - 2}
                height={h}
                className={picked === null || picked === i ? "fill-primary" : "fill-input"}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
