// The hero's working clock: the app's own calm v3 screen (route, sky answer
// panel, next sailings, footnote) plus the demo's controls. The page's one
// React island.
//
// Every string in the panel and rows comes from the engine via
// site/lib/clock.ts. The page server-renders this component at the pinned
// weekday instant (LeaveClock.astro); mount.tsx hydrates it from the same
// props, then loads the bundled timetable and from there computes every
// answer in the browser. Until the timetable is in, the controls are inert
// and the pinned answer stays as rendered.
//
// The clock is always labelled: the time it's using sits above the route,
// and the switch says whether that's the pinned weekday or the real time.

import { Fragment, useEffect, useState } from "react";
import {
  boardHref,
  canFlip,
  clockView,
  step,
  withOrigin,
  type ClockProps,
  type ClockState,
  type ClockView,
  type Option,
  type Timetable,
} from "../../lib/clock";
import { pinnedClock, realClock, type DemoClock } from "../../lib/clock-provider";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";

export interface LeaveClockProps extends ClockProps {
  /** Browser only: loads the bundled timetable (null if it can't). */
  load?: () => Promise<Timetable | null>;
  /** Browser only: the system clock (clock-provider.ts). */
  read?: () => number;
  /** Browser only: the visitor's IANA time zone. */
  deviceTimeZone?: string;
}

type Load = "loading" | "ready" | "failed";

const ROW_CLASS = { answer: "sel", catchable: undefined, off: "off" } as const;
const WAVE = "M0 22 C 40 22, 60 14, 100 14 S 160 22, 200 22 S 260 14, 300 14 S 360 22, 390 22";

