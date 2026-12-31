// The Travel times page shows what the router was asked, how long answers took and how its container is doing.
// Rules: docs/domain/travel-router.md, "Watching it".
import { CircleAlert } from "lucide-react";
import { useState } from "react";
import type { Router, Routers } from "../lib/api";
import { length, megabytes, speedRows, sum, today, wait } from "../lib/router";
import { day } from "../lib/time";
import { Bars, DayColumns } from "./charts";
import { Answer, DaysPicker, DayTable, Empty, Section } from "./parts";
import { useLive } from "./use-live";

const QUESTIONS = [
  ["answered", "Routed"],
  ["cached", "From the cache"],
  ["nothing", "No way there"],
  ["failed", "Not answered"],
] as const;

export function TravelPage() {
  const [days, setDays] = useState(7);
  const routers = useLive<Routers>(`router?days=${days}`);
  return (
    <>
      <h1 className="text-[28px] font-semibold">Travel times</h1>
      <p className="mt-1 max-w-[68ch] text-muted-foreground">
        The router works out the walk, ride and drive between a ferry terminal and a place set on a map. These are
        counts, with no place or terminal in them. Close estimates, a few minutes behind.
      </p>
      <div className="mt-5">
        <DaysPicker days={days} onPick={setDays} />
      </div>
      <Answer live={routers}>
        {(data) => data.routers.map((r) => <OneRouter key={r.environment} router={r} dates={data.dates} />)}
      </Answer>
    </>
  );
}

function OneRouter({ router, dates }: { router: Router; dates: string[] }) {
  const { questions, container } = router;
  const span = `${day(dates[0] ?? "")} to ${day(dates.at(-1) ?? "")}, a column per day. Today isn’t over.`;
  const most = Math.max(1, ...QUESTIONS.flatMap(([key]) => questions[key]));
  const failing = (questions.failed.at(-1) ?? 0) + (container.failedStarts.at(-1) ?? 0) > 0;
  const memory = container.peakMemoryBytes.map((bytes) => bytes ?? 0);
  const peak = Math.max(...memory);
  const running = sum(container.runningMs);
  const starts = sum(container.starts);
  const failedStarts = sum(container.failedStarts);
  return (
    <div className="mt-10">
      <h2 className="text-[13px] text-muted-foreground capitalize">{router.environment}</h2>
      <p className="mb-8 flex items-center gap-2 text-[20px] font-semibold tabular-nums">
        {failing && <CircleAlert aria-label="Needs a look" size={18} className="shrink-0" />}
        {today(router)}
      </p>
      <Section title="Questions" note={span}>
        {QUESTIONS.map(([key, name]) => (
          <DayColumns
            key={key}
            name={name}
            dates={dates}
            counts={questions[key]}
            total={sum(questions[key])}
            most={most}
          />
        ))}
      </Section>
      <Section
        title="How long the router took"
        note="With the wait for its container to start. Answers from the cache aren’t in this."
      >
        {router.speeds.every((s) => s.answers === 0) ? (
          <Empty>No answers in this time.</Empty>
        ) : (
          <Bars caption="Answers by how long they took" rows={speedRows(router.speeds)} />
        )}
      </Section>
      <Section title="The container" note="It starts on a question and stops about two minutes after the last one.">
        <DayColumns
          name="Starts"
          dates={dates}
          counts={container.starts}
          total={starts}
          most={Math.max(1, ...container.starts)}
          inAll={container.averageStartMs === null ? "None" : `${starts}, ${wait(container.averageStartMs)} each`}
        />
        <DayColumns
          name="Time running"
          dates={dates}
          counts={container.runningMs}
          total={running}
          most={Math.max(1, ...container.runningMs)}
          say={length}
          inAll={`About ${length(running)}`}
        />
        <DayColumns
          name="Most memory used"
          dates={dates}
          counts={memory}
          total={peak}
          most={Math.max(1, container.memoryBytes ?? peak)}
          say={(bytes) => (bytes === 0 ? "Not read" : megabytes(bytes))}
          inAll={
            container.memoryBytes === null ? "Not read" : `${megabytes(peak)} of ${megabytes(container.memoryBytes)}`
          }
        />
        {failedStarts > 0 && (
          <p role="alert" className="mt-4 rounded-md bg-accent px-4 py-3">
            It failed to start {failedStarts} {failedStarts === 1 ? "time" : "times"} in these days.
          </p>
        )}
      </Section>
      <DayTable
        dates={dates}
        columns={[
          ...QUESTIONS.map(([key, name]) => ({ name, counts: questions[key] })),
          { name: "Starts", counts: container.starts },
          { name: "Failed starts", counts: container.failedStarts },
          { name: "Minutes running", counts: container.runningMs.map((ms) => Math.round(ms / 60_000)) },
          { name: "Memory, MB", counts: container.peakMemoryBytes.map((b) => b && Math.round(b / 1_048_576)) },
        ]}
      />
    </div>
  );
}
