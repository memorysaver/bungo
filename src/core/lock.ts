/**
 * Skills lock: what a skill is pinned to, how references between skills are
 * recorded, and how a lock is checked against what is on disk.
 *
 * Closure rules:
 * - Only files inside the skill's own folder count in its tree digest.
 * - A reference to another skill is an edge (`skill_refs`) to that skill's own
 *   lock entry. It is never inlined and it does not stop locking.
 * - A reference to a non-skill file inside a configured root is listed in
 *   `external_refs` with its own digest.
 * - A reference that leaves every configured root, or names a skill nobody
 *   registered, is a warning or an error depending on policy.
 */
import { posix } from "node:path";
import { conflict, configError } from "./errors.ts";
import { type FileDigest, treeDigest } from "./digest.ts";
import type { LockedSkillInfo } from "./compose.ts";
import type { Axis } from "./model.ts";

export type LockSource =
  /** Lives in this repo. Pinned by working-tree content, never by a commit of this repo. */
  | { kind: "in-repo"; root: string; path: string }
  /** Lives in another git checkout. The commit is recorded next to the content digest. */
  | { kind: "git"; root: string; path: string; commit: string; repository?: string }
  /** Lives in a plain folder with no version control. Content digest only. */
  | { kind: "dir"; root: string; path: string };

export interface ExternalRef {
  /** Path relative to the root the skill lives in. */
  path: string;
  /** Null when the file does not exist. */
  sha256: string | null;
}

export interface LockEntry {
  axis: Axis;
  removable: boolean;
  source: LockSource;
  /** Entry file inside the skill folder. Usually SKILL.md. */
  entry: string;
  skill_sha256: string;
  tree_sha256: string;
  files: FileDigest[];
  skill_refs: string[];
  external_refs: ExternalRef[];
  unresolved_refs: string[];
}

export type RefPolicy = "warn" | "error";

export interface LockPolicy {
  /** A skill refers to a skill that has no lock entry. */
  missing_skill_ref: RefPolicy;
  /** A skill refers to a path outside every configured root. */
  out_of_root_ref: RefPolicy;
}

export const DEFAULT_LOCK_POLICY: LockPolicy = {
  missing_skill_ref: "warn",
  out_of_root_ref: "warn",
};

export interface SkillsLock {
  schema: "bungo-skills-lock/v1";
  /** The only writer. `bungo run` reads and verifies; it never rewrites. */
  written_by: "bungo lock";
  policy: LockPolicy;
  skills: Record<string, LockEntry>;
}

/** A skill as the host found it on disk. `text` is set for files worth scanning for references. */
export interface ObservedSkill {
  id: string;
  axis: Axis;
  removable: boolean;
  source: LockSource;
  entry: string;
  files: (FileDigest & { text?: string })[];
}

export interface BuildLockOptions {
  policy?: LockPolicy;
  /** Names used in prose (for example in backticks) that stand for a registered skill id. */
  nameAliases?: Readonly<Record<string, string>>;
  /** Digest of a non-skill file, by root name and path inside that root. Null when missing. */
  digestOf?: (root: string, path: string) => string | null;
}

const LINK = /\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;

/** Relative link targets in a markdown text, without anchors. */
export function scanRelativeLinks(text: string): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(LINK)) {
    const raw = match[1];
    if (raw === undefined) continue;
    const target = raw.split("#")[0] ?? "";
    if (target === "" || target.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    if (!out.includes(target)) out.push(target);
  }
  return out;
}

function inside(dir: string, path: string): boolean {
  dir = posix.normalize(dir).replace(/\/$/, "");
  path = posix.normalize(path);
  if (dir === ".") return !posix.isAbsolute(path) && path !== ".." && !path.startsWith("../");
  return path === dir || path.startsWith(`${dir}/`);
}

