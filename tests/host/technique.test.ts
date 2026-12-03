import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { parseLayer } from "../../src/core/compose.ts";
import { BungoError } from "../../src/core/errors.ts";
import type { SuggestResult } from "../../src/core/technique.ts";
import {
  cmdAccept,
  cmdDraft,
  cmdFeel,
  cmdGoal,
  cmdTechnique,
  type CommandResult,
  type TechniqueOptions,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { listDraftRuns } from "../../src/host/runs.ts";
import {
  draftAgent,
  makeWorld,
  packetOf,
  promptOf,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
  // Nobody is at a terminal: the agent the person talks to drives bungo.
  world.human.interactive = false;
  world.human.asked.length = 0;
  world.human.said.length = 0;
});
afterEach(() => world.cleanup());

const CHAT = "chat, 2026-12-04";
const STAKES = "Put what was at stake in the title, when the piece shows it";
const FRAMES = "Write the same idea as a win, a loss and a lesson, then pick one";
const WORK = "Show the work behind the result: days, tries, drafts, failures";

async function code(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

const technique = (action: string, options: TechniqueOptions = {}): Promise<CommandResult> =>
  cmdTechnique(world.deps, world.root, action, options);
const pick = (options: TechniqueOptions): Promise<CommandResult> =>
  technique("pick", { story: QUICK, relayedFrom: CHAT, ...options });
const goalEffect = (effects: string[]): Promise<CommandResult> =>
  cmdGoal(world.deps, world.root, QUICK, "copy", { relayedFrom: CHAT, effects });
const records = (type: string) =>
  readStoryOf(world, QUICK).records.filter((r) => r["type"] === type);
const suggestion = (result: CommandResult): SuggestResult =>
  result.data["suggestion"] as SuggestResult;
const runs = () => listDraftRuns(openProject(world.root), QUICK);
const runOf = (step: string) =>
  runs()
    .filter((r) => r.step === step)
    .at(-1)?.run_id as string;
const skillsOf = (runId: string): string[] =>
  (packetOf(world, runId)["skills"] as { id: string }[]).map((s) => s.id);

describe("bungo technique list", () => {
  test("it lists the techniques the layers offer and their effects; --effect filters; it records nothing", async () => {
    const before = readStoryOf(world, QUICK).revision;
    const all = await technique("list");
    expect(all.exit).toBe(0);
    expect(all.data["effects"]).toEqual([
      {
        name: "click",
        techniques: ["house/stakes-title", "house/three-frames", "house/show-the-work"],
      },
      { name: "hold", techniques: ["house/proof-first"] },
      {
        name: "trust",
        techniques: ["house/proof-first", "house/show-the-work", "house/flaw-after-proof"],
      },
      { name: "remember", techniques: ["house/name-test", "house/shared-language"] },
      { name: "join", techniques: ["house/shared-language", "house/audience-builds"] },
    ]);
    expect(all.data["techniques"]).toHaveLength(8);
    const click = await technique("list", { story: QUICK, effects: ["click"] });
    expect((click.data["techniques"] as { skill: string }[]).map((t) => t.skill)).toEqual([
      "house/stakes-title",
      "house/three-frames",
      "house/show-the-work",
    ]);
    expect(click.text[0]).toContain("They are suggestions: none is used until a person picks it");
    expect(await code(() => technique("list", { effects: ["share"] }))).toBe("effect_unknown/2");
    expect(readStoryOf(world, QUICK).revision).toBe(before);
  });

  test("a layer's techniques are a list of skill ids, each once", () => {
    const layer = { schema: "bungo-layer/v1", layer: "shared", id: "shared" };
    expect(parseLayer({ ...layer, techniques: ["a/b"] }, "x").techniques).toEqual(["a/b"]);
    for (const bad of ["a/b", [""], ["a/b", "a/b"], [1]])
      expect(() => parseLayer({ ...layer, techniques: bad }, "x")).toThrow(/techniques/);
  });

  test("a technique that is not registered, on another axis, or changed since the lock is listed with why, and not offered", async () => {
    const file = path.join(world.root, "story-rules", "layers", "shared.json");
    const shared = JSON.parse(fs.readFileSync(file, "utf8")) as { techniques: string[] };
    shared.techniques.push("house/nowhere", "house/voice-demo");
    fs.writeFileSync(file, JSON.stringify(shared, null, 2));
    fs.appendFileSync(
      path.join(world.root, "story-rules", "skills", "techniques", "three-frames", "SKILL.md"),
      "\nOne more line.\n",
    );
    const listed = (await technique("list")).data["techniques"] as {
      skill: string;
      problem?: string;
    }[];
    const problem = (skill: string) => listed.find((t) => t.skill === skill)?.problem;
    expect(problem("house/nowhere")).toContain("not registered");
    expect(problem("house/voice-demo")).toContain("style axis");
    expect(problem("house/three-frames")).toContain("changed since the skills lock");
    expect(problem("house/stakes-title")).toBeUndefined();
    const result = await technique("suggest", { story: QUICK, effects: ["click"] });
    const s = suggestion(result);
    expect(s.offered.map((o) => o.skill)).toEqual(["house/stakes-title", "house/show-the-work"]);
    expect(s.withheld.map((w) => [w.skill, w.code])).toEqual([
      ["house/three-frames", "unavailable"],
      ["house/nowhere", "unavailable"],
      ["house/voice-demo", "unavailable"],
    ]);
  });
});

describe("bungo goal --effect", () => {
  test("the effect is recorded on the goal and the suggestion follows at once; nothing is applied", async () => {
    const dryBefore = await cmdDraft(world.deps, world.root, QUICK, { dryRun: true });
    const result = await cmdGoal(world.deps, world.root, QUICK, "copy", {
      relayedFrom: CHAT,
      answers: {
        audience: "新手 who build with prompts",
        desired_action: "Try one habit",
        takeaway: "Keep it upbeat",
      },
      effects: ["click"],
    });
    const goal = records("goal").at(-1) as Record<string, unknown>;
    expect(goal["effects"]).toEqual(["click"]);
    const s = suggestion(result);
    expect(s.offered.map((o) => o.title)).toEqual([STAKES, FRAMES, WORK]);
    expect(s.ordered_by).toBe("layers");
    // The person's own word is quoted where it was found.
    expect(s.offered[0]?.conflicts).toEqual([
      expect.objectContaining({
        kind: "stated",
        where: "your goal (what they take away)",
        quote: "upbeat",
      }),
    ]);
    const text = result.text.join("\n");
    expect(text).toContain("the effect you want: click");
    expect(text).toContain("These are suggestions only. Nothing is applied until you pick");
    expect(text).toContain("bungo technique pick --story quick-story");
    // Nothing was picked, so the round is assembled exactly as before, with no technique in any step.
    const dryAfter = await cmdDraft(world.deps, world.root, QUICK, { dryRun: true });
    const steps = (r: CommandResult) =>
      ((r.data["assembly"] as { steps: { skills: { id: string }[] }[] }).steps ?? []).map((st) =>
        st.skills.map((sk) => sk.id),
      );
    expect(steps(dryAfter)).toEqual(steps(dryBefore));
    expect(JSON.stringify(dryAfter.data)).not.toContain("house/stakes-title");
    expect(String(dryAfter.data["prompt"])).not.toContain("Technique principles");
    expect(records("technique-choice")).toEqual([]);
  });

  test("an unknown effect is refused with the list, and nothing is recorded", async () => {
    const error = await code(() => goalEffect(["share"]));
    expect(error).toBe("effect_unknown/2");
    expect(records("goal")).toEqual([]);
  });

  test("an effect alone keeps the answers; a later goal without one keeps the effect", async () => {
    await goalEffect(["trust"]);
    const first = records("goal").at(-1) as Record<string, unknown>;
    expect(first["effects"]).toEqual(["trust"]);
    expect(first["answers"]).toEqual({
      audience: "Solo builders",
      desired_action: "Reply with their own example",
      takeaway: "One idea to try this week",
    });
    await cmdGoal(world.deps, world.root, QUICK, "copy", {
      relayedFrom: CHAT,
      answers: { takeaway: "Ship the small thing" },
    });
    const second = records("goal").at(-1) as Record<string, unknown>;
    expect(second["effects"]).toEqual(["trust"]);
    expect(second["kept_effects_from"]).toBe(first["id"]);
  });

  test("a person at a terminal names the effect on their own command line; no new question is asked", async () => {
    world.human.interactive = true;
    world.human.answers = ["", "", "", "y"];
    await cmdGoal(world.deps, world.root, QUICK, "copy", { effects: ["click"] });
    expect(world.human.asked.some((q) => q.includes("effect"))).toBe(false);
    const goal = records("goal").at(-1) as Record<string, unknown>;
    expect(goal["effects"]).toEqual(["click"]);
    expect(goal["source"]).toEqual(expect.objectContaining({ kind: "human" }));
  });

  test("on the command line: --effect is taken by goal and refused by commands that do not take it", async () => {
    const out: string[] = [];
    const ok = await main(
      [
        "goal",
        "--story",
        QUICK,
        "--relayed-from",
        "chat",
        "--effect",
        "hold",
        "--project",
        world.root,
        "--json",
      ],
      world.deps,
      (l) => out.push(l),
      () => undefined,
    );
    expect(ok).toBe(0);
    expect(JSON.parse(out.join("\n")).goal.effects).toEqual(["hold"]);
    const refused = await main(
      ["technique", "pick", "--story", QUICK, "--dry-run", "--project", world.root],
      world.deps,
      () => undefined,
      () => undefined,
    );
    expect(refused).toBe(2);
    expect(records("technique-choice")).toEqual([]);
  });
});

describe("bungo technique suggest and pick", () => {
  test("suggest without an effect waits for the person, and names the effects", async () => {
    const error = await (async () => {
      try {
        await technique("suggest", { story: QUICK });
      } catch (e) {
        return e as BungoError;
      }
      return null;
    })();
    expect(error?.code).toBe("no_effect");
    expect(error?.exit).toBe(3);
    expect(error?.message).toContain("click (3)");
  });

  test("a technique that needs material is withheld from a story with none", async () => {
    const result = await cmdTechnique(world.deps, world.root, "suggest", {
      story: "demo-story",
      effects: ["click"],
    });
    const s = suggestion(result);
    expect(s.offered.map((o) => o.skill)).toEqual(["house/three-frames"]);
    expect(s.withheld.map((w) => [w.skill, w.code])).toEqual([
      ["house/stakes-title", "no_material"],
      ["house/show-the-work", "no_material"],
    ]);
  });

  test("a relayed pick is recorded with the person's words, by title; what is not named is not chosen", async () => {
    await goalEffect(["click"]);
    const result = await pick({
      pickText: [`  ${WORK} `],
      skipText: [STAKES],
      verbatim: "用做工那個，負面標題不要",
    });
    expect(result.exit).toBe(0);
    const choice = records("technique-choice").at(-1) as Record<string, unknown>;
    expect(choice["effects"]).toEqual(["click"]);
    expect(choice["picked"]).toEqual([
      expect.objectContaining({ skill: "house/show-the-work", title: WORK, matched_by: "content" }),
    ]);
    expect(choice["set_aside"]).toEqual([
      expect.objectContaining({ skill: "house/stakes-title", title: STAKES }),
    ]);
    expect((choice["offered"] as unknown[]).length).toBe(3);
    expect(choice["words"]).toBe("用做工那個，負面標題不要");
    expect(choice["source"]).toEqual(expect.objectContaining({ kind: "relayed", said_at: CHAT }));
  });

  test("a pick is never recorded without the person's words, a title of theirs, or a relay", async () => {
    await goalEffect(["click"]);
    expect(await code(() => pick({ pickText: [WORK] }))).toBe("relay_needs_verbatim/2");
    expect(await code(() => pick({ pickText: ["Show the work"], verbatim: "ok" }))).toBe(
      "pick_mismatch/2",
    );
    expect(await code(() => pick({ verbatim: "ok" }))).toBe("decision_required/2");
    expect(await code(() => pick({ pickText: [WORK], skipText: [WORK], verbatim: "ok" }))).toBe(
      "invalid_pick/2",
    );
    expect(await code(() => pick({ pickNone: true, pickText: [WORK], verbatim: "ok" }))).toBe(
      "invalid_pick/2",
    );
    expect(
      await code(() => technique("pick", { story: QUICK, pickText: [WORK], verbatim: "ok" })),
    ).toBe("relay_needs_source/2");
    // Without a terminal and without a relay, it says what to show and how to relay it.
    try {
      await technique("pick", { story: QUICK });
      throw new Error("expected a refusal");
    } catch (error) {
      expect((error as BungoError).code).toBe("needs_person");
      expect(
        ((error as BungoError).details as { items: { text: string }[] }).items.map((i) => i.text),
      ).toEqual([STAKES, FRAMES, WORK]);
    }
    expect(records("technique-choice")).toEqual([]);
  });

  test("a pick reaches only the write and review steps of later rounds; the round records it; --pick-none clears it", async () => {
    await goalEffect(["click"]);
    await pick({ pickText: [WORK], verbatim: "show the work" });
    const choice = records("technique-choice").at(-1) as { id: string };
    draftAgent(world);
    const round = await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    expect(round.exit).toBe(0);
    expect(skillsOf(runOf("write"))).toContain("house/show-the-work");
    expect(skillsOf(runOf("review"))).toContain("house/show-the-work");
    expect(skillsOf(runOf("brief"))).not.toContain("house/show-the-work");
    expect(promptOf(world, runOf("write"))).toContain("## Technique principles the person picked");
    expect(promptOf(world, runOf("write"))).toContain(
      "A title, a hook or an opening promises only what the piece then delivers.",
    );
    expect(promptOf(world, runOf("review"))).toContain(
      "Say plainly where a technique makes a title",
    );
    expect(promptOf(world, runOf("brief"))).not.toContain("Technique principles");
    const drafted = records("draft").at(-1) as Record<string, unknown>;
    expect(drafted["techniques"]).toEqual({ choice: choice.id, skills: ["house/show-the-work"] });
    expect(round.text.join("\n")).toContain(
      `Technique principles the person picked, given to this round's writer and reviewer (${choice.id}): ${WORK}.`,
    );
    // The person clears it: the next round has none.
    await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: CHAT,
      verbatim: "too much effort talk",
    });
    await pick({ pickNone: true, verbatim: "不要用了" });
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    expect(skillsOf(runOf("write"))).not.toContain("house/show-the-work");
    expect((records("draft").at(-1) as Record<string, unknown>)["techniques"]).toBeUndefined();
  });

  test("the order follows the person's own decisions, and says why; feel words are shown, not scored", async () => {
    await goalEffect(["click"]);
    const first = suggestion(await technique("suggest", { story: QUICK }));
    expect(first.offered.map((o) => o.title)).toEqual([STAKES, FRAMES, WORK]);
    expect(first.ordered_by).toBe("layers");
    await pick({ pickText: [WORK], verbatim: "try the effort one" });
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: CHAT,
      verbatim: "the day count made me click",
    });
    await pick({ pickText: [WORK], skipText: [STAKES], verbatim: "keep effort, drop stakes" });
    const later = await technique("suggest", { story: QUICK });
    const s = suggestion(later);
    expect(s.ordered_by).toBe("history");
    expect(s.offered.map((o) => [o.title, o.score])).toEqual([
      [WORK, 1],
      [FRAMES, 0],
      [STAKES, -1],
    ]);
    const text = later.text.join("\n");
    expect(text).toContain("They are ordered by what you decided about them before");
    expect(text).toContain("You picked it again 1 time after a round used it (count +1).");
    expect(text).toContain(
      'What you said after round 1 of quick-story, which used it: "the day count made me click"',
    );
    expect(text).toContain("Conflict: you set it aside before");
    // An acceptance of a round that used it counts too.
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    await cmdAccept(world.deps, world.root, QUICK, {
      variant: "v1",
      relayedFrom: CHAT,
      verbatim: "take the first",
    });
    const accepted = suggestion(await technique("suggest", { story: QUICK }));
    expect(accepted.offered[0]?.history.accepted).toHaveLength(1);
    expect(accepted.offered[0]?.score).toBe(2);
  });
});
