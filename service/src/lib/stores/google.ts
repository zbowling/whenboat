// Reads Google Play's monthly install reports, from the developer account's Cloud
// Storage bucket, and the releases on each track. The service account needs
// only "View app information and download bulk reports".
// Rules: docs/operations.md "Store numbers".
// https://support.google.com/googleplay/android-developer/answer/6135870
// https://developers.google.com/android-publisher/api-ref/rest/v3/applications.tracks.releases
import { askGoogleToken, type GoogleAccount } from "../google-auth.ts";
import { addDays, isDate } from "../time.ts";
import { APPS, column, count, merged, rows, type AppName, type Count, type Days, type Release } from "./doc.ts";

const SCOPES = "https://www.googleapis.com/auth/devstorage.read_only https://www.googleapis.com/auth/androidpublisher";
const TRACKS = ["production", "beta", "alpha", "internal"];
/** Reports are posted days late and corrected, so each run reads the months of this many days again. */
const DAYS_BACK = 60;

export function parseInstalls(text: string, app: AppName): Days {
  const byDate: Days = {};
  for (const row of rows(text, ",")) {
    const date = column(row, "Date");
    if (!isDate(date)) throw new Error("the report has a date that can't be read");
    (byDate[date] ??= []).push({
      app,
      version: column(row, "App Version Code"),
      downloads: count(row, "Daily Device Installs"),
      // "Daily Device Upgrades" stays 0 on days this column has updates.
      updates: count(row, "Update events"),
    });
  }
  return byDate;
}

/** Google writes these files as UTF-16 with a byte order mark. */
const decode = (bytes: ArrayBuffer) => {
  const [a, b] = new Uint8Array(bytes);
  return new TextDecoder(a === 0xff && b === 0xfe ? "utf-16le" : "utf-8").decode(bytes);
};

export async function readGoogle(
  fetcher: typeof fetch,
  account: GoogleAccount,
  bucket: string,
  days: Days,
  today: string,
  now: number,
): Promise<Release[]> {
  const signIn = await askGoogleToken(fetcher, account, SCOPES, now);
  if (!signIn.ok) throw new Error(`Google's sign-in answered ${signIn.status}`);
  const signedIn: unknown = await signIn.json();
  const { access_token: token } = signedIn as { access_token?: string };
  if (!token) throw new Error("Google's sign-in gave no token");
  const headers = { Authorization: `Bearer ${token}` };
  const months = [...new Set(Array.from({ length: DAYS_BACK }, (_, i) => addDays(today, -i).slice(0, 7)))];
  const found: Record<string, Count[]> = {};
  for (const { app, androidPackage } of APPS)
    for (const month of months) {
      const name = `stats/installs/installs_${androidPackage}_${month.replace("-", "")}_app_version.csv`;
      const res = await fetcher(
        `https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(name)}?alt=media`,
        { headers },
      );
      // No report yet: the month has just begun, or the app wasn't out.
      if (res.status === 404) continue;
      if (!res.ok) throw new Error(`Google's install reports answered ${res.status}`);
      for (const [date, counts] of Object.entries(parseInstalls(decode(await res.arrayBuffer()), app)))
        (found[date] ??= []).push(...counts);
    }
  for (const [date, counts] of Object.entries(found)) days[date] = merged(counts);

  const releases: Release[] = [];
  for (const { app, androidPackage } of APPS)
    for (const track of TRACKS) {
      const res = await fetcher(
        `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${androidPackage}/tracks/${track}/releases`,
        { headers },
      );
      // A track with no releases answers 204 with no body.
      if (res.status === 404 || res.status === 204) continue;
      if (!res.ok) throw new Error(`Google Play's releases answered ${res.status}`);
      const body: unknown = await res.json();
      for (const r of (body as { releases?: Listed[] }).releases ?? [])
        releases.push({
          app,
          track,
          name: r.releaseName ?? "",
          builds: (r.activeArtifacts ?? []).flatMap((a) => a.versionCode ?? []),
          state: (r.releaseLifecycleState ?? "").replace("RELEASE_LIFECYCLE_STATE_", "").toLowerCase(),
        });
    }
  return releases;
}

interface Listed {
  releaseName?: string;
  activeArtifacts?: { versionCode?: number }[];
  releaseLifecycleState?: string;
}
