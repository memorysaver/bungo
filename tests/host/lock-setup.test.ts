import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import type { SkillsLock } from "../../src/core/lock.ts";
import { cmdGoal, cmdLock, cmdNext, cmdRun, cmdSetup } from "../../src/host/commands.ts";
import {
  advance,
  cleanVoiceCheck,
  FIXTURE,
  makeWorld,
  nextStep,
  readStory,
  STORY,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(() => {
  world = makeWorld();
});
afterEach(() => world.cleanup());

const lockFile = (): string => path.join(world.root, "story-rules", "skills-lock.json");
const readLock = (): SkillsLock => JSON.parse(fs.readFileSync(lockFile(), "utf8")) as SkillsLock;
const skillFile = (name: string): string =>
  path.join(world.root, "story-rules", "skills", name, "SKILL.md");

async function code(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

describe("lock lifecycle", () => {
  test("the committed fixture lock matches what `bungo lock` writes, with no absolute paths in it", () => {
    const committed = fs.readFileSync(
      path.join(FIXTURE, "story-rules", "skills-lock.json"),
      "utf8",
    );
    expect(fs.readFileSync(lockFile(), "utf8")).toBe(committed);
    expect(committed).not.toContain(world.root);
    expect(cmdLock(world.deps, world.root, { check: true })).toMatchObject({
      exit: 0,
      data: { status: "ok" },
    });
  });

  test("in-repo skills are pinned by working-tree content, with edges to the skills they link to", () => {
    const lock = readLock();
    expect(lock.skills["house/copy-draft"]).toMatchObject({
      axis: "route",
      source: { kind: "in-repo", root: "house", path: "copy-draft" },
      entry: "SKILL.md",
      skill_refs: ["house/fact-floor"],
    });
    expect(lock.skills["house/copy-draft"]?.source).not.toHaveProperty("commit");
    expect(lock.skills["house/copy-draft"]?.files.map((f) => f.path)).toEqual([
      "SKILL.md",
      "references/output.md",
    ]);
    expect(lock.skills["house/research-basics"]?.skill_refs).toEqual(["house/source-notes"]);
  });

  test("run only verifies: on drift it stops with exit 4, lists the files, and leaves the lock untouched", async () => {
    const before = fs.readFileSync(lockFile(), "utf8");
    fs.appendFileSync(skillFile("research-basics"), "\nA retro added this line.\n");
    expect(cmdLock(world.deps, world.root, { check: true })).toMatchObject({
      exit: 4,
      data: { status: "drift" },
    });
    expect(cmdNext(world.deps, world.root, STORY).data["lock"]).toMatchObject({ status: "drift" });
    try {
      await cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: false });
      throw new Error("expected lock_drift");
    } catch (error) {
      expect(error).toBeInstanceOf(BungoError);
      expect((error as BungoError).code).toBe("lock_drift");
      expect((error as BungoError).exit).toBe(4);
      expect((error as BungoError).message).toContain("Changed files: SKILL.md");
    }
    expect(fs.readFileSync(lockFile(), "utf8")).toBe(before);
    expect(world.hc.calls).toEqual([]);
  });

  test("drift in a skill that is only referenced also stops the run", async () => {
    fs.appendFileSync(skillFile("source-notes"), "\nchanged\n");
    expect(
      await code(() => cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: false })),
    ).toBe("lock_drift/4");
  });

  test("`bungo lock` reports what changed; a run without any lock is refused", async () => {
    fs.appendFileSync(skillFile("fact-floor"), "\nchanged\n");
    expect(cmdLock(world.deps, world.root, { check: false }).data).toMatchObject({
      added: [],
      changed: ["house/fact-floor"],
      removed: [],
    });
    fs.rmSync(lockFile());
    expect(
      await code(() => cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: false })),
    ).toBe("no_lock/4");
  });

  test("a registered skill that is missing on disk cannot be locked", async () => {
    fs.rmSync(path.join(world.root, "story-rules", "skills", "source-notes"), { recursive: true });
    expect(await code(() => cmdLock(world.deps, world.root, { check: false }))).toBe(
      "missing_source/2",
    );
  });

  test("a skill in another git checkout records that checkout's commit and must be committed there", async () => {
    const shared = path.join(world.root, "..", "shared-skills");
    fs.mkdirSync(path.join(shared, "unslop"), { recursive: true });
    fs.writeFileSync(path.join(shared, "unslop", "SKILL.md"), "# unslop\n");
    const git = (...args: string[]): string =>
      execFileSync(
        "git",
        [
          "-C",
          shared,
          "-c",
          "user.name=t",
          "-c",
          "user.email=t@example.com",
          "-c",
          "commit.gpgsign=false",
          ...args,
        ],
        { encoding: "utf8" },
      ).trim();
    git("init", "-q");
    git("add", ".");
    git("commit", "-q", "-m", "init");
    const sourcesFile = path.join(world.root, "story-rules", "skill-sources.json");
    const sources = JSON.parse(fs.readFileSync(sourcesFile, "utf8")) as {
      roots: Record<string, unknown>;
      skills: Record<string, unknown>;
    };
    sources.roots["shared"] = { kind: "git", path: "../shared-skills" };
    sources.skills["shared/unslop"] = { root: "shared", path: "unslop", axis: "principles" };
    fs.writeFileSync(sourcesFile, JSON.stringify(sources));
    cmdLock(world.deps, world.root, { check: false });
    expect(readLock().skills["shared/unslop"]?.source).toEqual({
      kind: "git",
      root: "shared",
      path: "unslop",
      commit: git("rev-parse", "HEAD"),
    });
    fs.appendFileSync(path.join(shared, "unslop", "SKILL.md"), "uncommitted\n");
    expect(await code(() => cmdLock(world.deps, world.root, { check: false }))).toBe(
      "dirty_source/2",
    );
  });
});