export function LeaveClock(props: LeaveClockProps) {
  const { pin, routes, load, read, deviceTimeZone } = props;
  const [state, setState] = useState<ClockState>(props.state);
  const [tt, setTt] = useState<Timetable | null>(null);
  const [status, setStatus] = useState<Load>("loading");
  const [clock, setClock] = useState<DemoClock | null>(null);
  const [now, setNow] = useState(pin);
  const [tick, setTick] = useState(0);
  const [said, setSaid] = useState("");
  const [firstSailing] = useState(props.view.sailingKey);

  const ready = status === "ready" && tt !== null && clock !== null;
  const view: ClockView = ready ? clockView(tt, state, now, deviceTimeZone ?? tt.timeZone) : props.view;
  const pinned = clock?.pinned ?? true;

  // Load the timetable once hydrated. The pinned clock starts when it's in,
  // so the pinned answer holds until the visitor can change anything.
  useEffect(() => {
    if (!load) return;
    let live = true;
    void load().then((t) => {
      if (!live) return;
      if (!t) {
        setStatus("failed");
        return;
      }
      const c = pinnedClock(pin, read);
      setClock(c);
      setTt(t);
      setNow(c.now());
      setStatus("ready");
    });
    return () => {
      live = false;
    };
  }, [load, read, pin]);

  // One timer, for the next moment anything shown can change. Pinned, the
  // clock moves in whole minutes.
  useEffect(() => {
    if (!ready) return;
    const wait = clock.pinned ? clock.msToNextStep() : Math.min(60_000, Math.max(250, view.nextAt - clock.now() + 5));
    const id = setTimeout(() => {
      setNow(clock.now());
      setTick((n) => n + 1);
    }, wait);
    return () => {
      clearTimeout(id);
    };
  }, [ready, clock, view.nextAt, tick]);

  // Back from the background: catch up at once.
  useEffect(() => {
    if (!ready) return;
    const onShow = () => {
      if (document.visibilityState === "visible") setNow(clock.now());
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [ready, clock]);

  // A visitor action: apply it, then say the new answer (never on a tick).
  function act(next: ClockState, prefix: string, nextClock: DemoClock | null = clock) {
    if (!tt || !nextClock) return;
    const at = nextClock.now();
    setState(next);
    setClock(nextClock);
    setNow(at);
    const v = clockView(tt, next, at, deviceTimeZone ?? tt.timeZone);
    setSaid("");
    setTimeout(() => {
      setSaid(`${prefix}${v.spoken}`);
    }, 60);
  }

  const dests = routes.destinations[state.from] ?? [];
  const nameOf = (list: Option[], id: string) => list.find((o) => o.id === id)?.name ?? id;
  const changed = view.sailingKey !== firstSailing;

  return (
    <figure className="clock" aria-labelledby="wb-try" data-ready={ready}>
      <div className="clock-top">
        <figcaption id="wb-try">Try it. Pick your boat.</figcaption>
        <p className="num">
          <span className="sr-only">The clock this demo uses: </span>
          <span data-testid="clock-now">{view.clock}</span>
        </p>
      </div>

      <div className="app">
        <div className="route" role="group" aria-label="Route">
          <span className="line" aria-hidden="true">
            <span className="dot from" />
            <span className="dot to" />
          </span>
          <div className="stop">
            <label className="lbl" htmlFor="wb-from">
              {view.caption} · From
            </label>
            <Name text={nameOf(routes.origins, state.from)} />
            <select
              id="wb-from"
              value={state.from}
              disabled={!ready}
              onChange={(e) => {
                act(withOrigin(routes, state, e.target.value), "");
              }}
            >
              {routes.origins.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
          <div className="stop">
            <label className="lbl" htmlFor="wb-to">
              To
            </label>
            <Name text={nameOf(dests, state.to)} />
            <select
              id="wb-to"
              value={state.to}
              disabled={!ready}
              onChange={(e) => {
                act({ ...state, to: e.target.value }, "");
              }}
            >
              {dests.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
          <Button
            variant="soft"
            size="icon"
            className="flip"
            aria-label="Switch direction"
            disabled={!ready || !canFlip(routes, state)}
            onClick={() => {
              act({ ...state, from: state.to, to: state.from }, "Switched direction. ");
            }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M7 4v15M3.5 15.5 7 19l3.5-3.5M17 20V5M13.5 8.5 17 5l3.5 3.5" />
            </svg>
          </Button>
        </div>

        <section className="answer" aria-label="When to leave">
          <div key={view.sailingKey} className={changed ? "body changed" : "body"} data-testid="answer">
            <p className="headline" data-testid="headline">
              {view.headline.kind === "figure" ? (
                <>
                  <span className="lead">{view.headline.lead}</span>
                  <span className="figure">
                    {view.headline.parts.map((p, i) =>
                      p.unit ? (
                        <span key={i} className="unit">
                          {p.text}
                        </span>
                      ) : (
                        <Fragment key={i}>{p.text}</Fragment>
                      ),
                    )}
                  </span>
                </>
              ) : (
                <span className="line">{view.headline.text}</span>
              )}
            </p>
            <p className="detail" data-testid="detail">
              {view.detail.map((p, i) => (
                <Fragment key={i}>
                  {i > 0 && (
                    <>
                      {" "}
                      <span className="dot">·</span>{" "}
                    </>
                  )}
                  {p}
                </Fragment>
              ))}
            </p>
            {view.next && (
              <p className="next" data-testid="next">
                {view.next}
              </p>
            )}
            {(view.notes.length > 0 || view.zoneNote) && (
              <ul className="notes" data-testid="notes">
                {view.notes.map((t) => (
                  <li key={t}>
                    <Info />
                    <span>{t}</span>
                  </li>
                ))}
                {view.zoneNote && <li className="zone">{view.zoneNote}</li>}
              </ul>
            )}
          </div>
          <div className="wave" aria-hidden="true">
            <svg className="sea" viewBox="0 0 390 34" preserveAspectRatio="none">
              <path d={WAVE} vectorEffect="non-scaling-stroke" />
            </svg>
            <span className="boat mark">
              <Boat />
            </span>
          </div>
        </section>

        <ol className="rows" aria-label="Next sailings" data-testid="rows">
          {view.rows.map((r) => (
            <li key={r.id} className={ROW_CLASS[r.tone]}>
              <b>
                {r.dep}
                {r.day && <span className="sub">{r.day}</span>}
              </b>
              <span>{r.label}</span>
            </li>
          ))}
        </ol>
        <a className="more link" href={boardHref(state)}>
          Full timetable
        </a>
        <p className="foot" data-testid="foot">
          {view.foot}
        </p>
      </div>

      <div className="controls">
        <div className="steppers">
          <Stepper
            id="access"
            label="Minutes to the terminal"
            value={state.access}
            disabled={!ready}
            onStep={(d) => {
              const next = step(state, "access", d);
              act(next, `${next.access} min to the terminal. `);
            }}
          />
          <Stepper
            id="margin"
            label="Margin"
            value={state.margin}
            disabled={!ready}
            onStep={(d) => {
              const next = step(state, "margin", d);
              act(next, `${next.margin} min margin. `);
            }}
          />
        </div>
        <div className="pin">
          <Switch
            id="wb-pin"
            checked={pinned}
            disabled={!ready}
            aria-labelledby="wb-pin-label"
            aria-describedby="wb-pin-hint"
            onCheckedChange={(on) => {
              act(
                state,
                on ? "Showing a weekday. " : "Showing the real time. ",
                on ? pinnedClock(pin, read) : realClock(read),
              );
            }}
          />
          <p>
            <span id="wb-pin-label">{props.pinLabel}</span>
            <br />
            <span id="wb-pin-hint" className="text-ink2">
              Off uses the real time.
            </span>
          </p>
        </div>
        {status === "failed" && (
          <p className="clock-note" role="status">
            The timetable didn’t load, so the clock stays on a weekday evening. The web board has your boat.
          </p>
        )}
      </div>
      <p className="sr-only" aria-live="polite" data-testid="announce">
        {said}
      </p>
    </figure>
  );
}

/** A terminal name with the chevron kept on the line with its last word. */
function Name({ text }: { text: string }) {
  const words = text.split(" ");
  const last = words.pop() ?? "";
  return (
    <span className="name" aria-hidden="true">
      {words.length > 0 && `${words.join(" ")} `}
      <span className="tail">
        {last}
        <svg
          className="chev"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <path d="M2.5 4.5 6 8l3.5-3.5" />
        </svg>
      </span>
    </span>
  );
}

function Stepper(props: { id: string; label: string; value: number; disabled: boolean; onStep: (d: number) => void }) {
  const labelId = `wb-${props.id}-label`;
  return (
    <div>
      <p id={labelId} className="ctl-lbl">
        {props.label}
      </p>
      <div className="stepper" role="group" aria-labelledby={labelId} data-testid={`step-${props.id}`}>
        <Button
          variant="ghost"
          size="step"
          aria-label="One minute less"
          disabled={props.disabled}
          onClick={() => {
            props.onStep(-1);
          }}
        >
          −
        </Button>
        {/* Not a live region: the clock's own announcement says the new minutes and answer once. */}
        <output aria-labelledby={labelId} aria-live="off">
          {props.value}
        </output>
        <Button
          variant="ghost"
          size="step"
          aria-label="One minute more"
          disabled={props.disabled}
          onClick={() => {
            props.onStep(1);
          }}
        >
          +
        </Button>
      </div>
    </div>
  );
}

function Info() {
  return (
    <svg className="info" viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
      <circle cx="10" cy="10" r="8.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 9v5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="10" cy="6.2" r="1.1" fill="currentColor" />
    </svg>
  );
}

/** The WhenBoat mark (public/mark.svg): boat in ink, speed dash in blue. */
function Boat() {
  return (
    <svg viewBox="0 30 100 50" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M26 42h39q2 0 3 2l7 12q-13 6-47 8 35 1 51-7 7-3 16-3L82 73q-2 4-7 4H26l3-7H13l4-11h6l5-12h-5z M34 48v8h8v-8z M47 48v8h8v-8z M60 48v8h8l-4-8z"
      />
      <path fill="currentColor" d="M42 32h11l5 8H47z" />
      <path className="fill-blue" d="M7 74h17l-2 3H5z" />
    </svg>
  );
}
