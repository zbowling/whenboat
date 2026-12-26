// The few pieces every page shares.
import type { ReactNode } from "react";
import type { ApiError } from "../lib/api";

export function Section({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-10 first:mt-0">
      <h2 className="text-[17px] font-semibold">{title}</h2>
      {note && <p className="mt-1 max-w-[68ch] text-muted-foreground">{note}</p>}
      <div className="mt-3 border-t border-border">{children}</div>
    </section>
  );
}

/** What a list shows when it has no rows. */
export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="py-4 text-muted-foreground">{children}</p>
);

/** Why a part of the page has nothing to show, in the API's words. */
export function Problem({ error }: { error: ApiError }) {
  return (
    <p role="alert" className="mt-4 rounded-md bg-accent px-4 py-3">
      {error.status === 404 ? `The API doesn’t offer this here: ${error.message}.` : error.message}
    </p>
  );
}

export const Loading = () => <p className="py-4 text-muted-foreground">Loading…</p>;
