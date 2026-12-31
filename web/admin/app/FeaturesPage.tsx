// The features' switches and numbers. A change is asked about first, with the
// API's own preview, then written.
// Rules: docs/domain/content-packs.md, "Switching a setting".
import { useEffect, useRef, useState } from "react";
import { Button } from "../../site/components/ui/button";
import { Switch } from "../../site/components/ui/switch";
import { ask, type Flag, type FlagChange, type Flags, type FlagValue, type Status } from "../lib/api";
import { at } from "../lib/time";
import { Empty, Loading, Problem, Section } from "./parts";
import type { Live } from "./use-live";

/** A change that is asked about. `to` null: go back to the app's own value. */
interface Change {
  flag: Flag;
  to: FlagValue | null;
}

const said = (v: FlagValue | null) => (v === null ? "no switch" : typeof v === "number" ? String(v) : v ? "on" : "off");

export function FeaturesPage({ flags, status }: { flags: Live<Flags>; status: Status | null }) {
  const [change, setChange] = useState<Change | null>(null);
  const data = flags.data;
  if (!data) return flags.error ? <Problem error={flags.error} /> : <Loading />;
  const switches = data.flags.filter((f) => typeof f.builtIn === "boolean");
  const numbers = data.flags.filter((f) => typeof f.builtIn === "number");
  return (
    <>
      <h1 className="text-[28px] font-semibold">Features</h1>
      <p className="mt-1 mb-6 max-w-[68ch] text-muted-foreground">
        A change reaches a phone after its next timetable update, and shows the next time the app starts. The website
        and Apple Watch don’t use these.
      </p>
      {flags.error && <Problem error={flags.error} />}
      <Section title="Switches">
        <ul>
          {switches.map((flag) => (
            <Row key={flag.name} flag={flag} onReset={setChange}>
              <Switch
                checked={flag.value === true}
                aria-label={flag.title}
                onCheckedChange={(to) => {
                  setChange({ flag, to });
                }}
              />
            </Row>
          ))}
        </ul>
      </Section>
      <Section title="Numbers">
        <ul>
          {numbers.map((flag) => (
            <Row key={flag.name} flag={flag} onReset={setChange}>
              <NumberField key={String(flag.value)} flag={flag} onChange={setChange} />
            </Row>
          ))}
        </ul>
      </Section>
      <Section title="Recent changes">
        {data.changes.length === 0 ? (
          <Empty>No feature has been changed from here.</Empty>
        ) : (
          <Changes changes={data.changes} flags={data.flags} timeZone={status?.timeZone ?? "America/Los_Angeles"} />
        )}
      </Section>
      {change && (
        <Confirm
          key={`${change.flag.name}|${String(change.to)}`}
          change={change}
          environment={status?.environment ?? ""}
          onClose={() => {
            // Only its own: a slow save may end after another change was asked about.
            setChange((open) => (open === change ? null : open));
          }}
          onDone={flags.refresh}
        />
      )}
    </>
  );
}

function Row({ flag, onReset, children }: { flag: Flag; onReset: (c: Change) => void; children: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-6 border-b border-border py-3.5" data-flag={flag.name}>
      <div>
        <p className="font-semibold">{flag.title}</p>
        <p className="max-w-[60ch] text-muted-foreground">{flag.what}</p>
        {flag.setBy === "admin" && (
          <button
            type="button"
            className="mt-1 cursor-pointer text-[13px] text-primary hover:underline"
            onClick={() => {
              onReset({ flag, to: null });
            }}
          >
            Set here. Use the app’s own value ({said(flag.builtIn)})
          </button>
        )}
      </div>
      {children}
    </li>
  );
}

function NumberField({ flag, onChange }: { flag: Flag; onChange: (c: Change) => void }) {
  const [text, setText] = useState(String(flag.value));
  const to = Number(text);
  const valid = Number.isInteger(to) && text.trim() !== "" && to >= (flag.min ?? 0) && to <= (flag.max ?? Infinity);
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && to !== flag.value) onChange({ flag, to });
      }}
    >
      <input
        type="number"
        min={flag.min}
        max={flag.max}
        value={text}
        aria-label={`${flag.title}, ${flag.min ?? 0} to ${flag.max ?? 0}`}
        onChange={(e) => {
          setText(e.target.value);
        }}
        className="h-10 w-[72px] rounded-md border border-input bg-background px-2 text-right tabular-nums"
      />
      <Button type="submit" variant="ghost" disabled={!valid || to === flag.value}>
        Change
      </Button>
    </form>
  );
}

function Changes({ changes, flags, timeZone }: { changes: FlagChange[]; flags: Flag[]; timeZone: string }) {
  return (
    <ul>
      {changes.map((c) => (
        <li
          key={`${c.at}|${c.name}`}
          className="grid gap-x-6 border-b border-border py-2.5 sm:grid-cols-[150px_1fr_auto]"
        >
          <span className="text-muted-foreground tabular-nums">{at(c.at, timeZone)}</span>
          <span>
            {flags.find((f) => f.name === c.name)?.title ?? c.name}: {said(c.from)} to {said(c.to)}
          </span>
          <span className="text-muted-foreground">by {c.by}</span>
        </li>
      ))}
    </ul>
  );
}

/** shadcn/ui's alert dialog on the browser's own <dialog>, which needs no inline style. */
function Confirm({
  change: { flag, to },
  environment,
  onClose,
  onDone,
}: {
  change: Change;
  environment: string;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What the API says the value would be; null until it has answered. */
  const [next, setNext] = useState<FlagValue | null>(null);
  const path = `flags/${flag.name}`;
  useEffect(() => {
    dialog.current?.showModal();
    ask<{ flag: Flag }>(`${path}?preview=true`, { method: "PUT", body: { value: to } }).then(
      (r) => {
        setNext(r.flag.value);
      },
      (e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
      },
    );
  }, [path, to]);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await ask(path, { method: "PUT", body: { value: to } });
      await onDone();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  const verb =
    to === null ? "Use the app’s own value" : to === true ? "Turn on" : to === false ? "Turn off" : `Set to ${to}`;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-title"
      onClose={onClose}
      className="m-auto w-[min(440px,calc(100vw-32px))] rounded-md bg-background p-6 text-foreground"
    >
      <h2 id="confirm-title" className="text-[20px] font-semibold">
        {verb}: {flag.title}?
      </h2>
      <p className="mt-2 text-muted-foreground">
        {next === null
          ? "Checking with the API…"
          : `It goes from ${said(flag.value)} to ${said(next)} for every rider of the ${environment} apps, the next time their app updates and starts.`}
      </p>
      {error && (
        <p role="alert" className="mt-3">
          {error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => dialog.current?.close()}>
          Cancel
        </Button>
        <Button disabled={busy || next === null} onClick={() => void save()}>
          {verb}
        </Button>
      </div>
    </dialog>
  );
}
