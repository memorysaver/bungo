import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { BungoError } from "../../src/core/errors.ts";
import { clock, elapsed, stamp, zoneName } from "../../src/host/clock.ts";
import {
  cmdAccept,
  cmdApprove,
  cmdDraft,
  cmdFeel,
  cmdGoal,
  cmdInit,
  cmdNext,
  cmdSetup,
  type CommandResult,
} from "../../src/host/commands.ts";
import { CONFIRM_HINT } from "../../src/host/ux.ts";
import {
  advance,
  draftAgent,
  FIXTURE,
  GOAL_WORDS,
  makeWorld,
  QUICK,
  readStoryOf,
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

async function code(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

const all = (result: CommandResult): string => result.text.join("\n");
const read = (rel: string): string => fs.readFileSync(path.join(fresh, ...rel.split("/")), "utf8");
const json = <T>(rel: string): T => JSON.parse(read(rel)) as T;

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

describe("init: a project to start from", () => {
  test("it lays out the layers, the setup dir, a story and the host config, and prints what to do next", async () => {
    fs.writeFileSync(
      path.join(fresh, "old-script.md"),
      "# An existing script\n\nKeep this line.\n",
    );
    fs.writeFileSync(path.join(fresh, ".gitignore"), "node_modules\n");
    const result = await cmdInit({ ...world.deps, cwd: fresh }, undefined, {
      story: "ep-1",
      topic: "Why the first line matters",
      material: ["old-script.md"],
      kind: "script",
    });
    expect(result.exit).toBe(0);
    expect(result.data["created"]).toEqual([
      "story-rules/layers/shared.json",
      "story-rules/skill-sources.json",
      "story-rules/skills-lock.json",
      ".bungo/config.json",
      ".gitignore",
      "story-ledger/stories/ep-1.json",
      expect.stringMatching(
        /^story-roadmap\/stories\/ep-1\/evidence\/material\/[0-9a-f]{12}-old-script\.md$/,
      ),
    ]);
    for (const dir of [
      "story-rules/skills",
      "story-rules/setup",
      "story-ledger/stories",
      "story-roadmap",
    ])
      expect(fs.statSync(path.join(fresh, dir)).isDirectory()).toBe(true);
    expect(read(".gitignore")).toBe("node_modules\n.bungo/\n");
    expect(json(".bungo/config.json")).toEqual({
      hc: { executable: "hc", labels: {} },
      isolation: "strict",
    });
    expect(json("story-ledger/stories/ep-1.json")).toMatchObject({
      schema: "bungo-story/v1",
      id: "ep-1",
      status: "active",
      topic: "Why the first line matters",
      revision: 1,
      records: [],
      material: [{ name: "old-script.md", kind: "script", from: "old-script.md" }],
    });
    const text = all(result);
    expect(text).toContain("Laid out a bungo project with story ep-1.");
    expect(text).toContain("Next steps:");
    expect(text).toContain(
      'Fill in the two routes in story-rules/layers/shared.json ("copy.writer" and "copy.reviewer")',
    );
    expect(text).toContain('Add "review_loop": {"max_rounds": <n>}');
    expect(text).toContain("bungo setup goal");
    expect(text).toContain("bungo draft --story ep-1");
    expect(text).toContain("bungo feel --story ep-1");
    expect(text).toContain("optional modules. They are off until a rules layer switches them on");
  });

  test("it names no model, sets no cap, writes no goal: those are the person's, and routes are placeholders they must fill", async () => {
    await cmdInit({ ...world.deps, cwd: fresh }, undefined, { topic: "A topic", material: [] });
    const layer = json<Record<string, unknown>>("story-rules/layers/shared.json");
    expect(layer).toEqual({
      schema: "bungo-layer/v1",
      layer: "shared",
      id: "shared",
      skills: { principles: [], style: [] },
      routing: {
        "copy.writer": { kind: "", model: "", effort: "" },
        "copy.reviewer": { kind: "", model: "", effort: "" },
      },
      modules: {
        research: false,
        outline: false,
        fact_check: false,
        fill: false,
        rewrite: false,
        series: false,
      },
    });
    expect(fs.readdirSync(path.join(fresh, "story-rules", "setup"))).toEqual([]);
    expect(fs.existsSync(path.join(fresh, "story-ledger", "stories", "first-story.json"))).toBe(
      true,
    );
    // Until the routes are filled in, nothing is dispatched, and the message says what to do.
    let failure: BungoError | null = null;
    try {
      await cmdDraft({ ...world.deps, cwd: fresh }, undefined, "first-story", { dryRun: true });
    } catch (error) {
      failure = error as BungoError;
    }
    expect(`${failure?.code}/${failure?.exit}`).toBe("route_not_filled/2");
    expect(failure?.message).toContain(
      'The route for the brief step is still a placeholder: "copy.reviewer" in shared:shared',
    );
    expect(failure?.message).toContain("bungo does not pick a model");
    // The project still loads: the story can be looked at before the routes are filled in.
    // And next names what a round still needs, the project's goal first (D-102).
    const next = cmdNext({ ...world.deps, cwd: fresh }, undefined, "first-story");
    expect(all(next)).toContain("Draft loop: no round yet, and one cannot be written yet.");
    expect(all(next)).toContain("Then: bungo draft --story first-story");
    expect(next.data["recommended"]).toBe("bungo setup goal");
  });

  test("once the person filled in the routes, the cap and the goal, a round can be drafted with no skills at all", async () => {
    await cmdInit({ ...world.deps, cwd: fresh }, undefined, {
      topic: "A topic",
      material: [],
      genre: "essay",
      genreKind: "non-fiction",
      maxRounds: 2,
    });
    const file = path.join(fresh, "story-rules", "layers", "shared.json");
    const layer = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
    expect(layer["review_loop"]).toEqual({ max_rounds: 2 });
    expect(layer["genres"]).toEqual({ essay: { kind: "non-fiction", skills: { principles: [] } } });
    expect(layer["genre"]).toBe("essay");
    layer["routing"] = {
      "copy.writer": { kind: "claude", model: "the-persons-choice", effort: "high" },
      "copy.reviewer": { kind: "codex", model: "another-choice", effort: "medium" },
    };
    fs.writeFileSync(file, JSON.stringify(layer));
    const deps = { ...world.deps, cwd: fresh };
    expect(await code(() => cmdDraft(deps, undefined, "first-story", { dryRun: true }))).toBe(
      "goal_missing/3",
    );
    world.human.answers.push(...SETUP_GOAL_ANSWERS);
    await cmdSetup(deps, undefined, "goal", {});
    const dry = await cmdDraft(deps, undefined, "first-story", { dryRun: true });
    expect(all(dry)).toContain("Draft round 1 of 2 for story first-story");
    expect(all(dry)).toContain("genre:       essay (kind: non-fiction)");
    expect(all(dry)).toContain(
      "write: claude the-persons-choice (high, auto)  →  review: codex another-choice (medium, auto)",
    );
    expect(all(dry)).toContain("principles:  none");
  });

  test("with a person at the terminal it offers to record the default goal right away; otherwise it only says how", async () => {
    world.human.answers.push("y", ...SETUP_GOAL_ANSWERS);
    const result = await cmdInit({ ...world.deps, cwd: fresh }, undefined, {
      topic: "T",
      material: [],
    });
    expect(result.data["goal_recorded"]).toBe(true);
    expect(json("story-rules/setup/goal.json")).toMatchObject({
      project: { channel: "demo channel", language: "en" },
      source: { kind: "human", channel: "tty" },
    });
    expect(all(result)).not.toContain("bungo setup goal");

    const other = path.join(world.root, "..", "unattended");
    fs.mkdirSync(other);
    world.human.interactive = false;
    world.human.asked.length = 0;
    const quiet = await cmdInit({ ...world.deps, cwd: other }, undefined, { material: [] });
    expect(world.human.asked).toEqual([]);
    expect(quiet.data["goal_recorded"]).toBe(false);
    expect(all(quiet)).toContain(
      'Say who this project writes for: bungo setup goal at a terminal, or relay the person\'s exact words: bungo setup goal --relayed-from "<where they said it>" --channel',
    );
    expect(all(quiet)).toContain("Say what the piece is about, or attach what it is written from");
  });

  test("what can be refused is refused before anything is written, and cancelling the goal does not undo the layout", async () => {
    const deps = { ...world.deps, cwd: fresh };
    expect(await code(() => cmdInit(deps, undefined, { material: ["missing.md"] }))).toBe(
      "material_missing/2",
    );
    expect(await code(() => cmdInit(deps, undefined, { material: [], genreKind: "fiction" }))).toBe(
      "genre_required/2",
    );
    expect(fs.readdirSync(fresh)).toEqual([]);
    // The person starts the goal and cancels at the confirmation.
    world.human.answers.push("y", ...SETUP_GOAL_ANSWERS.slice(0, -1), "n");
    const result = await cmdInit(deps, undefined, { topic: "T", material: [] });
    expect(result.exit).toBe(0);
    expect(result.data["goal_recorded"]).toBe(false);
    expect(world.human.said.join("\n")).toContain(
      "No goal was recorded. You can do it later: bungo setup goal",
    );
    expect(all(result)).toContain("Next steps:");
    expect(all(result)).toContain("bungo setup goal");
    expect(fs.existsSync(path.join(fresh, "story-rules", "setup", "goal.json"))).toBe(false);
    // Options that lay out a new project are not dropped silently on an existing one.
    expect(
      await code(() => cmdInit(deps, undefined, { story: "two", genre: "essay", material: [] })),
    ).toBe("project_exists/2");
    expect(
      await code(() => cmdInit(deps, undefined, { story: "two", maxRounds: 3, material: [] })),
    ).toBe("project_exists/2");
    expect(fs.existsSync(path.join(fresh, "story-ledger", "stories", "two.json"))).toBe(false);
  });

  test("it never overwrites: an existing project is left alone, and --story only adds a story", async () => {
    await cmdInit({ ...world.deps, cwd: fresh }, undefined, {
      story: "one",
      topic: "T",
      material: [],
    });
    const before = read("story-rules/layers/shared.json");
    expect(
      await code(() => cmdInit({ ...world.deps, cwd: fresh }, undefined, { material: [] })),
    ).toBe("already_a_project/4");
    expect(
      await code(() =>
        cmdInit({ ...world.deps, cwd: fresh }, undefined, { story: "one", material: [] }),
      ),
    ).toBe("story_exists/4");
    const added = await cmdInit({ ...world.deps, cwd: fresh }, undefined, {
      story: "two",
      topic: "Another",
      material: [],
    });
    expect(added.data["fresh"]).toBe(false);
    expect(all(added)).toContain("Added story two to this project.");
    expect(read("story-rules/layers/shared.json")).toBe(before);
    expect(
      await code(() =>
        cmdInit({ ...world.deps, cwd: fresh }, undefined, {
          story: "x",
          maxRounds: 0,
          material: [],
        }),
      ),
    ).toBe("invalid_max_rounds/2");
    expect(
      await code(() =>
        cmdInit({ ...world.deps, cwd: fresh }, undefined, {
          story: "y",
          genre: "Sci Fi",
          material: [],
        }),
      ),
    ).toBe("invalid_genre/2");
    // A folder inside a project is not made into a second one.
    const inside = path.join(fresh, "drafts");
    fs.mkdirSync(inside);
    expect(
      await code(() => cmdInit({ ...world.deps, cwd: inside }, undefined, { material: [] })),
    ).toBe("nested_project/4");
    expect(fs.existsSync(path.join(inside, "story-rules"))).toBe(false);
    expect(
      await code(() =>
        cmdInit({ ...world.deps, cwd: fresh, env: { BUNGO_RUN_ID: "x" } }, undefined, {
          story: "z",
          material: [],
        }),
      ),
    ).toBe("host_only/3");
  });
});

describe("the new commands on the command line", () => {
  test("init --brand lays out a stub without a terminal and reuses it for later stories", async () => {
    world.human.interactive = false;
    const init = await cli(["init", "--story", "one", "--brand", "studio"]);
    expect(init.code).toBe(0);
    expect(json("story-ledger/stories/one.json")).toMatchObject({ brand: "studio" });
    const layerPath = "story-rules/layers/brand/studio.json";
    expect(json(layerPath)).toEqual({ schema: "bungo-layer/v1", layer: "brand", id: "studio" });
    expect(init.out).toContain(`created ${layerPath}`);
    expect(init.out).toContain("brand: studio");
    expect(world.human.asked).toEqual([]);

    const layer = { schema: "bungo-layer/v1", layer: "brand", id: "studio", skills: { style: [] } };
    fs.writeFileSync(path.join(fresh, layerPath), JSON.stringify(layer));
    const before = read(layerPath);
    const added = await cli(["init", "--story", "two", "--brand", "studio", "--json"]);
    expect(added.code).toBe(0);
    expect(JSON.parse(added.out)).toMatchObject({ fresh: false, story: "two" });
    expect(json("story-ledger/stories/two.json")).toMatchObject({ brand: "studio" });
    expect(read(layerPath)).toBe(before);

    const missing = await cli(["init", "--story", "three", "--brand", "missing"]);
    expect(missing.code).toBe(2);
    expect(missing.err).toContain("story-rules/layers/brand/missing.json");
    expect(fs.existsSync(path.join(fresh, "story-ledger/stories/three.json"))).toBe(false);
    expect(fs.existsSync(path.join(fresh, "story-rules/layers/brand/missing.json"))).toBe(false);

    const addMissing = await cli(["story", "add", "--story", "four", "--brand", "missing"]);
    expect(addMissing.code).toBe(2);
    expect(addMissing.err).toContain("story-rules/layers/brand/missing.json");
    expect(fs.existsSync(path.join(fresh, "story-ledger/stories/four.json"))).toBe(false);

    const addedStory = await cli([
      "story",
      "add",
      "--story",
      "four",
      "--brand",
      "studio",
      "--json",
    ]);
    expect(addedStory.code).toBe(0);
    expect(JSON.parse(addedStory.out)).toMatchObject({ story: "four", brand: "studio" });
    expect(json("story-ledger/stories/four.json")).toMatchObject({ brand: "studio" });
  });

  test("story brand attaches, repeats and changes an existing brand without a terminal", async () => {
    world.human.interactive = false;
    expect((await cli(["init", "--story", "one"])).code).toBe(0);
    const dir = path.join(fresh, "story-rules/layers/brand");
    fs.mkdirSync(dir);
    for (const id of ["studio", "other"])
      fs.writeFileSync(
        path.join(dir, `${id}.json`),
        JSON.stringify({ schema: "bungo-layer/v1", layer: "brand", id }),
      );
    for (const brand of ["studio", "studio", "other"]) {
      const result = await cli(["story", "brand", "--story", "one", "--brand", brand, "--json"]);
      expect(result.code).toBe(0);
      expect(JSON.parse(result.out)).toMatchObject({ ok: true, story: "one", brand });
      expect(json("story-ledger/stories/one.json")).toMatchObject({ brand });
      expect((await cli(["story", "show", "--story", "one"])).out).toContain(`brand: ${brand}`);
      const show = await cli(["story", "show", "--story", "one", "--json"]);
      expect(show.code).toBe(0);
      expect(JSON.parse(show.out)).toMatchObject({ brand });
    }
    expect(world.human.asked).toEqual([]);

    const before = read("story-ledger/stories/one.json");
    const missing = await cli(["story", "brand", "--story", "one", "--brand", "missing"]);
    expect(missing.code).toBe(2);
    expect(missing.err).toContain("story-rules/layers/brand/missing.json");
    expect(fs.existsSync(path.join(dir, "missing.json"))).toBe(false);
    for (const args of [[], ["--brand", "../bad"], ["--brand", "studio", "extra"]])
      expect((await cli(["story", "brand", "--story", "one", ...args])).code).toBe(2);
    expect(read("story-ledger/stories/one.json")).toBe(before);
  });

  test("init refuses an invalid brand before writing the layout", async () => {
    expect((await cli(["init", "--brand", "../bad"])).code).toBe(2);
    expect(fs.readdirSync(fresh)).toEqual([]);
  });

  test("init, story and draft --dry-run take their flags; the story's words can be given bare", async () => {
    world.human.interactive = false;
    const init = await cli([
      "init",
      "--story",
      "ep-2",
      "--topic",
      "First topic",
      "--max-rounds",
      "3",
      "--json",
    ]);
    expect(init.code).toBe(0);
    expect(JSON.parse(init.out)).toMatchObject({ ok: true, story: "ep-2", fresh: true });
    expect((await cli(["init", "--max-rounds", "many"])).code).toBe(2);

    const topic = await cli(["story", "topic", "--story", "ep-2", "A", "better", "topic"]);
    expect(topic.out).toContain("Story ep-2 is about: A better topic");
    fs.writeFileSync(path.join(fresh, "a.md"), "notes a\n");
    fs.writeFileSync(path.join(fresh, "b.md"), "notes b\n");
    const attach = await cli([
      "story",
      "add-material",
      "--story",
      "ep-2",
      "a.md",
      "b.md",
      "--kind",
      "notes",
    ]);
    expect(attach.out).toContain("Attached 2 file(s) to story ep-2");
    const added = await cli([
      "story",
      "add",
      "--story",
      "ep-3",
      "--topic",
      "T3",
      "--material",
      "a.md",
    ]);
    expect(added.out).toContain("Created story ep-3");
    const show = await cli(["story", "show", "--story", "ep-2", "--json"]);
    expect(show.code).toBe(0);
    expect(JSON.parse(show.out)).toMatchObject({
      ok: true,
      topic: "A better topic",
      modules: {
        research: false,
        outline: false,
        fact_check: false,
        fill: false,
        rewrite: false,
        series: false,
      },
      material: [
        { name: "a.md", kind: "notes" },
        { name: "b.md", kind: "notes" },
      ],
      draft: { rounds: 0, next: "draft" },
    });
    expect((await cli(["story", "rename", "--story", "ep-2"])).code).toBe(2);
    // Words a command would drop are refused instead.
    for (const argv of [
      ["init", "some-dir"],
      ["story", "add", "--story", "ep-9", "a.md"],
      ["story", "topic", "--story", "ep-2", "--topic", "One", "and", "more"],
      ["story", "show", "--story", "ep-2", "extra"],
      ["draft", "ep-2"],
      ["feel", "--story", "ep-2", "it", "drags"],
      ["accept", "--story", "ep-2", "v1"],
    ]) {
      const refused = await cli(argv);
      expect(refused.code, argv.join(" ")).toBe(2);
      expect(refused.err, argv.join(" ")).toContain("See bungo --help");
    }
    expect(fs.existsSync(path.join(fresh, "story-ledger", "stories", "ep-9.json"))).toBe(false);
    expect(fs.existsSync(path.join(fresh, "some-dir"))).toBe(false);
    expect((await cli(["story", "topic", "--story", "ep-2"])).code).toBe(2);
  });

  test("draft, feel and accept against the sample project: exit codes and one JSON document", async () => {
    const dry = await cli(["draft", "--story", QUICK, "--dry-run", "--project", FIXTURE, "--json"]);
    expect(dry.code).toBe(3);
    expect(JSON.parse(dry.out)).toMatchObject({ ok: false, error: { code: "goal_missing" } });
    const show = await cli(["story", "show", "--story", QUICK, "--project", FIXTURE]);
    expect(show.out).toContain("material: quick-story-notes.md (notes,");
    world.human.interactive = false;
    for (const command of ["feel", "accept"]) {
      const refused = await cli([command, "--story", QUICK], world.root);
      expect(refused.code).toBe(3);
      expect(refused.err).toContain("Nobody is at a terminal here");
    }
    world.human.interactive = true;
    await recordSetupGoal(world);
    const ok = await cli(["draft", "--story", QUICK, "--dry-run", "--json"], world.root);
    expect(ok.code).toBe(0);
    expect(JSON.parse(ok.out)).toMatchObject({
      ok: true,
      dry_run: true,
      assembly: { story: QUICK, round: 1, max_rounds: 3 },
      packet: { role: "reviewer", draft: { step: "brief" } },
    });
    expect((await cli(["draft"], world.root)).code).toBe(2);
  });
});

describe("times are shown in local time, with the zone named", () => {
  const at = new Date("2026-12-01T10:42:07.000Z");

  test("a clock for progress lines and a stamp for recorded times, in the zone asked for", () => {
    expect(clock(at, "Asia/Taipei")).toBe("18:42:07 Asia/Taipei");
    expect(clock(at, "UTC")).toBe("10:42:07 UTC");
    expect(stamp(at, "Asia/Taipei")).toBe("2026-12-01 18:42 Asia/Taipei");
    expect(stamp("2026-12-01T16:30:00.000Z", "Asia/Taipei")).toBe("2026-12-02 00:30 Asia/Taipei");
    expect(stamp("2026-12-01T10:42:07.000Z", "America/New_York")).toBe(
      "2026-12-01 05:42 America/New_York",
    );
    expect(stamp("not a date", "UTC")).toBe("not a date");
    expect(elapsed(at, new Date(at.getTime() + 552_000))).toBe("9m 12s");
    expect(elapsed(at, new Date(at.getTime() + 41_000))).toBe("41s");
  });

  test("without a zone the system's own is used and named; an unknown zone falls back instead of failing", () => {
    expect(zoneName()).toBe(new Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    expect(clock(at)).toMatch(
      new RegExp(`^\\d\\d:\\d\\d:\\d\\d ${zoneName().replace("/", "\\/")}$`),
    );
    expect(clock(at, "Nowhere/Land")).toBe("10:42:07 UTC");
  });

  test("what a person reads from setup status and a dispatch carries the zone, not a UTC stamp", async () => {
    await recordSetupGoal(world);
    const status = await cmdSetup(world.deps, world.root, "status", {});
    expect(all(status)).toContain(
      "default goal: confirmed 2026-01-01 08:00 Asia/Taipei (demo channel, en)",
    );
    expect(all(status)).not.toMatch(/\d\dT\d\d:\d\d:\d\d/);
  });
});

describe("every command that records a person's words asks, confirms and sums up the same way", () => {
  const CONFIRM = `Record this? ${CONFIRM_HINT}`;

  test("the last question is always the same confirmation; anything but yes cancels and nothing is written", async () => {
    draftAgent(world);
    const recording: [string, string[], () => Promise<CommandResult>][] = [
      [
        "setup goal",
        SETUP_GOAL_ANSWERS.slice(0, -1),
        () => cmdSetup(world.deps, world.root, "goal", {}),
      ],
      ["goal", [...GOAL_WORDS], () => cmdGoal(world.deps, world.root, QUICK, "copy")],
      [
        "draft",
        [],
        async () => {
          await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
          return {
            exit: 0,
            data: {},
            text: ["Recorded: (a round, by the host)", "Next: bungo feel"],
          };
        },
      ],
      ["feel", ["It reads fine.", "1"], () => cmdFeel(world.deps, world.root, QUICK)],
      ["accept", ["v1", "Good enough."], () => cmdAccept(world.deps, world.root, QUICK, {})],
    ];
    for (const [name, answers, run] of recording) {
      if (answers.length === 0) {
        await run();
        continue;
      }
      // Cancelled: every answer given, then "n".
      const before = JSON.stringify(readStoryOf(world, QUICK));
      world.human.asked.length = 0;
      world.human.answers.push(...answers, "n");
      let cancelled: BungoError | null = null;
      try {
        await run();
      } catch (error) {
        cancelled = error as BungoError;
      }
      expect(cancelled?.exit, name).toBe(3);
      expect(cancelled?.message, name).toBe("Cancelled. Nothing was recorded.");
      expect(world.human.asked.at(-1), name).toBe(CONFIRM);
      expect(JSON.stringify(readStoryOf(world, QUICK)), name).toBe(before);
      expect(world.human.said.join("\n"), name).toContain("About to record:");
      // Recorded: the same answers, then "y". The summary has the same two parts.
      world.human.asked.length = 0;
      world.human.answers.push(...answers, "y");
      const done = await run();
      expect(world.human.asked.at(-1), name).toBe(CONFIRM);
      expect(done.text[0]?.startsWith("Recorded: "), `${name}: ${done.text[0]}`).toBe(true);
      expect(
        done.text.some((line) => line.startsWith("Next: ")),
        name,
      ).toBe(true);
    }
    // Every heading has the same shape.
    const headings = world.human.said.filter((line) => line.startsWith("── "));
    expect(headings.length).toBeGreaterThanOrEqual(8);
    for (const heading of headings) expect(heading).toMatch(/^── .+ ──$/);
  });

  test("yes may be typed as y or yes, in any case; approvals of the staged path confirm the same way", async () => {
    const step = await advance(world, (s) => s.kind === "human" && s.record === "approval");
    if (step.kind !== "human") throw new Error("expected a human step");
    world.human.asked.length = 0;
    world.human.answers.push("GO.", "no");
    expect(await code(() => cmdApprove(world.deps, world.root, STORY, step.gate))).toBe(
      "approval_declined/3",
    );
    world.human.answers.push("GO.", "YES");
    const approved = await cmdApprove(world.deps, world.root, STORY, step.gate);
    expect(world.human.asked.at(-1)).toBe(CONFIRM);
    expect(approved.text[0]).toMatch(/^Recorded: approval-topic-go-/);
    expect(approved.text[1]).toBe(`Next: bungo next --story ${STORY}`);
  });
});
