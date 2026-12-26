import { useState } from "react";
import type { Release, StoreNumbers, Stores } from "../lib/api";
import { APP_NAMES, downloadsByApp, STORE_NAMES, versionName, versionTotals } from "../lib/stores";
import { day } from "../lib/time";
import { DayColumns } from "./charts";
import { Answer, DaysPicker, DayTable, Empty, Section } from "./parts";
import { useLive } from "./use-live";

const n = new Intl.NumberFormat("en-US");

export function DownloadsPage() {
  const [days, setDays] = useState(28);
  const stores = useLive<Stores>(`stores?days=${days}`);
  return (
    <>
      <h1 className="text-[28px] font-semibold">Downloads</h1>
      <p className="mt-1 max-w-[68ch] text-muted-foreground">
        What the stores report, read once a day. The App Store is a day behind, and Google Play up to a week. The App
        Store’s count leaves out downloading the app again.
      </p>
      <div className="mt-5">
        <DaysPicker days={days} onPick={setDays} />
      </div>
      <Answer live={stores}>
        {(data) => (
          <div className="mt-10">
            {data.stores.map((s) => (
              <Store key={s.store} store={s} releases={data.releases} />
            ))}
            <Releases releases={data.releases} />
          </div>
        )}
      </Answer>
    </>
  );
}

function Store({ store, releases }: { store: StoreNumbers; releases: Release[] }) {
  const apps = downloadsByApp(store);
  const versions = versionTotals(store);
  const most = Math.max(1, ...apps.flatMap((a) => a.counts));
  const [first, last] = [store.dates[0], store.dates.at(-1)];
  return (
    <Section
      title={STORE_NAMES[store.store]}
      note={first && last && `${day(first)} to ${day(last)}, the last day reported. A column per day.`}
    >
      {store.error && (
        <p role="alert" className="mt-4 rounded-md bg-accent px-4 py-3">
          The last read failed: {store.error}
        </p>
      )}
      {versions.length === 0 ? (
        <Empty>{store.since ? "No downloads or updates in this time." : "No report has been read yet."}</Empty>
      ) : (
        <>
          {apps.map(({ app, ...counts }) => (
            <DayColumns key={app} name={APP_NAMES[app]} dates={store.dates} most={most} {...counts} />
          ))}
          <table className="mt-4 w-full max-w-[560px] text-right tabular-nums">
            <caption className="sr-only">{STORE_NAMES[store.store]}, by version</caption>
            <thead>
              <tr className="text-[13px] text-muted-foreground">
                <th scope="col" className="py-1 text-left font-normal">
                  Version
                </th>
                <th scope="col" className="w-[92px] py-1 font-normal">
                  Downloads
                </th>
                <th scope="col" className="w-[92px] py-1 font-normal">
                  Updates
                </th>
              </tr>
            </thead>
            <tbody>
              {versions.map((v) => (
                <tr key={`${v.app} ${v.version}`} className="border-t border-border">
                  <th scope="row" className="py-2 text-left font-normal">
                    {APP_NAMES[v.app]} {versionName(store.store, v.app, v.version, releases)}
                  </th>
                  <td>{n.format(v.downloads)}</td>
                  <td>{n.format(v.updates)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <DayTable dates={store.dates} columns={apps.map(({ app, counts }) => ({ name: APP_NAMES[app], counts }))} />
        </>
      )}
    </Section>
  );
}

const TRACKS: Record<string, string> = {
  production: "Production",
  beta: "Open testing",
  alpha: "Closed testing",
  internal: "Internal testing",
};

const Releases = ({ releases }: { releases: Release[] }) => (
  <Section title="On Google Play now">
    {releases.length === 0 ? (
      <Empty>No releases have been read yet.</Empty>
    ) : (
      <ul>
        {releases.map((r) => (
          <li
            key={`${r.app} ${r.track} ${r.name} ${r.builds.join()}`}
            className="grid gap-x-6 border-b border-border py-3 sm:grid-cols-[150px_1fr_auto]"
          >
            <span className="text-muted-foreground">{TRACKS[r.track] ?? r.track}</span>
            <span className="font-semibold">
              {APP_NAMES[r.app]} {r.name || r.builds.join(", ")}
            </span>
            <span className="text-muted-foreground first-letter:uppercase">{r.state.replaceAll("_", " ")}</span>
          </li>
        ))}
      </ul>
    )}
  </Section>
);