export function buildLock(
  observed: readonly ObservedSkill[],
  options: BuildLockOptions = {},
): { lock: SkillsLock; warnings: string[] } {
  const policy = options.policy ?? DEFAULT_LOCK_POLICY;
  const warnings: string[] = [];
  const problems: string[] = [];
  const byLocation = new Map<string, string>();
  const ids = new Set<string>();
  for (const skill of observed) {
    if (ids.has(skill.id))
      throw configError("duplicate_skill", `Skill id "${skill.id}" is registered twice.`);
    ids.add(skill.id);
    byLocation.set(`${skill.source.root}\0${posix.normalize(skill.source.path)}`, skill.id);
  }

  const skills: Record<string, LockEntry> = {};
  for (const skill of [...observed].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const entryFile = skill.files.find((f) => f.path === skill.entry);
    if (!entryFile) {
      throw configError(
        "missing_entry",
        `Skill "${skill.id}" has no entry file "${skill.entry}". The entry must resolve to a regular file.`,
      );
    }
    const here = posix.normalize(skill.source.path);
    const skillRefs = new Set<string>();
    const external = new Map<string, string | null>();
    const unresolved = new Set<string>();

    for (const file of skill.files) {
      if (file.text === undefined) continue;
      for (const target of scanRelativeLinks(file.text)) {
        const resolved = posix.normalize(posix.join(here, posix.dirname(file.path), target));
        if (inside(here, resolved)) {
          const rel = posix.relative(here, resolved);
          if (!skill.files.some((f) => f.path === rel)) {
            unresolved.add(target);
            warnings.push(
              `${skill.id}: "${target}" in ${file.path} is not in the locked skill files.`,
            );
          }
          continue;
        }
        if (resolved === ".." || resolved.startsWith("../")) {
          unresolved.add(target);
          const message = `${skill.id}: "${target}" in ${file.path} points outside root "${skill.source.root}".`;
          if (policy.out_of_root_ref === "error") problems.push(message);
          else warnings.push(message);
          continue;
        }
        let owner: string | undefined;
        for (const [location, id] of byLocation) {
          const [root, dir] = location.split("\0");
          if (root === skill.source.root && dir !== undefined && inside(dir, resolved)) owner = id;
        }
        if (owner !== undefined) {
          if (owner !== skill.id) skillRefs.add(owner);
          const referenced = observed.find((s) => s.id === owner);
          if (
            !referenced?.files.some((f) => posix.join(referenced.source.path, f.path) === resolved)
          )
            warnings.push(
              `${skill.id}: "${target}" in ${file.path} is not in the locked files of "${owner}".`,
            );
          continue;
        }
        if (posix.basename(resolved) === "SKILL.md") {
          unresolved.add(target);
          const message = `${skill.id}: "${target}" in ${file.path} points at a skill that is not registered.`;
          if (policy.missing_skill_ref === "error") problems.push(message);
          else warnings.push(message);
          continue;
        }
        external.set(
          resolved,
          options.digestOf ? options.digestOf(skill.source.root, resolved) : null,
        );
      }
      for (const [name, id] of Object.entries(options.nameAliases ?? {})) {
        if (id === skill.id || !file.text.includes(`\`${name}\``)) continue;
        if (ids.has(id)) skillRefs.add(id);
        else {
          unresolved.add(name);
          const message = `${skill.id}: names "${name}" (alias of "${id}"), which is not registered.`;
          if (policy.missing_skill_ref === "error") problems.push(message);
          else warnings.push(message);
        }
      }
    }
    for (const [path, digest] of external) {
      if (digest === null) warnings.push(`${skill.id}: referenced file "${path}" was not found.`);
    }

    const files = skill.files
      .map((f) => ({ path: f.path, size: f.size, sha256: f.sha256 }))
      .sort((a, b) => (a.path < b.path ? -1 : 1));
    skills[skill.id] = {
      axis: skill.axis,
      removable: skill.removable,
      source: skill.source,
      entry: skill.entry,
      skill_sha256: entryFile.sha256,
      tree_sha256: treeDigest(files),
      files,
      skill_refs: [...skillRefs].sort(),
      external_refs: [...external]
        .map(([path, sha]) => ({ path, sha256: sha }))
        .sort((a, b) => (a.path < b.path ? -1 : 1)),
      unresolved_refs: [...unresolved].sort(),
    };
  }
  if (problems.length > 0) {
    throw configError("lock_reference_policy", problems.join(" "), problems);
  }
  return {
    lock: { schema: "bungo-skills-lock/v1", written_by: "bungo lock", policy, skills },
    warnings,
  };
}

export interface Drift {
  id: string;
  kind:
    | "not_locked"
    | "missing_source"
    | "entry_changed"
    | "tree_changed"
    | "source_changed"
    | "external_changed";
  detail: string;
}

/**
 * Compare a lock with what is on disk now. Only the ids in `only` are checked
 * when it is given; otherwise every locked skill is checked.
 */
