// The files that let a shared boat's link open the app (docs/domain/share-links.md).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const read = (path: string) => readFileSync(join(import.meta.dirname, "../..", path), "utf8");

it("whenboat.app gives the iPhone and iPad app its boat links alone, as that app claims them", () => {
  const file = JSON.parse(read("web/public/.well-known/apple-app-site-association")) as unknown;
  const team = /WB_TEAM_ID = (\S+)/.exec(read("apple/Config/Base.xcconfig"))?.[1];
  const prefix = /WB_BUNDLE_PREFIX = (\S+)/.exec(read("apple/Config/Base.xcconfig"))?.[1];
  expect(file).toMatchObject({
    applinks: { details: [{ appIDs: [`${team ?? ""}.${prefix ?? ""}.app`], components: [{ "/": "/boat/*" }] }] },
  });
  expect(read("apple/WhenBoat/Resources/WhenBoat-iOS.entitlements")).toContain(
    "<string>applinks:whenboat.app</string>",
  );
  expect(read("web/public/_headers")).toMatch(/apple-app-site-association\n {2}Content-Type: application\/json/);
});

it("whenboat.app names the Android app by the certificate Google Play signs it with", () => {
  const file = JSON.parse(read("web/public/.well-known/assetlinks.json")) as unknown;
  expect(file).toEqual([
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: /whenboat\.applicationId=(\S+)/.exec(read("android/gradle.properties"))?.[1],
        sha256_cert_fingerprints: [expect.stringMatching(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/)],
      },
    },
  ]);
});
