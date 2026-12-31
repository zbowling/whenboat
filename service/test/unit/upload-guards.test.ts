// The tools that upload to the API's bucket by hand refuse production unless
// it is asked for with --yes. `--out` names a folder that isn't there, so even
// a tool that went ahead would have nothing to upload.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SERVICE_ROOT } from "./feeds.ts";

const upload = (tool: string, ...args: string[]) =>
  spawnSync(process.execPath, [`tools/${tool}`, "upload", "--out", join(SERVICE_ROOT, "no-such-folder"), ...args], {
    cwd: SERVICE_ROOT,
    encoding: "utf8",
  });

describe.each(["basemap.ts", "address-search.ts"])("tools/%s upload", (tool) => {
  it("needs --yes for production", () => {
    const r = upload(tool, "--env", "production");
    expect(r.stderr.trim()).toBe("error: production needs --yes");
    expect(r.status).toBe(1);
  });

  it("goes on to read the files with --yes, and for staging without it", () => {
    expect(upload(tool, "--env", "production", "--yes").stderr).toContain("no-such-folder");
    expect(upload(tool, "--env", "staging").stderr).toContain("no-such-folder");
  });
});
