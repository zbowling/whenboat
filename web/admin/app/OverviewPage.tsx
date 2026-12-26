import { CircleAlert, CircleCheck } from "lucide-react";
import type { Flags, Status, Usage } from "../lib/api";
import { headline, lines } from "../lib/health";
import { features, sharing } from "../lib/sharing";
import { Empty, Loading, Problem, Section } from "./parts";
import { TotalBars } from "./charts";
import { useLive, type Live } from "./use-live";

export function OverviewPage({ status, flags, now }: { status: Live<Status>; flags: Live<Flags>; now: number }) {
  const usage = useLive<Usage>("usage?days=31&by=feature");
  if (!status.data) return status.error ? <Problem error={status.error} /> : <Loading />;
  const all = lines(status.data, now);
  const off = flags.data?.flags.filter((f) => f.value === false) ?? [];
  return (
    <>
      <h1 className="mb-9 text-[34px] leading-[1.12] font-semibold tracking-[-0.01em] text-balance md:text-[44px]">
        {(flags.data ? headline(all, flags.data) : ["Checking the features…"]).map((sentence) => (
          <span key={sentence} className="block">
            {sentence}{" "}
          </span>
        ))}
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
        {flags.error && !flags.data ? (
          <Problem error={flags.error} />
        ) : off.length === 0 ? (
          <Empty>None. Turn one off on the Features page.</Empty>
        ) : (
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
        )}
      </Section>
      {usage.data ? (
        <Use usage={usage.data} />
      ) : (
        <Section title="Riders who share">{usage.error ? <Problem error={usage.error} /> : <Loading />}</Section>
      )}
    </>
  );
}

function Use({ usage }: { usage: Usage }) {
  const { today, month } = sharing(usage);
  return (
    <>
      <Section title="Riders who share">
        <p className="py-4 text-[20px] font-semibold tabular-nums">
          {month === null
            ? `At least ${devices(today)} so far today.`
            : `${devices(today)} so far today, ${devices(month)} this month.`}
        </p>
        <p className="max-w-[68ch] text-muted-foreground">
          {month === null && "App opens aren’t counted yet, so this is the count of today’s busiest feature. "}
          Only devices whose rider chose to share are counted, WhenBoat and Woodstock together.
        </p>
      </Section>
      <Section title="Used in the last 7 days" note="A device counts a feature once a day.">
        <TotalBars usage={features(usage, 7)} />
      </Section>
    </>
  );
}

const devices = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "device" : "devices"}`;