export function verifyLock(
  lock: SkillsLock,
  observed: readonly ObservedSkill[],
  only?: readonly string[],
): Drift[] {
  const drift: Drift[] = [];
  const found = new Map(observed.map((s) => [s.id, s]));
  const wanted = only ?? Object.keys(lock.skills);
  for (const id of wanted) {
    const entry = lock.skills[id];
    if (!entry) {
      drift.push({
        id,
        kind: "not_locked",
        detail: "No lock entry. Run `bungo lock` and review the diff.",
      });
      continue;
    }
    const now = found.get(id);
    if (!now) {
      drift.push({
        id,
        kind: "missing_source",
        detail: `Source ${entry.source.root}:${entry.source.path} was not found.`,
      });
      continue;
    }
    if (
      entry.source.kind === "git" &&
      now.source.kind === "git" &&
      entry.source.commit !== now.source.commit
    ) {
      drift.push({
        id,
        kind: "source_changed",
        detail: `Locked commit ${entry.source.commit}, checkout is at ${now.source.commit}.`,
      });
    }
    const files = now.files.map((f) => ({ path: f.path, size: f.size, sha256: f.sha256 }));
    const entryFile = files.find((f) => f.path === entry.entry);
    if (!entryFile || entryFile.sha256 !== entry.skill_sha256) {
      drift.push({
        id,
        kind: "entry_changed",
        detail: `${entry.entry} does not match the locked sha256.`,
      });
    }
    if (treeDigest(files) !== entry.tree_sha256) {
      const before = new Map(entry.files.map((f) => [f.path, f.sha256]));
      const after = new Map(files.map((f) => [f.path, f.sha256]));
      const changed = new Set<string>();
      for (const [path, sha] of after) if (before.get(path) !== sha) changed.add(path);
      for (const path of before.keys()) if (!after.has(path)) changed.add(path);
      drift.push({
        id,
        kind: "tree_changed",
        detail: `Changed files: ${[...changed].sort().join(", ")}`,
      });
    }
  }
  return drift;
}

export interface Closure {
  /** Skills the composition selected. */
  selected: string[];
  /** Skills reached only through references from selected skills. */
  referenced: string[];
  /** Referenced ids with no lock entry. */
  missing: string[];
  warnings: string[];
}

/** Follow `skill_refs` edges from the selected skills. Each skill keeps its own lock entry. */
export function skillClosure(lock: SkillsLock, selected: readonly string[]): Closure {
  const seen = new Set<string>(selected);
  const referenced: string[] = [];
  const missing: string[] = [];
  const warnings: string[] = [];
  const queue = [...selected];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    const entry = lock.skills[id];
    if (!entry) {
      if (!missing.includes(id)) missing.push(id);
      continue;
    }
    for (const ref of entry.skill_refs) {
      if (seen.has(ref)) continue;
      seen.add(ref);
      referenced.push(ref);
      queue.push(ref);
    }
  }
  const missingSelected = selected.filter((id) => !lock.skills[id]);
  if (missingSelected.length > 0) {
    throw conflict(
      "skill_not_locked",
      `Selected skills have no lock entry: ${missingSelected.join(", ")}. Run \`bungo lock\` and review the diff.`,
      missingSelected,
    );
  }
  const missingRefs = missing.filter((id) => !selected.includes(id));
  if (missingRefs.length > 0) {
    const message = `Referenced skills have no lock entry: ${missingRefs.join(", ")}.`;
    if (lock.policy.missing_skill_ref === "error")
      throw conflict("referenced_skill_not_locked", message, missingRefs);
    warnings.push(message);
  }
  return {
    selected: [...selected],
    referenced: referenced.filter((id) => lock.skills[id]),
    missing: missingRefs,
    warnings,
  };
}

export function lockedInfo(lock: SkillsLock | null): Record<string, LockedSkillInfo> {
  const out: Record<string, LockedSkillInfo> = {};
  for (const [id, entry] of Object.entries(lock?.skills ?? {})) {
    out[id] = { axis: entry.axis, removable: entry.removable, tree_sha256: entry.tree_sha256 };
  }
  return out;
}

export function parseLock(raw: unknown, where: string): SkillsLock {
  const lock = raw as Partial<SkillsLock> | null;
  if (
    !lock ||
    lock.schema !== "bungo-skills-lock/v1" ||
    typeof lock.skills !== "object" ||
    lock.skills === null
  ) {
    throw configError(
      "invalid_lock",
      `${where}: not a bungo skills lock (schema "bungo-skills-lock/v1").`,
    );
  }
  return { ...lock, policy: lock.policy ?? DEFAULT_LOCK_POLICY } as SkillsLock;
}
