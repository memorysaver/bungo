import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { sha256, treeDigest } from "../../src/core/digest.ts";
import type { SkillsLock } from "../../src/core/lock.ts";
import type { Axis } from "../../src/core/model.ts";
import { cmdLock, cmdRun, cmdSetup } from "../../src/host/commands.ts";
import { copyFiles, listFiles, scanDir } from "../../src/host/fsio.ts";
import type { SkillSources } from "../../src/host/lock-io.ts";
import { makeWorld, STORY, type World } from "../helpers.ts";

let world: World;
beforeEach(() => {
  world = makeWorld();
});
afterEach(() => world.cleanup());

const id = "house/research-basics";
const skillDir = (): string => path.join(world.root, "story-rules", "skills", "research-basics");
const lockFile = (): string => path.join(world.root, "story-rules", "skills-lock.json");
const readLock = (): SkillsLock => JSON.parse(fs.readFileSync(lockFile(), "utf8")) as SkillsLock;

function editSources(change: (sources: SkillSources) => void): void {
  const file = path.join(world.root, "story-rules", "skill-sources.json");
  const sources = JSON.parse(fs.readFileSync(file, "utf8")) as SkillSources;
  change(sources);
  fs.writeFileSync(file, JSON.stringify(sources));
}

function link(target: string, rel: string): void {
  const file = path.join(skillDir(), rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.symlinkSync(path.relative(path.dirname(file), target), file);
}

function kit(): Record<string, string> {
  const dir = path.join(world.root, "brand", "kit");
  fs.mkdirSync(dir, { recursive: true });
  const texts = { "host.md": "Never lose the source.\n", "references/notes.md": "原文 notes.\n" };
  for (const [rel, text] of Object.entries(texts)) {
    const target = path.join(dir, path.basename(rel));
    fs.writeFileSync(target, text);
    link(target, rel);
  }
  fs.unlinkSync(path.join(skillDir(), "SKILL.md"));
  editSources((sources) => {
    sources.skills[id]!.entry = "host.md";
  });
  return texts;
}

describe("skill file symlinks", () => {
  test("entry and non-entry links lock by target content and freeze as regular files", async () => {
    const texts = kit();
    expect(cmdLock(world.deps, world.root, { check: false }).exit).toBe(0);
    const entry = readLock().skills[id]!;
    expect(entry.entry).toBe("host.md");
    expect(entry.files).toEqual(
      Object.entries(texts).map(([file, text]) => ({
        path: file,
        size: Buffer.byteLength(text),
        sha256: sha256(text),
      })),
    );
    expect(entry.skill_sha256).toBe(sha256(texts["host.md"]!));
    expect(entry.tree_sha256).toBe(treeDigest(entry.files));
    expect(cmdLock(world.deps, world.root, { check: true }).exit).toBe(0);
    await cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: false });
    const cwd = world.hc.terminals[0]!.params.cwd;
    const frozen = path.join(cwd, "packet", "skills", "house", "research-basics");
    for (const [rel, text] of Object.entries(texts)) {
      const file = path.join(frozen, rel);
      expect(fs.lstatSync(file).isFile()).toBe(true);
      expect(fs.lstatSync(file).isSymbolicLink()).toBe(false);
      expect(fs.readFileSync(file, "utf8")).toBe(text);
    }
    expect(treeDigest(listFiles(frozen))).toBe(entry.tree_sha256);
    fs.writeFileSync(path.join(world.root, "brand", "kit", "host.md"), "changed");
    expect(fs.readFileSync(path.join(frozen, "host.md"), "utf8")).toBe(texts["host.md"]);
  });

  test.each(["host.md", "notes.md"])(
    "changing linked %s changes the tree and blocks dispatch",
    async (name) => {
      kit();
      cmdLock(world.deps, world.root, { check: false });
      const before = readLock().skills[id]!.tree_sha256;
      fs.appendFileSync(path.join(world.root, "brand", "kit", name), "changed\n");
      expect(cmdLock(world.deps, world.root, { check: true })).toMatchObject({
        exit: 4,
        data: { status: "drift" },
      });
      await expect(
        cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: false }),
      ).rejects.toMatchObject({ code: "lock_drift", exit: 4 });
      expect(world.hc.calls).toEqual([]);
      cmdLock(world.deps, world.root, { check: false });
      expect(readLock().skills[id]!.tree_sha256).not.toBe(before);
      expect(cmdLock(world.deps, world.root, { check: true }).exit).toBe(0);
    },
  );

  test("resolves the project root and file link chains", () => {
    kit();
    const alias = path.join(world.root, "..", "project-link");
    fs.symlinkSync(world.root, alias, "dir");
    const target = path.join(world.root, "brand", "kit", "host.md");
    fs.renameSync(target, `${target}.text`);
    fs.symlinkSync("host.md.text", target);
    expect(cmdLock(world.deps, alias, { check: false }).exit).toBe(0);
    expect(cmdLock(world.deps, alias, { check: true }).exit).toBe(0);
  });

  test.each([
    ["escape", "outside the project root"],
    ["indirect-escape", "outside the project root"],
    ["dangling", "dangling symlink"],
    ["directory", "symlink to a directory"],
    ["loop", "symlink loop"],
    ["special", "symlink to a special file"],
  ])("refuses a %s link with skill, path and reason", (kind, reason) => {
    let target = path.join(world.root, "target");
    if (kind === "escape" || kind === "indirect-escape") {
      const outside = path.join(world.root, "..", "project-other");
      fs.mkdirSync(outside);
      const file = path.join(outside, "notes.md");
      fs.writeFileSync(file, "outside");
      if (kind === "indirect-escape") fs.symlinkSync(file, target);
      else target = file;
    } else if (kind === "directory") fs.mkdirSync(target);
    else if (kind === "special") execFileSync("mkfifo", [target]);
    else if (kind === "loop") target = path.join(skillDir(), "bad.md");
    link(target, "bad.md");
    const before = fs.readFileSync(lockFile(), "utf8");
    try {
      cmdLock(world.deps, world.root, { check: false });
      throw new Error("expected invalid_skill_file");
    } catch (error) {
      expect(error).toMatchObject({ code: "invalid_skill_file", exit: 2 });
      expect((error as Error).message).toContain(id);
      expect((error as Error).message).toContain("bad.md");
      expect((error as Error).message).toContain(reason);
    }
    expect(fs.readFileSync(lockFile(), "utf8")).toBe(before);
  });

  test("a dangling entry reports the link instead of silently omitting it", () => {
    fs.unlinkSync(path.join(skillDir(), "SKILL.md"));
    link(path.join(world.root, "missing.md"), "SKILL.md");
    expect(() => cmdLock(world.deps, world.root, { check: false })).toThrow(
      'Skill "house/research-basics": "SKILL.md" is a dangling symlink',
    );
  });

  test("ordinary scans and copies still refuse file and directory links", () => {
    const texts = kit();
    link(path.join(world.root, "brand", "kit"), "linked-dir");
    expect(
      scanDir(skillDir())
        .filter((entry) => entry.type === "symlink")
        .map((entry) => entry.path),
    ).toEqual(["host.md", "linked-dir", "references/notes.md"]);
    expect(listFiles(skillDir())).toEqual([]);
    expect(() =>
      copyFiles(skillDir(), path.join(world.runsRoot, "evidence"), Object.keys(texts)),
    ).toThrow("not a regular file");
  });
});

