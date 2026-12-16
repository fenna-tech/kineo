import { describe, expect, it } from "vitest";
import { buildManifest } from "./updater-manifest.ts";

const NOW = new Date("2026-12-20T18:00:00Z");
const SIGNATURES = new Map([
  ["Kineo.app.tar.gz.sig", "mac-signature\n"],
  ["Kineo_0.1.7_x64-setup.exe.sig", "windows-signature"],
  ["Kineo_0.1.7_amd64.AppImage.sig", "linux-signature"],
]);

describe("updater manifest", () => {
  it("points each platform at its update file and signature", () => {
    const manifest = buildManifest(SIGNATURES, "v0.1.7", "fenna-tech/kineo", NOW);
    const base = "https://github.com/fenna-tech/kineo/releases/download/v0.1.7";
    expect(manifest).toEqual({
      version: "0.1.7",
      pub_date: "2026-12-20T18:00:00.000Z",
      platforms: {
        "darwin-aarch64": { url: `${base}/Kineo.app.tar.gz`, signature: "mac-signature" },
        "darwin-x86_64": { url: `${base}/Kineo.app.tar.gz`, signature: "mac-signature" },
        "windows-x86_64": {
          url: `${base}/Kineo_0.1.7_x64-setup.exe`,
          signature: "windows-signature",
        },
        "linux-x86_64": {
          url: `${base}/Kineo_0.1.7_amd64.AppImage`,
          signature: "linux-signature",
        },
      },
    });
  });

  it("refuses a release that's missing a platform", () => {
    const withoutWindows = new Map(SIGNATURES);
    withoutWindows.delete("Kineo_0.1.7_x64-setup.exe.sig");
    expect(() => buildManifest(withoutWindows, "v0.1.7", "fenna-tech/kineo", NOW)).toThrow(
      "Expected one -setup.exe.sig file for windows-x86_64, found 0.",
    );
  });
});
