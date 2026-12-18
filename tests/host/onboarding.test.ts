/**
 * A new project, from nothing to a first round (D-102, issue 83): `next`
 * without a story, one order of setup in `init` and `next`, the project's
 * goal first, a draft that is not recommended while something it needs is
 * missing, the project's goal as the goal gate, a goal whose given answers
 * are kept, and a lock from the start.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { sha256 as digest } from "../../src/core/digest.ts";
import { cmdDraft, cmdFeel, cmdInit, cmdNext, cmdSetup } from "../../src/host/commands.ts";
import {
  draftAgent,
  editLayer,
  editShared,
  makeWorld,
  QUICK,
  recordSetupGoal,
  SETUP_GOAL_ANSWERS,
  STORY,
  type World,
} from "../helpers.ts";

let world: World;
let fresh: string;
beforeEach(() => {
  world = makeWorld();
  fresh = path.join(world.root, "..", "new-project");
  fs.mkdirSync(fresh);
});
afterEach(() => world.cleanup());

const file = (rel: string): string => path.join(fresh, ...rel.split("/"));
const json = <T>(rel: string): T => JSON.parse(fs.readFileSync(file(rel), "utf8")) as T;

async function cli(
  argv: string[],
  cwd = fresh,
): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const exit = await main(
    argv,
    { ...world.deps, cwd },
    (line) => out.push(line),
    (line) => err.push(line),
  );
  return { code: exit, out: out.join("\n"), err: err.join("\n") };
}

/** A project as `bungo init --brand acme` leaves it, with nobody at a terminal. */
async function init(extra: string[] = []): Promise<Record<string, any>> {
  world.human.interactive = false;
  const made = await cli(["init", "--brand", "acme", "--json", ...extra]);
  expect(made.code).toBe(0);
  return JSON.parse(made.out) as Record<string, any>;
}

async function next(argv: string[] = []): Promise<Record<string, any>> {
  const result = await cli(["next", "--json", ...argv]);
  expect(result.code).toBe(0);
  return JSON.parse(result.out) as Record<string, any>;
}

const RELAYED = ["--relayed-from", "chat, 2026-12-18"];
const FOUR = [
  "--channel",
  "Threads",
  "--audience",
  "獨立開發者",
  "--desired-action",
  "回一則自己的例子",
  "--takeaway",
  "這週可以試的一件事",
];

function fillIn(change: (layer: Record<string, any>) => void): void {
  const rel = "story-rules/layers/shared.json";
  const layer = json<Record<string, any>>(rel);
  change(layer);
  fs.writeFileSync(file(rel), JSON.stringify(layer, null, 2));
}

const ROUTES = {
  "copy.writer": { kind: "claude", model: "the-persons-choice", effort: "high" },
  "copy.reviewer": { kind: "codex", model: "another-choice", effort: "medium" },
};

describe("next without a story (B1)", () => {
  test("where no project is laid out, next says how to lay one out", async () => {
    const text = await cli(["next"]);
    expect(text.code).toBe(0);
    expect(text.out).toContain("bungo init --brand <brand>");
    expect(text.out + text.err).not.toContain("--story is required");
    const data = await next();
    expect(data).toMatchObject({
      ok: true,
      project: null,
      story: null,
      recommended: "bungo init --brand <brand>",
      next_action: { kind: "init", command: "bungo init --brand <brand>" },
    });
  });

  test("with one story, next takes it and says so", async () => {
    await init();
    const text = await cli(["next"]);
    expect(text.code).toBe(0);
    expect(text.out).toContain("Story first-story (revision 1), stage: copy");
    expect(text.out).toContain("the project's only story");
    const data = await next();
    expect(data).toMatchObject({ story: "first-story", story_from: "only-story" });
    // Named, it is the same answer and says nothing of how it was found.
    const named = await next(["--story", "first-story"]);
    expect(named["story_from"]).toBe("option");
    expect(named["recommended"]).toBe(data["recommended"]);
  });

  test("with several stories, next lists them and takes none", async () => {
    await init();
    world.human.interactive = false;
    expect((await cli(["story", "add", "--story", "ep-2", "--brand", "acme"])).code).toBe(0);
    const refused = await cli(["next", "--json"]);
    expect(refused.code).toBe(2);
    const error = (JSON.parse(refused.out) as Record<string, any>)["error"];
    expect(error.code).toBe("missing_option");
    expect(error.message).toContain("ep-2, first-story");
    expect(error.message).toContain("bungo next --story <id>");
    expect(error.details).toEqual({ stories: ["ep-2", "first-story"] });
  });

  test("with no story at all, next says how to add one", async () => {
    await init();
    fs.rmSync(file("story-ledger/stories/first-story.json"));
    const data = await next();
    expect(data).toMatchObject({
      story: null,
      recommended: "bungo story add --story <id>",
      next_action: { kind: "story", command: "bungo story add --story <id>" },
    });
  });
});

