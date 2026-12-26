import type { Advisories, Pushes } from "../lib/api";
import { at } from "../lib/time";
import { Empty, Loading, Problem, Section } from "./parts";
import { useLive } from "./use-live";

export function AlertsPage({ timeZone }: { timeZone: string }) {
  const advisories = useLive<Advisories>("regions/sfbay/advisories");
  const pushes = useLive<Pushes>("regions/sfbay/pushes");
  const up = advisories.data?.advisories.filter((a) => a.status !== "ended") ?? [];
  return (
    <>
      <h1 className="mb-6 text-[28px] font-semibold">Alerts</h1>
      <Section title="Advisories up or coming up">
        {!advisories.data ? (
          advisories.error ? (
            <Problem error={advisories.error} />
          ) : (
            <Loading />
          )
        ) : up.length === 0 ? (
          <Empty>None. Riders see no WhenBoat advisory.</Empty>
        ) : (
          <ul>
            {up.map((a) => {
              const [period] = a.activePeriods;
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
        )}
      </Section>
      <Section
        title="Sent to phones"
        note="The last 50, with what Apple and Google answered. Google doesn’t say how many phones follow a route."
      >
        {!pushes.data ? (
          pushes.error ? (
            <Problem error={pushes.error} />
          ) : (
            <Loading />
          )
        ) : pushes.data.pushes.length === 0 ? (
          <Empty>Nothing has been sent.</Empty>
        ) : (
          <ul>
            {pushes.data.pushes.map((p) => (
              <li key={`${p.source}|${p.id}|${p.at}`} className="border-b border-border py-3">
                <p className="font-semibold">{p.header}</p>
                <p className="text-muted-foreground tabular-nums">
                  {at(p.at, timeZone)}, {p.source === "whenboat" ? "from WhenBoat" : "from the operator"}. Apple took{" "}
                  {p.apple.accepted}, refused {p.apple.failed}
                  {p.apple.gone > 0 && `, and ${p.apple.gone} had removed the app`}. Google took{" "}
                  {p.androidTopics.accepted} of {p.androidTopics.accepted + p.androidTopics.failed} routes.
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
