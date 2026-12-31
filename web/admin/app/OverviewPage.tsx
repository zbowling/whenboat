// The Overview page says what needs a look, which features are off, how many devices share, and the week's use.
// Rules: docs/platforms/admin.md, "Pages".
import { CircleAlert, CircleCheck } from "lucide-react";
import type { Flags, Status, Stores, Usage } from "../lib/api";
import { headline, lines } from "../lib/health";
import { features, sharing } from "../lib/sharing";
import { sharingRate, type Rate } from "../lib/stores";
import { day } from "../lib/time";
import { Answer, Empty, Loading, Problem, Section } from "./parts";
import { TotalBars } from "./charts";
import { useLive, type Live } from "./use-live";

export function OverviewPage({ status, flags, now }: { status: Live<Status>; flags: Live<Flags>; now: number }) {
  const usage = useLive<Usage>("usage?days=31&by=feature");
  const stores = useLive<Stores>("stores?days=28");
  if (!status.data) return status.error ? <Problem error={status.error} /> : <Loading />;
  const all = lines(status.data, now);
  return (
    <>
      <h1 className="mb-9 text-[34px] leading-[1.12] font-semibold tracking-[-0.01em] text-balance md:text-[44px]">
        {(flags.data ? headline(all, flags.data, status.error === null) : ["Checking the features…"]).map(
          (sentence) => (
            <span key={sentence} className="block">
              {sentence}{" "}
            </span>
          ),
        )}
      </h1>
      <Section title="Service">
        <dl>
          {all.map((l) => (
            <div
              key={l.part}
              className="grid gap-x-6 border-b border-border py-3 sm:grid-cols-[150px_190px_1fr] sm:items-baseline"
            >
              <dt className="text-muted-foreground">{l.part}</dt>
              <dd className="flex items-center gap-2 font-semibold">
                {l.attention ? (
                  <CircleAlert aria-label="Needs a look" size={16} className="shrink-0" />
                ) : (
                  <CircleCheck aria-hidden="true" size={16} className="shrink-0 text-primary" />
                )}
                {l.says}
              </dd>
              <dd className="text-muted-foreground max-sm:pl-6">{l.detail}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section title="Features that are off">
        <Answer live={flags}>
          {(data) => {
            const off = data.flags.filter((f) => f.value === false);
            if (off.length === 0) return <Empty>None. Turn one off on the Features page.</Empty>;
            return (
              <ul>
                {off.map((f) => (
                  <li key={f.name} className="border-b border-border py-3">
                    <a href="#features" className="font-semibold text-primary no-underline hover:underline">
                      {f.title}
                    </a>
                    <p className="text-muted-foreground">{f.what}</p>
                  </li>
                ))}
              </ul>
            );
          }}
        </Answer>
      </Section>
      <Use usage={usage} stores={stores.data} />
    </>
  );
}

function Use({ usage, stores }: { usage: Live<Usage>; stores: Stores | null }) {
  return (
    <>
      <Section title="Riders who share">
        <Answer live={usage}>{(data) => <Sharers usage={data} stores={stores} />}</Answer>
      </Section>
      {usage.data && (
        <Section title="Used in the last 7 days" note="A device counts a feature once a day.">
          <TotalBars usage={features(usage.data, 7)} />
        </Section>
      )}
    </>
  );
}

function Sharers({ usage, stores }: { usage: Usage; stores: Stores | null }) {
  const { today, month } = sharing(usage);
  const rate = stores && sharingRate(month, stores);
  return (
    <>
      <p className="py-4 text-[20px] font-semibold tabular-nums">
        {month === null
          ? `At least ${devices(today)} so far today.`
          : `${devices(today)} so far today, ${devices(month)} this month.`}
      </p>
      <p className="max-w-[68ch] text-muted-foreground">
        {month === null && "App opens aren’t counted yet, so this is the count of today’s busiest feature. "}
        Only devices whose rider chose to share are counted, WhenBoat and Woodstock together.
      </p>
      {stores && (rate ? <SharingRate rate={rate} /> : <NoRate opens={month !== null} />)}
    </>
  );
}

const SharingRate = ({ rate }: { rate: Rate }) => (
  <>
    <p className="pt-6 pb-4 text-[20px] font-semibold tabular-nums">
      About {rate.percent < 1 ? "1% or less" : `${Math.round(rate.percent)}%`} of downloads share.
    </p>
    <p className="max-w-[68ch] text-muted-foreground">
      This month’s sharing devices against {rate.downloads.toLocaleString("en-US")} downloads since {day(rate.since)}.
      It’s an estimate, and likely low: downloads include apps since deleted, versions before 1.3.0 and riders under 18,
      who are never asked.
    </p>
  </>
);
const NoRate = ({ opens }: { opens: boolean }) => (
  <p className="max-w-[68ch] pt-4 text-muted-foreground">
    {opens
      ? "The share of downloads that share shows here once both stores have reported."
      : "The share of downloads that share shows here once app opens are counted."}
  </p>
);

const devices = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "device" : "devices"}`;