describe("--with", () => {
  test("adds a skill for this run and keeps the result valid afterwards; an unknown skill is refused", async () => {
    const result = await cmdRun(world.deps, world.root, "topic", STORY, {
      with: ["route=house/copy-draft"],
      dryRun: true,
    });
    expect(
      (result.data["packet"] as { skills: { id: string }[] }).skills.map((s) => s.id),
    ).toContain("house/copy-draft");
    expect(
      await code(() =>
        cmdRun(world.deps, world.root, "topic", STORY, {
          with: ["route=house/nope"],
          dryRun: true,
        }),
      ),
    ).toBe("skill_not_locked/4");
    expect(
      await code(() =>
        cmdRun(world.deps, world.root, "topic", STORY, {
          with: ["style=house/copy-draft"],
          dryRun: true,
        }),
      ),
    ).toBe("skill_axis_conflict/2");
  });
});

describe("project setup: default goal, confirmed voice, axis lint", () => {
  const VOICE = "house/voice-demo";
  const atCopyWriter = (): Promise<unknown> =>
    advance(world, (s) => s.kind === "dispatch" && s.stage === "copy" && s.role === "writer");

  test("a project that never ran setup is allowed, with a warning", async () => {
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "copy");
    const next = cmdNext(world.deps, world.root, STORY);
    expect((next.data["warnings"] as string[]).join()).toContain("Project setup has not been run");
    expect(next.data["setup_blockers"]).toEqual([]);
  });

  test("setup records the default goal from a person only; it stands for a piece's goal gate, and a piece's own goal keeps the default on Enter", async () => {
    world.human.interactive = false;
    expect(await code(() => cmdSetup(world.deps, world.root, "goal", {}))).toBe("needs_person/3");
    world.human.interactive = true;
    world.human.answers.push(
      "demo channel",
      "en",
      "Solo builders",
      "Subscribe",
      "One idea to try",
      "y",
    );
    await cmdSetup(world.deps, world.root, "goal", {});
    const saved = JSON.parse(
      fs.readFileSync(path.join(world.root, "story-rules", "setup", "goal.json"), "utf8"),
    ) as Record<string, unknown>;
    expect(saved).toMatchObject({
      project: { channel: "demo channel", language: "en" },
      answers: { audience: "Solo builders" },
      source: { kind: "human" },
    });

    world.human.answers.push("yes, this voice", "yes");
    await cmdSetup(world.deps, world.root, "voice", { skill: VOICE });
    // The project's goal stands for the copy stage's goal gate (D-58): next does not ask for one.
    const step = await advance(
      world,
      (s) =>
        (s.kind === "human" && s.gate === "goal-confirmed") || ("stage" in s && s.stage === "copy"),
    );
    expect(step).toMatchObject({ kind: "dispatch", stage: "copy" });
    // A piece can still be given a goal of its own; Enter keeps the project's answer.
    world.human.answers.push("", "Reply with their own example", "", "y");
    await cmdGoal(world.deps, world.root, STORY, "copy");
    expect(readStory(world).records.at(-1)).toMatchObject({
      type: "goal",
      answers: {
        audience: "Solo builders",
        desired_action: "Reply with their own example",
        takeaway: "One idea to try",
      },
      kept_project_default: ["audience", "takeaway"],
    });
    expect(world.human.said.join("\n")).toContain("Project default: Solo builders");
  });

  test("once setup has started, copy needs both the goal and the voice", async () => {
    world.human.answers.push("demo channel", "en", "a", "b", "c", "y");
    await cmdSetup(world.deps, world.root, "goal", {});
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "copy");
    expect(
      await code(() => cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: true })),
    ).toBe("setup_voice_missing/3");
  });

  test("rule-like sentences in the voice are flagged; an unresolved flag blocks, 'this sentence stays' unblocks and is remembered", async () => {
    fs.appendFileSync(
      skillFile("voice-demo"),
      "\nTitles and cover text put the search words first.\n",
    );
    cmdLock(world.deps, world.root, { check: false });
    const lint = await cmdSetup(world.deps, world.root, "lint", { skill: VOICE });
    expect(lint.exit).toBe(1);
    const flag = (lint.data["flags"] as { sentence: string; sentence_sha256: string }[])[0];
    expect(flag?.sentence).toBe("Titles and cover text put the search words first.");

    expect(await code(() => cmdSetup(world.deps, world.root, "voice", { skill: VOICE }))).toBe(
      "axis_lint_unresolved/1",
    );

    world.human.answers.push("It describes how we open, not a pass or fail rule.", "y");
    await cmdSetup(world.deps, world.root, "keep", {
      skill: VOICE,
      sentence: flag?.sentence_sha256.slice(0, 12) as string,
    });
    const waivers = JSON.parse(
      fs.readFileSync(path.join(world.root, "story-rules", "setup", "axis-waivers.json"), "utf8"),
    ) as { waivers: Record<string, unknown>[] };
    expect(waivers.waivers[0]).toMatchObject({
      skill: VOICE,
      sentence: flag?.sentence,
      verbatim: "It describes how we open, not a pass or fail rule.",
      source: { kind: "human" },
    });
    expect((await cmdSetup(world.deps, world.root, "lint", { skill: VOICE })).exit).toBe(0);

    world.human.answers.push("Yes, that is how we talk.", "yes");
    await cmdSetup(world.deps, world.root, "voice", { skill: VOICE });
    expect((await cmdSetup(world.deps, world.root, "status", {})).data).toMatchObject({
      voice_current: true,
      unresolved: 0,
    });
  });

  test("a flag that appears after the voice was confirmed blocks composing it", async () => {
    world.human.answers.push("demo channel", "en", "a", "b", "c", "y");
    await cmdSetup(world.deps, world.root, "goal", {});
    world.human.answers.push("yes, this voice", "yes");
    await cmdSetup(world.deps, world.root, "voice", { skill: VOICE });
    await cleanVoiceCheck(world);
    await atCopyWriter();
    fs.writeFileSync(
      path.join(world.root, "story-rules", "setup", "axis-lint.json"),
      JSON.stringify({ extra_terms: ["Plain words"] }),
    );
    expect(
      await code(() => cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: true })),
    ).toBe("axis_lint_unresolved/1");
  });

  test("the voice is a locked skill: changing it makes copy work stale and needs the person's confirmation again", async () => {
    world.human.answers.push("demo channel", "en", "a", "b", "c", "y");
    await cmdSetup(world.deps, world.root, "goal", {});
    world.human.answers.push("yes, this voice", "yes");
    await cmdSetup(world.deps, world.root, "voice", { skill: VOICE });
    await cleanVoiceCheck(world);
    await atCopyWriter();
    expect(
      (await cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: true })).exit,
    ).toBe(0);

    fs.appendFileSync(skillFile("voice-demo"), "\nWe keep it warm.\n");
    cmdLock(world.deps, world.root, { check: false });
    // The researcher's copy work was built with the old voice.
    expect(nextStep(world)).toMatchObject({
      kind: "dispatch",
      stage: "copy",
      role: "researcher",
      reason: "inputs_changed",
    });
    expect(
      await code(() => cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: true })),
    ).toBe("voice_changed/3");
    expect((await cmdSetup(world.deps, world.root, "status", {})).data).toMatchObject({
      voice_current: false,
    });
    world.human.answers.push("Still right.", "yes");
    await cmdSetup(world.deps, world.root, "voice", {});
    // The check on record compared the old text, so it is out of date and blocks too.
    expect(
      await code(() => cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: true })),
    ).toBe("voice_check_stale/3");
    await cleanVoiceCheck(world);
    expect(
      (await cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: true })).exit,
    ).toBe(0);
  });

  test("a voice check that was never run, or is out of date, blocks copy and says what to run", async () => {
    world.human.answers.push("demo channel", "en", "a", "b", "c", "y");
    await cmdSetup(world.deps, world.root, "goal", {});
    world.human.answers.push("yes, this voice", "yes");
    await cmdSetup(world.deps, world.root, "voice", { skill: VOICE });
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "copy");
    const dry = (): Promise<unknown> =>
      cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: true });
    const blocked = async (): Promise<BungoError> => {
      try {
        await dry();
      } catch (error) {
        if (error instanceof BungoError) return error;
        throw error;
      }
      throw new Error("expected the run to be refused");
    };

    const never = await blocked();
    expect(`${never.code}/${never.exit}`).toBe("voice_check_missing/3");
    expect(never.message).toContain("bungo setup assist voice-check");
    expect(never.message).toContain("bungo setup decide --flag");
    const next = cmdNext(world.deps, world.root, STORY);
    expect(next.data["setup_blockers"]).toMatchObject([{ code: "voice_check_missing" }]);
    expect(next.text.join("\n")).toContain("has never been compared");
    await expect(
      cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: false }),
    ).rejects.toMatchObject({ code: "voice_check_missing" });
    expect(world.hc.terminals.every((t) => t.params.labels["bungo_stage"] !== "copy")).toBe(true);

    await cleanVoiceCheck(world);
    expect(((await dry()) as { exit: number }).exit).toBe(0);

    // A route skill changes and is locked again: the check no longer covers it.
    fs.appendFileSync(skillFile("copy-draft"), "\nOne more step.\n");
    cmdLock(world.deps, world.root, { check: false });
    const stale = await blocked();
    expect(`${stale.code}/${stale.exit}`).toBe("voice_check_stale/3");
    expect(stale.message).toContain("out of date");
    expect(stale.message).toContain("bungo setup assist voice-check");
    await cleanVoiceCheck(world);
    expect(((await dry()) as { exit: number }).exit).toBe(0);
  });

  test("a voice with nothing to be compared with is not held up by a check that cannot be run", async () => {
    const sourcesFile = path.join(world.root, "story-rules", "skill-sources.json");
    const sources = JSON.parse(fs.readFileSync(sourcesFile, "utf8")) as {
      skills: Record<string, { axis: string }>;
    };
    for (const id of Object.keys(sources.skills))
      if (sources.skills[id]?.axis !== "style") delete sources.skills[id];
    fs.writeFileSync(sourcesFile, JSON.stringify(sources));
    cmdLock(world.deps, world.root, { check: false });
    expect(
      await code(() =>
        cmdSetup(world.deps, world.root, "assist", { task: "voice-check", skill: VOICE }),
      ),
    ).toBe("nothing_to_check/3");
    const status = await cmdSetup(world.deps, world.root, "status", { skill: VOICE });
    expect(status.data["voice_check_state"]).toBe("not_needed");
  });

  test("a voice must be a style skill", async () => {
    expect(
      await code(() => cmdSetup(world.deps, world.root, "voice", { skill: "house/fact-floor" })),
    ).toBe("voice_wrong_axis/2");
  });
});
