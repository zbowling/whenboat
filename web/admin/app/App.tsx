// The dashboard's frame, with sign-in, the sidebar and the page picked in it. The page's name is in
// the address's hash, so a link opens it.
// Rules: docs/platforms/admin.md.
import { Bell, ChartColumn, Download, Gauge, LogOut, Route, ToggleRight } from "lucide-react";
import { useEffect, useState } from "react";
import mark from "../../public/mark.svg?raw";
import { Button } from "../../site/components/ui/button";
import { cn } from "../../site/lib/utils";
import { ask, ApiError, type Flags, type Status } from "../lib/api";
import { ago } from "../lib/time";
import { AlertsPage } from "./AlertsPage";
import { DownloadsPage } from "./DownloadsPage";
import { FeaturesPage } from "./FeaturesPage";
import { OverviewPage } from "./OverviewPage";
import { TravelPage } from "./TravelPage";
import { UsagePage } from "./UsagePage";
import { useLive, useNow } from "./use-live";

const PAGES = [
  { id: "overview", label: "Overview", icon: Gauge },
  { id: "features", label: "Features", icon: ToggleRight },
  { id: "usage", label: "Usage", icon: ChartColumn },
  { id: "downloads", label: "Downloads", icon: Download },
  { id: "travel", label: "Travel times", icon: Route },
  { id: "alerts", label: "Alerts", icon: Bell },
] as const;
type PageId = (typeof PAGES)[number]["id"];

const pageFromHash = (): PageId => PAGES.find((p) => `#${p.id}` === location.hash)?.id ?? "overview";

function usePage(): PageId {
  const [page, setPage] = useState(pageFromHash);
  useEffect(() => {
    const read = () => {
      setPage(pageFromHash());
    };
    addEventListener("hashchange", read);
    return () => {
      removeEventListener("hashchange", read);
    };
  }, []);
  return page;
}

const Wordmark = () => (
  <span className="flex items-center gap-2 text-[17px] font-semibold whitespace-nowrap">
    <span aria-hidden="true" className="w-9 shrink-0" dangerouslySetInnerHTML={{ __html: mark }} />
    WhenBoat admin
  </span>
);

interface Me {
  email: string;
}

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => {
    ask<Me>("me").then(setMe, (e: unknown) => {
      setError(e instanceof ApiError ? e : new ApiError(0, String(e)));
    });
  }, []);
  if (me) return <Shell me={me} />;
  if (error) return <SignIn error={error} />;
  return null;
}

function SignIn({ error }: { error: ApiError }) {
  // GitHub sends a person who isn't on the list back here with ?error=….
  const refused = new URLSearchParams(location.search).has("error");
  const [failed, setFailed] = useState<string | null>(null);
  const signIn = async () => {
    setFailed(null);
    try {
      const { url } = await ask<{ url: string }>("auth/sign-in/social", {
        method: "POST",
        body: { provider: "github", callbackURL: "/", errorCallbackURL: "/" },
      });
      location.assign(url);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
    }
  };
  const message = failed ?? (refused ? "That GitHub account can’t open this dashboard." : null);
  return (
    <main className="mx-auto flex min-h-dvh max-w-[340px] flex-col justify-center gap-5 px-6">
      <Wordmark />
      {error.status === 401 ? (
        <>
          <h1 className="text-[28px] leading-tight font-semibold">Sign in to see how WhenBoat is running.</h1>
          <Button onClick={() => void signIn()}>Sign in with GitHub</Button>
        </>
      ) : (
        <p role="alert">{error.message}</p>
      )}
      {message && <p role="alert">{message}</p>}
    </main>
  );
}

function Shell({ me }: { me: Me }) {
  const page = usePage();
  const now = useNow();
  const status = useLive<Status>("regions/sfbay/status");
  const flags = useLive<Flags>("flags");
  const environment = status.data?.environment;
  const signedOut = status.error?.status === 401;
  if (signedOut) return <SignIn error={status.error ?? new ApiError(401, "")} />;
  return (
    <div className="md:grid md:min-h-dvh md:grid-cols-[232px_1fr]">
      <aside className="flex flex-col gap-4 bg-sidebar px-4 pt-4 pb-2 md:sticky md:top-0 md:h-dvh md:gap-8 md:py-6">
        <div className="flex items-center justify-between px-2">
          <Wordmark />
        </div>
        <nav aria-label="Pages" className="flex flex-wrap justify-between md:flex-col md:justify-start md:gap-1">
          {PAGES.map(({ id, label, icon: Icon }) => (
            <a
              key={id}
              href={`#${id}`}
              aria-current={page === id ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-2.5 rounded-md px-1 no-underline md:min-h-10 md:px-2",
                page === id
                  ? "font-semibold text-foreground md:bg-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon aria-hidden="true" size={18} strokeWidth={page === id ? 2.25 : 1.75} className="max-sm:hidden" />
              {label}
            </a>
          ))}
        </nav>
        <div className="mt-auto hidden px-2 text-[13px] text-muted-foreground md:block">
          <p className="truncate">{me.email}</p>
          <SignOut />
        </div>
      </aside>
      <main className="min-w-0 px-6 py-6 md:px-12 md:py-9">
        <div className="mx-auto max-w-[920px]">
          <p className="mb-6 text-[13px] text-muted-foreground" data-testid="freshness">
            {environment && <strong className="font-semibold text-foreground capitalize">{environment}. </strong>}
            {status.error
              ? `Can’t reach the API: ${status.error.message}`
              : status.readAt !== null && `Updated ${ago(now - status.readAt)}.`}
          </p>
          {page === "overview" && <OverviewPage status={status} flags={flags} now={now} />}
          {page === "features" && <FeaturesPage flags={flags} status={status.data} />}
          {page === "usage" && <UsagePage />}
          {page === "downloads" && <DownloadsPage />}
          {page === "travel" && <TravelPage />}
          {page === "alerts" && <AlertsPage timeZone={status.data?.timeZone ?? "America/Los_Angeles"} now={now} />}
          <div className="mt-12 text-[13px] text-muted-foreground md:hidden">
            <p>{me.email}</p>
            <SignOut />
          </div>
        </div>
      </main>
    </div>
  );
}

function SignOut() {
  const [failed, setFailed] = useState(false);
  const signOut = async () => {
    setFailed(false);
    try {
      await ask("auth/sign-out", { method: "POST", body: {} });
      location.assign("/");
    } catch {
      setFailed(true);
    }
  };
  return (
    <>
      <button
        type="button"
        onClick={() => void signOut()}
        className="mt-1 flex min-h-8 cursor-pointer items-center gap-1.5 hover:text-foreground"
      >
        <LogOut aria-hidden="true" size={14} /> Sign out
      </button>
      {failed && <p role="alert">You’re still signed in. Try again.</p>}
    </>
  );
}