describe("one order of setup, the project's goal first (B2, B3)", () => {
  test("next lists what a first round still needs in the order init printed it", async () => {
    const made = await init();
    const steps = made["next_steps"] as string[];
    const data = await next();
    const blockers = data["draft"]["blockers"] as { id: string; message: string }[];
    expect(blockers.map((b) => b.id)).toEqual(["goal", "routes", "round_cap", "topic"]);
    // Word for word the steps init printed, in its order, and init's first.
    expect(steps.slice(0, blockers.length)).toEqual(blockers.map((b) => b.message));
    expect(steps[0]).toContain("bungo setup goal");
    // What is optional comes after what a round needs, and the round after both.
    const at = (word: string): number => steps.findIndex((s) => s.includes(word));
    expect(at("bungo lock")).toBeGreaterThan(at("story topic"));
    expect(at("Write a round: bungo draft --story first-story")).toBeGreaterThan(at("bungo lock"));
    const text = (await cli(["next"])).out;
    for (const [n, blocker] of blockers.entries())
      expect(text).toContain(`  ${n + 1}. ${blocker.message}`);
  });

  test("with no goal of the project, setup goal is what next recommends, in text and in --json", async () => {
    await init();
    const data = await next();
    expect(data["recommended"]).toBe("bungo setup goal");
    expect(data["next_action"]).toMatchObject({
      kind: "human",
      gate: "goal-confirmed",
      command: "bungo setup goal",
      alternative: "bungo goal --story first-story --stage copy",
    });
    expect(data["next_action"]["questions"]).toHaveLength(5);
    expect(data["draft"]).toMatchObject({ goal: null, runnable: false });
    const text = (await cli(["next"])).out;
    expect(text).toContain("Next: bungo setup goal");
    // The piece's own goal is the second way, never the first.
    expect(text.indexOf("bungo setup goal")).toBeLessThan(text.indexOf("bungo goal --story"));
    expect(text).toContain("for this piece alone: bungo goal --story first-story");
  });

  test("a goal recorded while init runs leaves the same order without it", async () => {
    world.human.interactive = true;
    world.human.answers.push("y", ...SETUP_GOAL_ANSWERS);
    const made = await cmdInit({ ...world.deps, cwd: fresh }, undefined, {
      brand: "acme",
      material: [],
    });
    const steps = (made.data as Record<string, any>)["next_steps"] as string[];
    world.human.interactive = false;
    const blockers = (await next())["draft"]["blockers"] as { id: string; message: string }[];
    expect(blockers.map((b) => b.id)).toEqual(["routes", "round_cap", "topic"]);
    expect(steps.slice(0, 3)).toEqual(blockers.map((b) => b.message));
  });
});

