// A page left open across a deploy (src/lib/client/page-version.ts).
import { describe, expect, it } from "vitest";
import { afterFailure, entryScript } from "../src/lib/client/page-version";

const OLD = "/_astro/index.old.js";
const NEW = "/_astro/index.new.js";

describe("a file that didn't load", () => {
  it("finds the page's own script, not the theme's", () => {
    const html = `<script src="/theme.js"></script><script type="module" src="${NEW}"></script>`;
    expect(entryScript(html)).toBe(NEW);
    expect(entryScript("<p>Not found</p>")).toBeNull();
  });

  it("reloads once for a newer version", () => {
    expect(afterFailure(OLD, NEW, false, undefined)).toBe("reload");
    expect(afterFailure(OLD, NEW, false, NEW)).toBe("stay");
    // A later deploy, in the same tab.
    expect(afterFailure(OLD, NEW, false, "/_astro/index.older.js")).toBe("reload");
  });

  it("stays on the version the site serves", () => {
    expect(afterFailure(NEW, NEW, false, undefined)).toBe("stay");
    expect(afterFailure(NEW, null, false, undefined)).toBe("stay");
    expect(afterFailure(null, NEW, false, undefined)).toBe("stay");
  });

  it("waits while the site can't be reached, then reloads", () => {
    expect(afterFailure(NEW, undefined, false, undefined)).toBe("wait");
    expect(afterFailure(NEW, NEW, true, undefined)).toBe("reload");
    expect(afterFailure(NEW, NEW, true, NEW)).toBe("stay");
  });
});
