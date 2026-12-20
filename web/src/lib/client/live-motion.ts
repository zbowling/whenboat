import type { Vessel } from "./live-boats";

type Fix = Pick<Vessel, "lat" | "lon" | "bearing">;
export type Glide = (fraction: number) => Fix;

// Draw only the short segment between consecutive fixes. Never project from speed.
export function glide(from: Vessel, to: Vessel): Glide | undefined {
  const elapsed = Date.parse(to.observedAt) - Date.parse(from.observedAt);
  if (from.id !== to.id || !(elapsed > 0 && elapsed <= 60_000)) return;
  if (from.state !== "underway" && to.state !== "underway") return;
  const dx = to.lon - from.lon,
    dy = to.lat - from.lat;
  const metres = Math.hypot(dx * 87_840, dy * 111_240);
  if (metres < 3 || metres > 1200) return;
  const start = from.bearing,
    end = to.bearing;
  return (fraction) => {
    if (fraction >= 1) return to;
    const t = (1 - Math.cos(Math.PI * Math.max(0, fraction))) / 2;
    const bearing =
      start === null || end === null ? end : (start + (((end - start + 540) % 360) - 180) * t + 360) % 360;
    return { lat: from.lat + dy * t, lon: from.lon + dx * t, bearing };
  };
}