describe("a draft is recommended only when it can run (B4)", () => {
  test("after setup goal, next names what the round still needs and does not recommend draft", async () => {
    await init();
    const goal = await cli(["setup", "goal", ...RELAYED, ...FOUR, "--language", "zh-TW"]);
    expect(goal.code).toBe(0);
    // The hint of setup goal names the same things, not a draft that would be refused.
    expect(goal.out).not.toContain("Next: bungo draft");
    expect(goal.out).toContain(
      "Next: story first-story is not ready for a round yet. What it still needs, in this order:",
    );
    const data = await next();
    const blockers = data["draft"]["blockers"] as { id: string; message: string }[];
    expect(blockers.map((b) => b.id)).toEqual(["routes", "round_cap", "topic"]);
    for (const blocker of blockers) expect(goal.out).toContain(blocker.message);
    expect(blockers[0]?.message).toContain('"copy.writer" and "copy.reviewer"');
    expect(data["draft"]).toMatchObject({
      runnable: false,
      command: "bungo draft --story first-story",
    });
    // Routes and the cap are written into a file: there is no command to recommend.
    expect(data["recommended"]).toBeNull();
    const text = (await cli(["next"])).out;
    expect(text).not.toContain("To write one: bungo draft --story first-story");
    expect(text).toContain("Then: bungo draft --story first-story");
    expect(text).toContain(`Next: ${blockers[0]?.message}`);
  });

  test("each thing filled in leaves the list, and the topic is a command to recommend", async () => {
    await init();
    await cli(["setup", "goal", ...RELAYED, ...FOUR, "--language", "zh-TW"]);
    fillIn((layer) => (layer["routing"] = ROUTES));
    expect(((await next())["draft"]["blockers"] as { id: string }[]).map((b) => b.id)).toEqual([
      "round_cap",
      "topic",
    ]);
    fillIn((layer) => (layer["review_loop"] = { max_rounds: 2 }));
    const topicOnly = await next();
    expect((topicOnly["draft"]["blockers"] as { id: string }[]).map((b) => b.id)).toEqual([
      "topic",
    ]);
    expect(topicOnly["recommended"]).toBe('bungo story topic --story first-story "<topic>"');
    expect((await cli(["story", "topic", "--story", "first-story", "A topic"])).code).toBe(0);
    const ready = await next();
    expect(ready["draft"]).toMatchObject({ runnable: true, blockers: [] });
    expect(ready["recommended"]).toBe("bungo draft --story first-story");
    expect((await cli(["next"])).out).toContain(
      "Draft loop: no round yet. To write one: bungo draft --story first-story",
    );
    // And the round it recommends is one draft does not refuse.
    const dry = await cmdDraft({ ...world.deps, cwd: fresh }, undefined, "first-story", {
      dryRun: true,
    });
    expect(dry.exit).toBe(0);
    // Setup goal, said again now, points at the round.
    const again = await cli(["setup", "goal", ...RELAYED, "--language", "en-US"]);
    expect(again.out).toContain("Next: bungo draft --story first-story");
  });

  test("a route of an unknown agent is a blocker too, in draft's own words", async () => {
    await init(["--max-rounds", "2", "--topic", "A topic"]);
    await cli(["setup", "goal", ...RELAYED, ...FOUR, "--language", "zh-TW"]);
    fillIn(
      (layer) =>
        (layer["routing"] = {
          ...ROUTES,
          "copy.writer": { kind: "no-such-agent", model: "m", effort: "high" },
        }),
    );
    const data = await next();
    expect(data["draft"]["runnable"]).toBe(false);
    expect(data["recommended"]).toBeNull();
    expect((data["draft"]["blockers"] as { id: string }[]).map((b) => b.id)).toEqual(["other"]);
  });

  test.each(["shared", "story"])(
    "updating the goal at the %s round cap defers to next",
    async (layer) => {
      fs.rmSync(path.join(world.root, "story-ledger", "stories", `${STORY}.json`));
      await recordSetupGoal(world);
      editShared(world, (shared) => {
        shared["review_loop"] = { max_rounds: layer === "shared" ? 1 : 3 };
      });
      if (layer === "story")
        editLayer(world, `story/${QUICK}.json`, (story) => {
          story["review_loop"] = { max_rounds: 1 };
        });
      draftAgent(world);
      await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
      world.human.answers.push("Shorter.", "", "y");
      await cmdFeel(world.deps, world.root, QUICK);
      expect(cmdNext(world.deps, world.root, QUICK).data["draft"]).toMatchObject({ next: "cap" });
      await expect(cmdDraft(world.deps, world.root, QUICK, { dryRun: true })).rejects.toMatchObject(
        { code: "round_cap_reached" },
      );
      const result = await cli(
        ["setup", "goal", "--json", ...RELAYED, "--language", "en-US"],
        world.root,
      );
      expect(result.code).toBe(0);
      expect(JSON.parse(result.out).next.recommended).toBe(`bungo next --story ${QUICK}`);
      const text = await cli(["setup", "goal", ...RELAYED, "--language", "zh-TW"], world.root);
      expect(text.out).toContain(`Next: bungo next --story ${QUICK}`);
      expect(text.out).not.toContain(`Next: bungo draft --story ${QUICK}`);
    },
  );
});

