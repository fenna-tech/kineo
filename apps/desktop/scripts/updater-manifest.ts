/**
 * Writes latest.json, the file the desktop app's updater reads (src-tauri/src/updater.rs),
 * for one release. The release workflow (.github/workflows/desktop-release.yml) runs it
 * after every build has uploaded its update file and signature:
 *
 *   node apps/desktop/scripts/updater-manifest.ts <folder with the .sig files> <tag> <owner/repo>
 *
 * It prints the JSON. The app reads it from the newest published release, so a draft
 * reaches nobody until it's published.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Updater platform keys, and the end of the update file each one installs. */
const PLATFORMS = [
  // One universal Mac build covers Apple silicon and Intel.
  { keys: ["darwin-aarch64", "darwin-x86_64"], suffix: ".app.tar.gz" },
  { keys: ["windows-x86_64"], suffix: "-setup.exe" },
  { keys: ["linux-x86_64"], suffix: ".AppImage" },
] as const;

export type Manifest = {
  version: string;
  pub_date: string;
  platforms: Record<string, { url: string; signature: string }>;
};

/**
 * Builds the manifest from the release's signature files (file name → contents).
 * Throws if a platform's signature is missing, so a release never offers an update
 * to only some computers by mistake.
 */
export function buildManifest(
  signatures: ReadonlyMap<string, string>,
  tag: string,
  repo: string,
  now: Date,
): Manifest {
  const platforms: Manifest["platforms"] = {};
  for (const { keys, suffix } of PLATFORMS) {
    const matches = [...signatures.keys()].filter((name) => name.endsWith(`${suffix}.sig`));
    const [sigName] = matches;
    if (matches.length !== 1 || sigName === undefined) {
      throw new Error(
        `Expected one ${suffix}.sig file for ${keys.join(" and ")}, found ${matches.length}.`,
      );
    }
    const file = sigName.slice(0, -".sig".length);
    const entry = {
      url: `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(file)}`,
      signature: (signatures.get(sigName) ?? "").trim(),
    };
    for (const key of keys) platforms[key] = entry;
  }
  return { version: tag.replace(/^v/, ""), pub_date: now.toISOString(), platforms };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [folder, tag, repo] = process.argv.slice(2);
  if (!folder || !tag || !repo) {
    throw new Error("Usage: updater-manifest.ts <folder with .sig files> <tag> <owner/repo>");
  }
  const signatures = new Map(
    readdirSync(folder)
      .filter((name) => name.endsWith(".sig"))
      .map((name) => [name, readFileSync(join(folder, name), "utf8")] as const),
  );
  process.stdout.write(
    `${JSON.stringify(buildManifest(signatures, tag, repo, new Date()), null, 2)}\n`,
  );
}
