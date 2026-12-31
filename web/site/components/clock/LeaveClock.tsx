// The hero's working clock: the app's own calm v3 screen (status bar,
// masthead, route, sky answer panel, next sailings, footnote) inside a drawn
// phone, plus the demo's controls under it. The page's one React island.
//
// Every string in the panel and rows comes from the engine via
// site/lib/clock.ts, in the page's language (props.lang, the engine's
// language input). The demo's labels are the board's own words where the
// board shows the same thing (ui-strings.ts), else the page's (props.words,
// site/i18n/strings/<lang>.ts). The page server-renders this component at the pinned
// weekday instant (LeaveClock.astro), because static HTML can't know the
// time; mount.tsx hydrates it from the same props, then loads the bundled
// timetable and from there computes every answer in the browser, on the
// visitor's real time. Until the timetable is in (or if it can't load), the
// controls are inert and the labelled weekday example stays as rendered.
//
// The clock is always labelled: the time it's using sits above the phone
// ("Example: Mon 5:53 PM" or "Now: Mon 4:48 PM", plus "PT" for a visitor in
// another zone), and the switch says whether that's the weekday example (on)
// or the real time (off, the default once the timetable is in).
// Rules: docs/marketing/site.md, "The hero clock".

import { Fragment, useEffect, useState, type ReactNode } from "react";
import {
  boardHref,
  canFlip,
  clockView,
  fillWords,
  splitDot,
  step,
  withOrigin,
  type ClockProps,
  type ClockState,
  type ClockView,
  type Option,
  type Timetable,
} from "../../lib/clock";
import { pinnedClock, realClock, type DemoClock } from "../../lib/clock-provider";
import { tr } from "../../../src/lib/engine/i18n";
import { uiIn } from "../../../src/lib/client/i18n";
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
  const { pin, routes, load, read, deviceTimeZone, state: initial, lang, words } = props;
  const ui = (key: Parameters<typeof uiIn>[1]) => uiIn(lang, key);
  /** The engine's footnote words as a sentence: `15 min to the terminal. `. */
  const minutes = (key: "toTerminal" | "margin", n: number) =>
    `${tr(lang, `footnote.${key}`, { n })}${tr(lang, "punct.sentenceJoin")}`;
  const [state, setState] = useState<ClockState>(initial);
  const [tt, setTt] = useState<Timetable | null>(null);
  const [status, setStatus] = useState<Load>("loading");
  const [clock, setClock] = useState<DemoClock | null>(null);
  const [now, setNow] = useState(pin);
  const [tick, setTick] = useState(0);
  const [said, setSaid] = useState("");
  // The sailing the running clock started on: the answer fades only when it
  // moves to another sailing after that, never when the real time replaces
  // the weekday example as the timetable comes in.
  const [firstSailing, setFirstSailing] = useState(props.view.sailingKey);

  const ready = status === "ready" && tt !== null && clock !== null;
  const view: ClockView = ready ? clockView(tt, state, now, deviceTimeZone ?? tt.timeZone, lang) : props.view;
  // Without a running clock (first paint, loading, a failed load) the page
  // shows the weekday example, so the switch says so.
  const pinned = clock?.pinned ?? true;

  // Load the timetable once hydrated. When it's in, the clock runs on the
  // visitor's real time; until then the labelled weekday example holds.
  useEffect(() => {
    if (!load) return;
    let live = true;
    void load().then((t) => {
      if (!live) return;
      if (!t) {
        setStatus("failed");
        return;
      }
      const c = realClock(read);
      const at = c.now();
      setClock(c);
      setTt(t);
      setNow(at);
      setFirstSailing(clockView(t, initial, at, deviceTimeZone ?? t.timeZone, lang).sailingKey);
      setStatus("ready");
    });
    return () => {
      live = false;
    };
  }, [load, read, initial, deviceTimeZone, lang]);

  // One timer, for the next moment anything shown can change: the answer
  // (view.nextAt) or the minute in the label and the status bar, which moves
  // even when the answer doesn't ("No boats today" all day). Pinned, the
  // clock moves in whole minutes.
  useEffect(() => {
    if (!ready) return;
    const wait = clock.pinned
      ? clock.msToNextStep()
      : Math.min(clock.msToNextStep(), Math.max(250, view.nextAt - clock.now() + 5));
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
    const v = clockView(tt, next, at, deviceTimeZone ?? tt.timeZone, lang);
    setSaid("");
    setTimeout(() => {
      setSaid(`${prefix}${v.spoken}`);
    }, 60);
  }

  const dests = routes.destinations[state.from] ?? [];
  const nameOf = (list: Option[], id: string) => list.find((o) => o.id === id)?.name ?? id;
  const changed = view.sailingKey !== firstSailing;

  return (
    <figure className="clock" aria-labelledby="wb-try" data-ready={ready} data-pinned={pinned}>
      <figcaption className="clock-top">
        <span id="wb-try">{words.tryIt}</span>
        <span className="when num" data-testid="clock-when">
          <When
            template={pinned ? words.example : words.now}
            time={
              <>
                <span data-testid="clock-now">{view.clock}</span>
                {view.zone && ` ${view.zone}`}
              </>
            }
          />
        </span>
      </figcaption>

      {/* A drawn phone (no real device's shape or marks) around the app's screen. */}
      <div className="device phone live">
        <div className="frame">
          <div className="screen app">
            <StatusBar time={view.time} />
            {/* Under the status bar. On a desktop the phone keeps a phone's shape and this scrolls, as the app does. */}
            <div className="scroll">
              <div className="masthead" aria-hidden="true">
                <span className="brand">
                  <span className="mark">
                    <Boat />
                  </span>
                  WhenBoat
                </span>
                <Gear />
              </div>
              <div className="route" role="group" aria-label={ui("board.route")}>
                <span className="line" aria-hidden="true">
                  <span className="dot from" />
                  <span className="dot to" />
                </span>
                <div className="stop">
                  <label className="lbl" htmlFor="wb-from">
                    {view.caption ? `${view.caption} · ${ui("board.from")}` : ui("board.from")}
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
                    {ui("board.to")}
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
                  aria-label={ui("board.flip")}
                  disabled={!ready || !canFlip(routes, state)}
                  onClick={() => {
                    act({ ...state, from: state.to, to: state.from }, words.saidFlip);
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
                    {/* Up, then down, as on the iOS screen this copies (the board draws it mirrored). */}
                    <path d="M7 20V5M3.5 8.5 7 5l3.5 3.5M17 4v15M13.5 15.5 17 19l3.5-3.5" />
                  </svg>
                </Button>
              </div>

              <section className="answer" aria-label={words.whenToLeave}>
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
                    <Dotted parts={view.detail} />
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

              <ol className="rows" aria-label={words.nextSailings} data-testid="rows">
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
                {ui("upcoming.more")}
              </a>
              <p className="foot" data-testid="foot">
                <Dotted parts={splitDot(view.foot)} />
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="controls">
        <div className="steppers">
          <Stepper
            id="access"
            label={ui("reminder.access")}
            less={ui("settings.lessMinute")}
            more={ui("settings.moreMinute")}
            value={state.access}
            disabled={!ready}
            onStep={(d) => {
              const next = step(state, "access", d);
              act(next, minutes("toTerminal", next.access));
            }}
          />
          <Stepper
            id="margin"
            label={words.margin}
            less={ui("settings.lessMinute")}
            more={ui("settings.moreMinute")}
            value={state.margin}
            disabled={!ready}
            onStep={(d) => {
              const next = step(state, "margin", d);
              act(next, minutes("margin", next.margin));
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
              act(state, on ? words.saidPinned : words.saidReal, on ? pinnedClock(pin, read) : realClock(read));
            }}
          />
          <p>
            <span id="wb-pin-label">{props.pinLabel}</span>
            <br />
            <span id="wb-pin-hint" className="text-ink2">
              {words.pinHint}
            </span>
          </p>
        </div>
        {status === "failed" && (
          <p className="clock-note" role="status">
            {words.failed}
          </p>
        )}
      </div>
      <p className="sr-only" aria-live="polite" data-testid="announce">
        {said}
      </p>
    </figure>
  );
}

/** "Example: {time}" with the time (a node) where `{time}` is, wherever the language puts it. */
function When({ template, time }: { template: string; time: ReactNode }) {
  const at = template.indexOf("{time}");
  if (at < 0) return <>{fillWords(template, {})}</>;
  return (
    <>
      {template.slice(0, at)}
      {time}
      {template.slice(at + "{time}".length)}
    </>
  );
}

/**
 * The engine's words joined by " · ", laid out like the apps'
 * DotSeparatedText: on one line when they fit, else broken at a dot (which
 * stays at the end of its line), each part whole unless it alone is wider
 * than the line. The text reads exactly as the engine wrote it.
 */
function Dotted({ parts }: { parts: string[] }) {
  return parts.map((p, i) => (
    <Fragment key={i}>
      <span className="part">
        {p}
        {i < parts.length - 1 && (
          <>
            {" "}
            <span className="dot">·</span>
          </>
        )}
      </span>
      {i < parts.length - 1 && " "}
    </Fragment>
  ));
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

function Stepper(props: {
  id: string;
  label: string;
  less: string;
  more: string;
  value: number;
  disabled: boolean;
  onStep: (d: number) => void;
}) {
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
          aria-label={props.less}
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
          aria-label={props.more}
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

/**
 * The drawn phone's status bar: the clock the demo is using (h:mm, in the
 * terminal's zone, as the label above the phone says) and generic signal and
 * battery glyphs. Decoration: the label above the phone is what's read out.
 */
function StatusBar({ time }: { time: string }) {
  return (
    <div className="status" aria-hidden="true">
      <span className="num">{time}</span>
      <span className="glyphs">
        <svg viewBox="0 0 18 12" width="18" height="12" fill="currentColor">
          <rect x="0" y="8" width="3" height="4" rx="1" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
          <rect x="10" y="3" width="3" height="9" rx="1" />
          <rect x="15" y="0.5" width="3" height="11.5" rx="1" />
        </svg>
        <svg viewBox="0 0 27 12" width="27" height="12" fill="currentColor">
          <rect
            x="0.75"
            y="0.75"
            width="22.5"
            height="10.5"
            rx="3.25"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            opacity="0.45"
          />
          <rect x="3" y="3" width="15" height="6" rx="1.5" />
          <path d="M25 4.25v3.5a1.9 1.9 0 0 0 0-3.5z" opacity="0.45" />
        </svg>
      </span>
    </div>
  );
}

/** The masthead's gear (the board's eight-tooth outline gear, index.astro). Decoration here. */
function Gear() {
  return (
    <svg
      className="gear"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10.32 5L10.61 2.7A9.4 9.4 0 0 1 13.39 2.7L13.68 5A7.2 7.2 0 0 1 15.76 5.86L17.59 4.44A9.4 9.4 0 0 1 19.56 6.41L18.14 8.24A7.2 7.2 0 0 1 19 10.32L21.3 10.61A9.4 9.4 0 0 1 21.3 13.39L19 13.68A7.2 7.2 0 0 1 18.14 15.76L19.56 17.59A9.4 9.4 0 0 1 17.59 19.56L15.76 18.14A7.2 7.2 0 0 1 13.68 19L13.39 21.3A9.4 9.4 0 0 1 10.61 21.3L10.32 19A7.2 7.2 0 0 1 8.24 18.14L6.41 19.56A9.4 9.4 0 0 1 4.44 17.59L5.86 15.76A7.2 7.2 0 0 1 5 13.68L2.7 13.39A9.4 9.4 0 0 1 2.7 10.61L5 10.32A7.2 7.2 0 0 1 5.86 8.24L4.44 6.41A9.4 9.4 0 0 1 6.41 4.44L8.24 5.86A7.2 7.2 0 0 1 10.32 5Z" />
      <circle cx="12" cy="12" r="3" />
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