describe("the project's goal confirms the goal gate (B5)", () => {
  test("after setup goal, next --json does not ask for a goal anywhere", async () => {
    await init();
    await cli(["setup", "goal", ...RELAYED, ...FOUR, "--language", "zh-TW"]);
    const data = await next();
    expect(data["draft"]["goal"]).toBe("project-default");
    const copy = (data["stages"] as Record<string, any>[]).find((s) => s["stage"] === "copy");
    expect(copy?.["gates"]).toContainEqual({
      id: "goal-confirmed",
      source: "core",
      satisfied: true,
    });
    expect(data["next_action"]["gate"]).toBeUndefined();
    expect(data["next_action"]["questions"]).toBeUndefined();
    expect(JSON.stringify(data)).not.toContain("bungo goal --story first-story --stage copy");
  });

  test("on a staged path that is set up, the project's goal lets the stage start", async () => {
    world.human.interactive = false;
    const before = cmdNext(world.deps, world.root, QUICK).data as Record<string, any>;
    expect(before["next_action"]).toMatchObject({ kind: "human", gate: "goal-confirmed" });
    world.human.interactive = true;
    await recordSetupGoal(world);
    const after = cmdNext(world.deps, world.root, QUICK).data as Record<string, any>;
    expect(after["next_action"]["kind"]).not.toBe("human");
    const copy = (after["stages"] as Record<string, any>[]).find((s) => s["stage"] === "copy");
    expect(copy?.["gates"][0]).toEqual({ id: "goal-confirmed", source: "core", satisfied: true });
  });
});

