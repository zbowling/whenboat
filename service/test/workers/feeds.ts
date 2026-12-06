// Fixture feeds bundled into the test worker (workerd has no host filesystem).
const raw = import.meta.glob<string>("../../fixtures/feeds/*/*.txt", {
  query: "?raw",
  import: "default",
  eager: true,
});

export function feed(name: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, text] of Object.entries(raw)) {
    const [dir, file] = path.split("/").slice(-2);
    if (dir === name) out[file!] = text;
  }
  if (Object.keys(out).length === 0) throw new Error(`no fixture feed ${name}`);
  return out;
}