describe("setup lint axes", () => {
  test.each(["style", "principles", "route", "persona"] as Axis[])(
    "checks only style, including linked text: %s",
    async (axis) => {
      kit();
      editSources((sources) => {
        sources.skills[id]!.axis = axis;
      });
      for (const locked of [false, true]) {
        if (locked) cmdLock(world.deps, world.root, { check: false });
        else fs.unlinkSync(lockFile());
        const result = await cmdSetup(world.deps, world.root, "lint", { skill: id });
        if (axis === "style") {
          expect(result.exit).toBe(1);
          expect(result.data["flags"]).not.toEqual([]);
          expect(result.data["warning"]).toBeUndefined();
        } else {
          expect(result).toMatchObject({ exit: 0, data: { flags: [], unresolved: 0 } });
          expect(result.data["warning"]).toBe(
            `Skill "${id}" is on the "${axis}" axis. setup lint checks a voice (style) skill; no sentences were flagged.`,
          );
          expect(result.text).toContain(result.data["warning"]);
        }
      }
    },
  );

  test("the lock axis takes precedence over changed skill-sources", async () => {
    editSources((sources) => {
      sources.skills[id]!.axis = "style";
    });
    const result = await cmdSetup(world.deps, world.root, "lint", { skill: id });
    expect(result).toMatchObject({ exit: 0, data: { flags: [] } });
    expect(result.data["warning"]).toContain('"route" axis');
  });

  test("plain lint without a voice keeps its message", async () => {
    const result = await cmdSetup(world.deps, world.root, "lint", {});
    expect(result.exit).toBe(0);
    expect(result.text).toContain("No voice skill named; pass --skill <id>.");
  });
});