describe("setup goal says what a language is and keeps what was given (B6)", () => {
  const FORMAT = "en-US, zh-TW, English, 繁體中文";

  test("the help, the question and the refusal name the format", async () => {
    const help = await cli(["setup", "--help"]);
    expect(help.out).toContain(FORMAT);
    await init();
    world.human.interactive = true;
    world.human.answers.push(...SETUP_GOAL_ANSWERS);
    await cmdSetup({ ...world.deps, cwd: fresh }, undefined, "goal", {});
    expect(world.human.asked.find((q) => q.includes("language"))).toContain(FORMAT);
    // A blank answer at a terminal is refused with the same words.
    fs.rmSync(file("story-rules/setup/goal.json"));
    world.human.answers.push("Threads", "  ");
    const blank = await cli(["setup", "goal"]);
    expect(blank.code).toBe(3);
    expect(blank.err).toContain(FORMAT);
  });

  test("four answers of five are kept, the fifth is named, and it completes the goal", async () => {
    await init();
    const partial = await cli(["setup", "goal", "--json", ...RELAYED, ...FOUR]);
    expect(partial.code).toBe(2);
    const error = (JSON.parse(partial.out) as Record<string, any>)["error"];
    expect(error.code).toBe("goal_incomplete");
    expect(error.message).toContain("--language");
    expect(error.message).toContain(FORMAT);
    expect(error.message).toContain("kept");
    expect(error.message).toContain(
      'bungo setup goal --relayed-from "<where they said it>" --language "<their exact words>"',
    );
    expect(error.message).not.toContain("Nothing was recorded");
    expect(error.details).toMatchObject({
      missing: ["language"],
      kept: ["channel", "audience", "desired-action", "takeaway"],
      partial: "story-rules/setup/goal-partial.json",
    });
    // No goal yet: the answers wait beside it, word for word.
    expect(fs.existsSync(file("story-rules/setup/goal.json"))).toBe(false);
    const kept = json<Record<string, any>>("story-rules/setup/goal-partial.json");
    expect(kept["schema"]).toBe("bungo-setup-goal-partial/v1");
    expect(kept["answers"]).toEqual({
      channel: "Threads",
      audience: "獨立開發者",
      desired_action: "回一則自己的例子",
      takeaway: "這週可以試的一件事",
    });
    expect(kept["missing"]).toEqual(["language"]);
    expect((await next())["draft"]["goal"]).toBeNull();
    // The one answer that was missing completes it.
    const done = await cli(["setup", "goal", ...RELAYED, "--language", "繁體中文"]);
    expect(done.code).toBe(0);
    expect(done.out).toContain("kept from what was relayed before");
    const goal = json<Record<string, any>>("story-rules/setup/goal.json");
    expect(goal["project"]).toEqual({ channel: "Threads", language: "繁體中文" });
    expect(goal["answers"]).toEqual({
      audience: "獨立開發者",
      desired_action: "回一則自己的例子",
      takeaway: "這週可以試的一件事",
    });
    expect(goal["kept_partial"]).toMatchObject({
      keys: ["channel", "audience", "desired_action", "takeaway"],
    });
    expect(fs.existsSync(file("story-rules/setup/goal-partial.json"))).toBe(false);
    expect((await next())["draft"]["goal"]).toBe("project-default");
  });

  test("two answers missing are both named, and an answer said again replaces the kept one", async () => {
    await init();
    const first = await cli(["setup", "goal", "--json", ...RELAYED, ...FOUR.slice(0, 6)]);
    expect((JSON.parse(first.out) as Record<string, any>)["error"]["details"]["missing"]).toEqual([
      "language",
      "takeaway",
    ]);
    const second = await cli([
      "setup",
      "goal",
      "--json",
      ...RELAYED,
      "--channel",
      "Newsletter",
      "--language",
      "English",
    ]);
    const details = (JSON.parse(second.out) as Record<string, any>)["error"]["details"];
    expect(details["missing"]).toEqual(["takeaway"]);
    expect(json<Record<string, any>>("story-rules/setup/goal-partial.json")["answers"]).toEqual({
      channel: "Newsletter",
      language: "English",
      audience: "獨立開發者",
      desired_action: "回一則自己的例子",
    });
    // setup status says what is waiting.
    const status = await cli(["setup", "status"]);
    expect(status.out).toContain("goal-partial.json");
    expect(status.out).toContain("--takeaway");
  });

  test.each([false, true])(
    "three relays retain each answer's provenance, replacing one field: %s",
    async (replace) => {
      await init();
      const relay = (source: string, args: string[]) =>
        cli(["setup", "goal", "--json", "--relayed-from", source, ...args]);
      expect(
        (await relay("conversation A", ["--channel", "Threads", "--audience", "獨立開發者"])).code,
      ).toBe(2);
      const a = json<Record<string, any>>("story-rules/setup/goal-partial.json");
      expect(
        (
          await relay("conversation B", [
            "--language",
            "繁體中文",
            ...(replace ? ["--channel", "Newsletter"] : []),
          ])
        ).code,
      ).toBe(2);
      const b = json<Record<string, any>>("story-rules/setup/goal-partial.json");
      const earlier = [
        {
          keys: replace ? ["audience"] : ["channel", "audience"],
          source: a.source,
          recorded_at: a.recorded_at,
        },
        {
          keys: replace ? ["channel", "language"] : ["language"],
          source: b.source,
          recorded_at: b.recorded_at,
        },
      ];
      expect(b.contributions).toEqual(earlier);
      expect(a.source).toMatchObject({
        said_at: "conversation A",
        words_sha256: digest(
          JSON.stringify([
            ["channel", "Threads"],
            ["audience", "獨立開發者"],
          ]),
        ),
      });
      expect(b.source).toMatchObject({
        said_at: "conversation B",
        words_sha256: digest(
          JSON.stringify([
            ...(replace ? [["channel", "Newsletter"]] : []),
            ["language", "繁體中文"],
          ]),
        ),
      });
      expect(a.recorded_at).not.toBe(b.recorded_at);
      expect(
        (
          await relay("conversation C", [
            "--desired-action",
            "回一則自己的例子",
            "--takeaway",
            "這週可以試的一件事",
          ])
        ).code,
      ).toBe(0);
      const goal = json<Record<string, any>>("story-rules/setup/goal.json");
      expect(goal.project).toEqual({
        channel: replace ? "Newsletter" : "Threads",
        language: "繁體中文",
      });
      const contributions = [
        ...earlier,
        {
          keys: ["desired_action", "takeaway"],
          source: goal.source,
          recorded_at: goal.recorded_at,
        },
      ];
      expect(goal.contributions).toEqual(contributions);
      expect(goal.kept_partial.contributions).toEqual(earlier);
      expect(goal.kept_partial.source).toBeUndefined();
      expect(goal.source).toMatchObject({
        said_at: "conversation C",
        words_sha256: digest(
          JSON.stringify([
            ["desired_action", "回一則自己的例子"],
            ["takeaway", "這週可以試的一件事"],
          ]),
        ),
      });
      expect(goal.recorded_at).not.toBe(b.recorded_at);
      // A later single-field update changes only that field's provenance.
      expect((await relay("conversation D", ["--language", "English"])).code).toBe(0);
      const updated = json<Record<string, any>>("story-rules/setup/goal.json");
      expect(updated.contributions).toEqual([
        ...contributions
          .map((entry) => ({ ...entry, keys: entry.keys.filter((key) => key !== "language") }))
          .filter((entry) => entry.keys.length > 0),
        { keys: ["language"], source: updated.source, recorded_at: updated.recorded_at },
      ]);
    },
  );

  test("at a terminal the kept answers are not asked for again", async () => {
    await init();
    await cli(["setup", "goal", ...RELAYED, ...FOUR]);
    world.human.interactive = true;
    world.human.asked.length = 0;
    // The language, then Enter three times to keep the answers, then yes.
    world.human.answers.push("zh-TW", "", "", "", "y");
    await cmdSetup({ ...world.deps, cwd: fresh }, undefined, "goal", {});
    expect(world.human.asked.some((q) => q.includes("channel"))).toBe(false);
    const goal = json<Record<string, any>>("story-rules/setup/goal.json");
    expect(goal["project"]).toEqual({ channel: "Threads", language: "zh-TW" });
    expect(goal["answers"]["audience"]).toBe("獨立開發者");
    expect(fs.existsSync(file("story-rules/setup/goal-partial.json"))).toBe(false);
  });
});

