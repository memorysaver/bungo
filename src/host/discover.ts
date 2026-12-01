/**
 * What an agent would load on its own, besides what bungo hands it.
 *
 * Agent CLIs discover instruction files and skill folders from the cwd, its
 * ancestors and the home directory. The host runs agents in an isolated run
 * dir so the ancestor set is empty, and records whatever is still visible, so
 * a run's record separates "selected by bungo" from "visible in the
 * environment" instead of treating the first as everything.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import type { NativeDiscovery } from "../adapters/index.ts";
import { treeDigest } from "../core/digest.ts";
import { hashFile, listFiles } from "./fsio.ts";

export interface Discoverable {
  /** "ancestor": relative to the run dir. "home": relative to the home directory. */
  scope: "ancestor" | "home";
  path: string;
  kind: "file" | "dir";
  sha256: string;
  files?: number;
}

function probe(full: string, scope: Discoverable["scope"], shown: string): Discoverable | null {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(full);
  } catch {
    return null;
  }
  if (stat.isFile()) return { scope, path: shown, kind: "file", sha256: hashFile(full) };
  if (stat.isDirectory()) {
    const files = listFiles(fs.realpathSync(full));
    return { scope, path: shown, kind: "dir", sha256: treeDigest(files), files: files.length };
  }
  return null;
}

export function scanDiscoverable(
  runDir: string,
  home: string,
  discovery: NativeDiscovery,
): Discoverable[] {
  const out: Discoverable[] = [];
  let dir = path.resolve(runDir);
  let up = ".";
  for (;;) {
    for (const name of [...discovery.ancestorFiles, ...discovery.ancestorDirs]) {
      const found = probe(path.join(dir, ...name.split("/")), "ancestor", `${up}/${name}`);
      if (found) out.push(found);
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
    up = up === "." ? ".." : `${up}/..`;
  }
  for (const name of discovery.homePaths) {
    const found = probe(path.join(home, ...name.split("/")), "home", `~/${name}`);
    if (found) out.push(found);
  }
  return out;
}
