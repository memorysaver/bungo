/**
 * Reading skills from disk for the lock. The lock file itself is written in
 * one place only: the `bungo lock` command.
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { configError } from "../core/errors.ts";
import {
  DEFAULT_LOCK_POLICY,
  type LockPolicy,
  type LockSource,
  type ObservedSkill,
} from "../core/lock.ts";
import { type Axis, isAxis } from "../core/model.ts";
import { exists, hashFile, listSkillFiles, readJson, readSkillFile } from "./fsio.ts";
import { type Project, RULES_DIR } from "./project.ts";

export interface SourceRoot {
  /**
   * in-repo: a folder inside this project, pinned by its working-tree content.
   * git:     another checkout; its commit is recorded next to the content digest.
   * dir:     a plain folder without version control; content digest only.
   */
  kind: "in-repo" | "git" | "dir";
  /** Relative to the project root. */
  path: string;
  repository?: string;
}

export interface SkillSources {
  schema: "bungo-skill-sources/v1";
  roots: Record<string, SourceRoot>;
  policy?: Partial<LockPolicy>;
  /** Names used in prose that stand for a registered skill id. */
  name_aliases?: Record<string, string>;
  skills: Record<
    string,
    { root: string; path: string; axis: Axis; removable?: boolean; entry?: string }
  >;
}

const SCAN_LIMIT = 1024 * 1024;

export function loadSources(project: Project): SkillSources {
  const where = `${RULES_DIR}/skill-sources.json`;
  if (!exists(project.sourcesFile))
    throw configError("missing_sources", `${where} is required to lock or verify skills.`);
  const sources = readJson(project.sourcesFile) as SkillSources;
  if (
    sources.schema !== "bungo-skill-sources/v1" ||
    typeof sources.roots !== "object" ||
    typeof sources.skills !== "object"
  ) {
    throw configError(
      "invalid_sources",
      `${where}: expected schema "bungo-skill-sources/v1" with roots and skills.`,
    );
  }
  for (const [name, root] of Object.entries(sources.roots)) {
    if (!["in-repo", "git", "dir"].includes(root.kind) || typeof root.path !== "string") {
      throw configError(
        "invalid_sources",
        `${where}: root "${name}" needs kind (in-repo, git, dir) and path.`,
      );
    }
  }
  for (const [id, skill] of Object.entries(sources.skills)) {
    if (!sources.roots[skill.root])
      throw configError(
        "invalid_sources",
        `${where}: skill "${id}" names unknown root "${skill.root}".`,
      );
    if (!isAxis(skill.axis))
      throw configError(
        "invalid_sources",
        `${where}: skill "${id}" needs axis route, style or principles.`,
      );
    const normal = path.posix.normalize(skill.path);
    if (normal.startsWith("..") || path.posix.isAbsolute(normal)) {
      throw configError(
        "invalid_sources",
        `${where}: skill "${id}" path must stay inside its root.`,
      );
    }
  }
  return sources;
}

export function lockPolicy(sources: SkillSources): LockPolicy {
  return { ...DEFAULT_LOCK_POLICY, ...sources.policy };
}

export function rootDir(project: Project, sources: SkillSources, name: string): string {
  const root = sources.roots[name];
  if (!root) throw configError("invalid_sources", `Unknown root "${name}".`);
  const dir = path.resolve(project.root, root.path);
  if (root.kind === "in-repo") {
    const rel = path.relative(project.root, dir);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      throw configError(
        "invalid_sources",
        `Root "${name}" is in-repo but its path leaves the project.`,
      );
    }
  }
  return dir;
}

function git(dir: string, args: string[]): string {
  try {
    return execFileSync("git", ["-C", dir, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    throw configError(
      "git_source",
      `Root at "${dir}" is declared as git but \`git ${args.join(" ")}\` failed there.`,
    );
  }
}

function sourceOf(
  project: Project,
  sources: SkillSources,
  rootName: string,
  skillPath: string,
  strict: boolean,
): LockSource {
  const root = sources.roots[rootName] as SourceRoot;
  const normal = path.posix.normalize(skillPath);
  if (root.kind === "in-repo") return { kind: "in-repo", root: rootName, path: normal };
  if (root.kind === "dir") return { kind: "dir", root: rootName, path: normal };
  const dir = rootDir(project, sources, rootName);
  const commit = git(dir, ["rev-parse", "HEAD"]);
  if (strict && git(dir, ["status", "--porcelain", "--", normal]) !== "") {
    throw configError(
      "dirty_source",
      `Skill folder "${normal}" in git root "${rootName}" has uncommitted changes; a commit would not describe it. Commit there first.`,
    );
  }
  return {
    kind: "git",
    root: rootName,
    path: normal,
    commit,
    ...(root.repository ? { repository: root.repository } : {}),
  };
}

/**
 * Read the registered skills from disk. Skills whose folder is missing are
 * left out; `verifyLock` reports them as missing sources.
 * `strict` is set when writing a lock: a git source must then be clean.
 */
export function observeSkills(
  project: Project,
  sources: SkillSources,
  only?: readonly string[],
  strict = false,
): ObservedSkill[] {
  const out: ObservedSkill[] = [];
  for (const [id, skill] of Object.entries(sources.skills)) {
    if (only && !only.includes(id)) continue;
    const dir = path.join(rootDir(project, sources, skill.root), ...skill.path.split("/"));
    if (!exists(dir) || !fs.statSync(dir).isDirectory()) continue;
    const files = listSkillFiles(dir, project.root, id).map((file) => {
      const scan = file.path.endsWith(".md") && file.size <= SCAN_LIMIT;
      return scan
        ? { ...file, text: readSkillFile(dir, project.root, file.path, id).toString("utf8") }
        : file;
    });
    out.push({
      id,
      axis: skill.axis,
      removable: skill.removable ?? true,
      source: sourceOf(project, sources, skill.root, skill.path, strict),
      entry: skill.entry ?? "SKILL.md",
      files,
    });
  }
  return out;
}

/** Digest of a non-skill file a skill refers to, inside the same root. */
export function externalDigest(
  project: Project,
  sources: SkillSources,
): (root: string, rel: string) => string | null {
  return (root, rel) => {
    const file = path.join(rootDir(project, sources, root), ...rel.split("/"));
    try {
      return fs.lstatSync(file).isFile() ? hashFile(file) : null;
    } catch {
      return null;
    }
  };
}
