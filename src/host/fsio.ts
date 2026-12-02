/** File helpers for the host. Only the skill helpers follow file symlinks. */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { CandidateEntry } from "../core/contracts.ts";
import type { FileDigest } from "../core/digest.ts";
import { configError } from "../core/errors.ts";

export function exists(file: string): boolean {
  return fs.existsSync(file);
}

export function readJson(file: string): unknown {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    throw configError("missing_file", `Cannot read ${file}.`);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw configError(
      "invalid_json",
      `${file} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export function readJsonIfExists(file: string): unknown {
  return exists(file) ? readJson(file) : undefined;
}

/** Write through a temp file and rename, so a reader never sees half a file. */
export function writeFileAtomic(file: string, data: string | Uint8Array): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temp, data);
  fs.renameSync(temp, file);
}

export function writeJson(file: string, value: unknown): void {
  writeFileAtomic(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function hashFile(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function toPosix(relative: string): string {
  return relative.split(path.sep).join("/");
}

/**
 * List everything under `root` without following links. Regular files are
 * hashed; links and special files are reported as such and never opened.
 */
export function scanDir(root: string): CandidateEntry[] {
  const out: CandidateEntry[] = [];
  const walk = (dir: string): void => {
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      const rel = toPosix(path.relative(root, full));
      const stat = fs.lstatSync(full);
      if (stat.isSymbolicLink())
        out.push({ path: rel, type: "symlink", size: 0, nlink: stat.nlink });
      else if (stat.isDirectory()) {
        out.push({ path: rel, type: "dir", size: 0, nlink: stat.nlink });
        walk(full);
      } else if (stat.isFile()) {
        out.push({
          path: rel,
          type: "file",
          size: stat.size,
          nlink: stat.nlink,
          sha256: hashFile(full),
        });
      } else out.push({ path: rel, type: "other", size: 0, nlink: stat.nlink });
    }
  };
  if (exists(root)) walk(root);
  return out;
}

/** Regular files under `root`, hashed. Links and special files are skipped. */
export function listFiles(root: string): FileDigest[] {
  return scanDir(root)
    .filter((e) => e.type === "file")
    .map((e) => ({ path: e.path, size: e.size, sha256: e.sha256 as string }));
}

/** Resolve a skill file link only when its target is a regular file in the project. */
function skillFileTarget(full: string, projectRoot: string, skillId: string, rel: string): string {
  const refuse = (why: string): never => {
    throw configError("invalid_skill_file", `Skill "${skillId}": "${rel}" ${why}.`);
  };
  const stat = fs.lstatSync(full);
  if (stat.isFile()) return full;
  if (!stat.isSymbolicLink()) return refuse("must resolve to a regular file");
  let resolved: string;
  try {
    resolved = fs.realpathSync(full);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return refuse(
      code === "ELOOP"
        ? "has a symlink loop"
        : code === "ENOENT" || code === "ENOTDIR"
          ? "is a dangling symlink"
          : "cannot resolve its symlink target",
    );
  }
  const relative = path.relative(fs.realpathSync(projectRoot), resolved);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative))
    return refuse("is a symlink outside the project root");
  const target = fs.statSync(resolved);
  if (target.isDirectory())
    return refuse("is a symlink to a directory; only regular files are allowed");
  if (!target.isFile())
    return refuse("is a symlink to a special file; only regular files are allowed");
  return resolved;
}

/** Read the content at the skill's own path; never pass a symlink on to a run. */
export function readSkillFile(
  skillDir: string,
  projectRoot: string,
  rel: string,
  skillId: string,
): Buffer {
  return fs.readFileSync(
    skillFileTarget(path.join(skillDir, ...rel.split("/")), projectRoot, skillId, rel),
  );
}

/** Skill files, including in-project file links, hashed under their paths in the skill. */
export function listSkillFiles(
  skillDir: string,
  projectRoot: string,
  skillId: string,
): FileDigest[] {
  const out: FileDigest[] = [];
  const walk = (dir: string): void => {
    if (fs.lstatSync(dir).isSymbolicLink())
      throw configError("invalid_skill_file", `Skill "${skillId}": "." is a directory symlink.`);
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      const rel = toPosix(path.relative(skillDir, full));
      if (fs.lstatSync(full).isDirectory()) walk(full);
      else {
        const content = readSkillFile(skillDir, projectRoot, rel, skillId);
        out.push({
          path: rel,
          size: content.length,
          sha256: createHash("sha256").update(content).digest("hex"),
        });
      }
    }
  };
  if (exists(skillDir)) walk(skillDir);
  return out;
}

/** Copy the named regular files from one dir to another. */
export function copyFiles(fromDir: string, toDir: string, files: readonly string[]): void {
  for (const rel of files) {
    const from = path.join(fromDir, ...rel.split("/"));
    const to = path.join(toDir, ...rel.split("/"));
    const stat = fs.lstatSync(from);
    if (!stat.isFile())
      throw configError("not_a_regular_file", `Refusing to copy ${rel}: not a regular file.`);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
}

export function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}