describe("init writes the lock (B7)", () => {
  test("a new project has a skills lock that holds for its skills, which are none", async () => {
    const made = await init();
    expect(made["created"]).toContain("story-rules/skills-lock.json");
    expect(json<Record<string, any>>("story-rules/skills-lock.json")).toMatchObject({
      schema: "bungo-skills-lock/v1",
      written_by: "bungo lock",
      skills: {},
    });
    const check = await cli(["lock", "--check"]);
    expect(check.code).toBe(0);
    // bungo lock writes the same file: nothing added, changed or removed.
    const before = fs.readFileSync(file("story-rules/skills-lock.json"), "utf8");
    const locked = await cli(["lock", "--json"]);
    expect(JSON.parse(locked.out)).toMatchObject({
      skills: 0,
      added: [],
      changed: [],
      removed: [],
    });
    expect(fs.readFileSync(file("story-rules/skills-lock.json"), "utf8")).toBe(before);
  });

  test("a story added to a project that exists leaves its lock alone", async () => {
    await init();
    const lock = file("story-rules/skills-lock.json");
    fs.writeFileSync(lock, fs.readFileSync(lock, "utf8").replace("{", '{ "kept": true,'));
    const added = await cli(["init", "--story", "ep-2", "--brand", "acme", "--json"]);
    expect((JSON.parse(added.out) as Record<string, any>)["created"]).not.toContain(
      "story-rules/skills-lock.json",
    );
    expect(fs.readFileSync(lock, "utf8")).toContain('"kept": true');
  });
});
