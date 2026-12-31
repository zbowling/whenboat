// The Alerts page lists the advisories that are up or coming, and what was pushed to phones.
// Rules: docs/platforms/admin.md, "Pages".
import type { Advisories, Pushes } from "../lib/api";
import { at, periodToShow } from "../lib/time";
import { Answer, Empty, Section } from "./parts";
import { useLive } from "./use-live";

export function AlertsPage({ timeZone, now }: { timeZone: string; now: number }) {
  const advisories = useLive<Advisories>("regions/sfbay/advisories");
  const pushes = useLive<Pushes>("regions/sfbay/pushes");
  return (
    <>
      <h1 className="mb-6 text-[28px] font-semibold">Alerts</h1>
      <Section title="Advisories up or coming up">
        <Answer live={advisories}>
          {(data) => {
            const up = data.advisories.filter((a) => a.status !== "ended");
            if (up.length === 0) return <Empty>None. Riders see no WhenBoat advisory.</Empty>;
            return (
              <ul>
                {up.map((a) => {
                  const period = periodToShow(a.activePeriods, now);
                  return (
                    <li key={a.id} className="border-b border-border py-3">
                      <p className="font-semibold">{a.header}</p>
                      <p className="text-muted-foreground">
                        {a.status === "active" ? "Up" : "Starts"} {period ? at(period.start, timeZone) : ""},{" "}
                        {period?.end ? `ends ${at(period.end, timeZone)}` : "until it is taken down"}
                      </p>
                    </li>
                  );
                })}
              </ul>
            );
          }}
        </Answer>
      </Section>
      <Section
        title="Sent to phones"
        note="The last 50, with what Apple and Google answered. Google doesn’t say how many phones follow a route."
      >
        <Answer live={pushes}>
          {(data) =>
            data.pushes.length === 0 ? (
              <Empty>Nothing has been sent.</Empty>
            ) : (
              <ul>
                {data.pushes.map((p) => (
                  <li key={`${p.source}|${p.id}|${p.at}`} className="border-b border-border py-3">
                    <p className="font-semibold">{p.header}</p>
                    <p className="text-muted-foreground tabular-nums">
                      {at(p.at, timeZone)}, {p.source === "whenboat" ? "from WhenBoat" : "from the operator"}. Apple
                      took {p.apple.accepted}, refused {p.apple.failed}
                      {p.apple.gone > 0 && `, and ${p.apple.gone} had removed the app`}. Google took{" "}
                      {p.androidTopics.accepted} of {p.androidTopics.accepted + p.androidTopics.failed} routes.
                    </p>
                  </li>
                ))}
              </ul>
            )
          }
        </Answer>
      </Section>
    </>
  );
}
