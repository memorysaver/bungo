import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { TERMINAL_NAME } from "../../src/core/draft.ts";
import { BungoError } from "../../src/core/errors.ts";
import { HcRpcError, HcTransportError } from "../../src/hc/client.ts";
import {
  cmdAccept,
  cmdCollect,
  cmdDraft,
  cmdFeel,
  cmdGoal,
  cmdNext,
  cmdRun,
  cmdStatus,
  cmdStory,
  type CommandResult,
} from "../../src/host/commands.ts";
import { listDraftRuns } from "../../src/host/runs.ts";
import { openProject } from "../../src/host/project.ts";
import {
  DIRECTIONS,
  draftAgent,
  editLayer,
  editShared,
  GOAL_ANSWERS,
  GOAL_WORDS,
  makeWorld,
  packetOf,
  promptOf,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  standardFile,
  STORY,
  TEST_ZONE,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(() => {
  world = makeWorld();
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

function draft(story = QUICK, dryRun = false): Promise<CommandResult> {
  return cmdDraft(world.deps, world.root, story, { dryRun });
}

/** Say how the round reads and pick a direction, as a person at a terminal would. */
async function feel(words: string, direction: string, story = QUICK): Promise<CommandResult> {
  world.human.answers.push(words, direction, "y");
  return cmdFeel(world.deps, world.root, story);
}

function runsOf(story = QUICK) {
  return listDraftRuns(openProject(world.root), story);
}

/** The latest run of one step of a story's draft loop. */
function runOf(step: string, story = QUICK) {
  return runsOf(story).findLast((r) => r.step === step);
}

function setConfig(change: (config: Record<string, unknown>) => void): void {
  const file = path.join(world.root, ".bungo", "config.json");
  const config = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  change(config);
  fs.writeFileSync(file, JSON.stringify(config));
}

const all = (result: CommandResult): string => result.text.join("\n");
const shown = (): string => world.progress.join("\n");

describe("draft: one command writes a round, end to end", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    world.human.asked.length = 0;
    world.human.said.length = 0;
  });

  test("it assembles from the project's settings, shows what it assembled, and asks nobody anything", async () => {
    draftAgent(world);
    const result = await draft();
    expect(result.exit).toBe(0);
    // No approval gate: not one question was asked.
    expect(world.human.asked).toEqual([]);

    const assembled = shown();
    expect(assembled).toContain("Draft round 1 of 3 for story quick-story");
    expect(assembled).toContain("nothing here needs your approval");
    expect(assembled).toContain(
      "genre:       explainer (kind: non-fiction), declared in shared:shared, chosen by shared:shared",
    );
    expect(assembled).toContain("topic:       One habit that keeps a solo product moving");
    expect(assembled).toContain("material:    quick-story-notes.md (notes,");
    expect(assembled).toContain(
      "goal:        the project's default, recorded 2026-01-01 08:00 Asia/Taipei",
    );
    expect(assembled).toContain("for: Solo builders");
    expect(assembled).toContain("principles:  house/fact-floor");
    expect(assembled).toContain("style:       house/voice-demo");
    expect(assembled).toContain("route:       house/copy-draft");
    expect(assembled).toContain("reviewer +:  house/independent-review [route]");
    expect(assembled).toContain("modules:     research off (story:quick-story)");
    expect(assembled).toContain('standard:    "Demo standard: craft and reach" (craft, reach)');
    expect(assembled).toContain("round cap:   3 (review_loop.max_rounds, shared:shared)");
    expect(assembled).toContain(
      "steps:       brief: claude example-writing-model (high, auto)  →  write: agy example-draft-model-high (model-encoded, auto)  →  review: claude example-writing-model (high, auto)",
    );
  });

  test("a writer writes two or three variants in one packet; a reviewer that did not write them reads exactly those bytes", async () => {
    const script = draftAgent(world, { played: [], variants: 3 });
    const result = await draft();
    expect(script.played).toEqual(["brief", "write", "review"]);
    const [, writer, reviewer] = runsOf();
    expect(writer?.role).toBe("writer");
    expect(reviewer?.role).toBe("reviewer");
    expect(reviewer?.run_id).not.toBe(writer?.run_id);
    // The reviewer's route is the project's, and is its own run in its own terminal.
    expect(world.hc.terminals.map((t) => t.params.argv[0])).toEqual(["claude", "agy", "claude"]);
    expect(reviewer?.review_targets).toEqual([
      {
        role: "writer",
        attempt_id: `${writer?.run_id}.r1.a1`,
        tree_sha256: writer?.tree_sha256,
        run_id: writer?.run_id,
      },
    ]);

    const packet = packetOf(world, writer?.run_id as string) as {
      topic: string;
      genre: { id: string; kind: string };
      draft: { step: string; variants: unknown; material: unknown[]; rounds: unknown };
      gates: unknown[];
      inputs: { name: string }[];
    };
    expect(packet.topic).toBe("One habit that keeps a solo product moving");
    expect(packet.genre).toMatchObject({ id: "explainer", kind: "non-fiction" });
    expect(packet.draft).toMatchObject({
      step: "write",
      variants: { min: 2, max: 3 },
      rounds: { used: 1, max: 3 },
      material: [{ input: "material/quick-story-notes.md", kind: "notes" }],
    });
    // Independent review of a draft is derived, not configured.
    expect(packet.gates).toEqual([{ id: "independent-review", source: "core" }]);
    expect(packet.inputs.map((i) => i.name)).toEqual([
      "goal",
      "material/quick-story-notes.md",
      "brief",
      "standard",
    ]);
    const prompt = promptOf(world, writer?.run_id as string);
    expect(prompt).toContain("two or three variants");
    expect(prompt).toContain("## Topic");
    expect(prompt).toContain("`explainer` (kind: non-fiction)");
    expect(prompt).toContain("- notes: input `material/quick-story-notes.md`");
    expect(prompt).toContain(
      "Hand in 2 to 3 variants. This is round 1 of the 3 the project allows.",
    );

    const review = promptOf(world, reviewer?.run_id as string);
    expect(review).toContain("Judge three things only");
    expect(review).toContain("(a) Principles");
    expect(review).toContain("(b) Goal");
    expect(review).toContain("(c) Reader");
    expect(review).toContain("Give short notes, not a verdict");
    expect(review).toContain("Offer 3 to 4 directions");
    expect(review).toContain("Nothing is passed or failed here");

    // The person gets the variants and the notes, and is told what they can do.
    const text = all(result);
    expect(text).toContain("Round 1 of 3, story quick-story.");
    expect(text).toContain(TEST_ZONE);
    for (const id of ["v1", "v2", "v3"]) expect(text).toContain(`── Variant ${id}: approach`);
    expect(text).toContain("Second line of variant 3.");
    expect(text).toContain("Reviewer's notes (an independent run; it wrote none of the above)");
    expect(text).toContain("Principles for this genre (partly): the principles mostly fit");
    expect(text).toContain("Content for the goal (yes): the content serves the goal");
    expect(text).toContain("  v2: v2 reads cleanly");
    expect(text).toContain('Against the standard "Demo standard: craft and reach":');
    expect(text).toContain("  1. open on the habit: Start with the habit itself");
    expect(text).toContain(
      "Next: say how it reads, in your own words: bungo feel --story quick-story",
    );
    expect(text).toContain("bungo accept --story quick-story --variant <id>");
    expect(result.data["variants"]).toHaveLength(3);
  });

  test("the round is on the ledger with evidence of every step, and the runs are not part of the staged path", async () => {
    draftAgent(world);
    const result = await draft();
    const story = readStoryOf(world, QUICK);
    expect(story.revision).toBe(2);
    const record = story.records[0] as {
      type: string;
      round: number;
      runs: { step: string; role: string; evidence: string; tree_sha256: string }[];
      goal: { id: string; from: string };
      genre: string;
      modules: Record<string, boolean>;
      variants: string[];
    };
    expect(record).toMatchObject({
      type: "draft",
      round: 1,
      goal: { id: "setup-default-goal", from: "project-default" },
      genre: "explainer",
      modules: {
        research: false,
        outline: false,
        fact_check: false,
        fill: false,
        rewrite: false,
        series: false,
      },
      variants: ["v1", "v2"],
    });
    expect(record.runs.map((r) => `${r.step}:${r.role}`)).toEqual([
      "brief:reviewer",
      "write:writer",
      "review:reviewer",
    ]);
    for (const run of record.runs) {
      const dir = path.join(world.root, ...run.evidence.split("/"));
      expect(fs.existsSync(path.join(dir, "candidate"))).toBe(true);
      const manifest = fs.readFileSync(path.join(dir, "manifest.json"), "utf8");
      // No absolute path in the record: the run dir in the argv is a placeholder.
      expect(manifest).not.toContain(world.root);
      expect(manifest).not.toContain(world.runsRoot);
      expect(JSON.parse(manifest)).toMatchObject({
        draft: { round: 1 },
        tree_sha256: run.tree_sha256,
      });
    }
    expect(runsOf().map((r) => r.state)).toEqual(["adopted", "adopted", "adopted"]);
    expect((result.data["draft"] as { id: string }).id).toMatch(/^draft-r1-/);
    // The staged path does not see draft runs as copy-stage candidates: with
    // the project's goal as its goal (D-102), it still stands at its first role.
    const next = cmdNext(world.deps, world.root, QUICK);
    expect(next.data["next_action"]).toMatchObject({
      kind: "dispatch",
      role: "researcher",
      round: 1,
    });
    expect(next.data["draft"]).toMatchObject({ rounds: 1, next: "feel" });
    expect(all(next)).toContain("Draft loop: round 1 of 3 waits for you");
    const status = cmdStatus(world.deps, world.root, { story: QUICK });
    expect(all(status)).toContain("draft round 1/write (writer)  adopted");
    expect(all(status)).toContain(TEST_ZONE);
  });

  test("progress lines carry local time with its zone, never a bare UTC stamp", async () => {
    draftAgent(world);
    await draft();
    const steps = world.progress.filter((line) => line.startsWith("["));
    expect(steps.length).toBeGreaterThanOrEqual(6);
    for (const line of steps) expect(line).toMatch(/^\[\d\d:\d\d:\d\d Asia\/Taipei\] /);
    expect(steps.join("\n")).toContain("write: starting agy example-draft-model-high");
    expect(steps.join("\n")).toContain("write: done, verified and held");
    expect(steps.join("\n")).toContain("brief: done, verified and held");
    expect(steps.join("\n")).toContain("review: at work in terminal t3");
    expect(shown()).not.toMatch(/\d\dT\d\d:\d\d:\d\d(\.\d+)?Z/);
  });

  test("a dry run shows the assembly and the first packet, starts nothing and writes nothing", async () => {
    const result = await draft(QUICK, true);
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("Dry run: nothing was written and hc was not contacted.");
    expect(all(result)).toContain("Draft round 1 of 3 for story quick-story");
    expect(result.data["assembly"]).toMatchObject({
      round: 1,
      genre: { id: "explainer" },
      steps: [
        { step: "brief", role: "reviewer" },
        { step: "write", role: "writer" },
        { step: "review", role: "reviewer" },
      ],
    });
    expect(world.hc.calls).toEqual([]);
    expect(fs.existsSync(path.join(world.root, ".bungo", "runs"))).toBe(false);
    // Not even the story layer's material was copied into the evidence.
    expect(fs.existsSync(path.join(world.root, "story-roadmap"))).toBe(false);
  });

  test("terminals get short names hc accepts, bungo's labels and the project's own", async () => {
    setConfig((config) => {
      config["hc"] = { executable: "hc", labels: { slug: "demo" } };
    });
    draftAgent(world);
    await draft();
    for (const terminal of world.hc.terminals) {
      expect(terminal.params.name).toMatch(TERMINAL_NAME);
      expect(terminal.params.name.length).toBeLessThanOrEqual(32);
      expect(terminal.params.labels).toMatchObject({
        slug: "demo",
        bungo_story: QUICK,
        bungo_stage: "draft",
      });
    }
    expect(world.hc.terminals.map((t) => t.params.name)).toEqual([
      expect.stringMatching(/^b-draft-brief-[0-9a-f]{8}-r1a1$/),
      expect.stringMatching(/^b-draft-write-[0-9a-f]{8}-r1a1$/),
      expect.stringMatching(/^b-draft-review-[0-9a-f]{8}-r1a1$/),
    ]);
    expect(world.hc.terminals.map((t) => t.params.labels["bungo_step"])).toEqual([
      "brief",
      "write",
      "review",
    ]);
    // Agents run unattended, and each terminal is ended once its result is collected.
    for (const terminal of world.hc.terminals) {
      expect(terminal.params.argv).toContain("auto");
      expect(terminal.params.argv).not.toContain("--dangerously-skip-permissions");
    }
    expect(world.hc.killed).toEqual(["t1", "t2", "t3"]);
    setConfig((config) => {
      config["hc"] = { executable: "hc", labels: { bungo_story: "mine" } };
    });
    expect(await code(() => draft(QUICK, true))).toBe("invalid_config/2");
  });
});

describe("draft works from the project's own choices and refuses to fill one in", () => {
  test("without a goal from a person nothing is written; the project's default or the piece's own will do", async () => {
    draftAgent(world);
    expect(await code(() => draft())).toBe("goal_missing/3");
    expect(world.hc.calls).toEqual([]);
    world.human.answers.push(...GOAL_ANSWERS);
    await cmdGoal(world.deps, world.root, QUICK, "copy");
    world.progress.length = 0;
    const result = await draft();
    expect(shown()).toContain("goal:        this piece's own");
    expect(shown()).toContain(`for: ${GOAL_WORDS[0]}`);
    expect((result.data["draft"] as { goal: { from: string } }).goal.from).toBe("story");
  });

  test("a role without a route, or with a placeholder route, is not dispatched", async () => {
    await recordSetupGoal(world);
    editShared(world, (layer) => {
      delete (layer["routing"] as Record<string, unknown>)["reviewer"];
    });
    expect(await code(() => draft())).toBe("no_route/2");
    editShared(world, (layer) => {
      (layer["routing"] as Record<string, unknown>)["copy.reviewer"] = {
        kind: "",
        model: "",
        effort: "",
      };
    });
    expect(await code(() => draft())).toBe("route_not_filled/2");
    expect(world.hc.calls).toEqual([]);
  });

  test("without a round cap no round is written; bungo has no number of its own", async () => {
    await recordSetupGoal(world);
    editShared(world, (layer) => delete layer["review_loop"]);
    expect(await code(() => draft())).toBe("no_round_cap/2");
    expect(world.hc.calls).toEqual([]);
  });

  test("a missing scoring standard is not fatal: the reviewer judges from principles and goal, and draft prints a hint", async () => {
    await recordSetupGoal(world);
    fs.rmSync(standardFile(world));
    draftAgent(world);
    const result = await draft();
    expect(result.exit).toBe(0);
    expect(shown()).toContain(
      "standard:    none; the reviewer judges from the principles and the goal",
    );
    const hints = result.text.filter((line) => line.startsWith("Hint: No scoring standard"));
    expect(hints).toEqual([
      "Hint: No scoring standard is set, so the reviewer judged from the principles and the goal alone. To set one: bungo setup assist standard",
    ]);
    const reviewer = runOf("review");
    expect(packetOf(world, reviewer?.run_id as string)["standard"]).toBeUndefined();
    expect(all(result)).not.toContain("Against the standard");
  });

  test("a story with neither a topic nor material has nothing to be written from", async () => {
    await recordSetupGoal(world);
    cmdStory(world.deps, world.root, "add", { story: "empty-story", material: [] });
    expect(await code(() => draft("empty-story"))).toBe("nothing_to_write_from/3");
    cmdStory(world.deps, world.root, "topic", {
      story: "empty-story",
      material: [],
      topic: "A thing worth saying",
    });
    expect(all(await draft("empty-story", true))).toContain("topic:       A thing worth saying");
  });

  test("voice problems that hold up the staged copy stage only warn here", async () => {
    await recordSetupGoal(world);
    // Setup has a goal and no confirmed voice: the staged copy stage would refuse.
    draftAgent(world);
    const result = await draft();
    expect(result.exit).toBe(0);
    expect(shown()).toContain("Warning: Project setup has a goal but no confirmed voice");
  });
});

describe("optional modules are off by default and switched by the project's layers", () => {
  const steps = async (story: string): Promise<string[]> =>
    ((await draft(story, true)).data["assembly"] as { steps: { step: string }[] }).steps.map(
      (s) => s.step,
    );

  beforeEach(() => recordSetupGoal(world));

  test("with no module switched on, a round is a brief, a writer and a reviewer, and the staged path starts at copy", async () => {
    editShared(world, (layer) => {
      delete layer["modules"];
      delete layer["genre"];
    });
    expect(await steps(STORY)).toEqual(["brief", "write", "review"]);
    const next = cmdNext(world.deps, world.root, STORY);
    expect(next.data["stage"]).toBe("copy");
    expect(next.data["modules"]).toEqual({
      research: false,
      outline: false,
      fact_check: false,
      fill: false,
      rewrite: false,
      series: false,
    });
    expect(all(next)).toContain("Modules: research off · outline off · fact_check off");
    // Nothing forces a topic or an outline stage in front of the copy.
    expect(
      await code(() => cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: true })),
    ).toBe("module_off/2");
    expect(
      await code(() =>
        cmdRun(world.deps, world.root, "outline", STORY, { with: [], dryRun: true }),
      ),
    ).toBe("module_off/2");
  });

  test("a project switches modules on, a genre switches them for what is written in it, and a story has the last word", async () => {
    // The sample project: research and outline on for the project, fact check on by the genre.
    expect(await steps(STORY)).toEqual([
      "brief",
      "research",
      "outline",
      "write",
      "fact-check",
      "review",
    ]);
    expect(all(await draft(STORY, true))).toContain(
      "modules:     research on (shared:shared) · outline on (shared:shared) · fact_check on (genre explainer)",
    );
    // A genre whose kind is fiction never runs the fact check: its own config says so.
    editLayer(world, "brand/demo-channel.json", (layer) => {
      layer["genre"] = "short-fiction";
    });
    expect(await steps(STORY)).toEqual(["brief", "outline", "write", "review"]);
    expect(all(await draft(STORY, true))).toContain("genre:       short-fiction (kind: fiction)");
    // One story can still say otherwise.
    fs.mkdirSync(path.join(world.root, "story-rules", "layers", "story"), { recursive: true });
    fs.writeFileSync(
      path.join(world.root, "story-rules", "layers", "story", `${STORY}.json`),
      JSON.stringify({
        schema: "bungo-layer/v1",
        layer: "story",
        id: STORY,
        modules: { fact_check: true, outline: false },
      }),
    );
    expect(await steps(STORY)).toEqual(["brief", "write", "fact-check", "review"]);
  });

  test("bungo knows no genre of its own: a genre no layer declares is an error, and independent review has no switch", async () => {
    editLayer(world, "brand/demo-channel.json", (layer) => {
      layer["genre"] = "essay";
    });
    expect(await code(() => draft(STORY, true))).toBe("unknown_genre/2");
    editLayer(world, "brand/demo-channel.json", (layer) => {
      delete layer["genre"];
      layer["modules"] = { review: false };
    });
    expect(await code(() => draft(STORY, true))).toBe("unknown_module/2");
    editLayer(world, "brand/demo-channel.json", (layer) => {
      delete layer["modules"];
      layer["skip_review"] = true;
    });
    expect(await code(() => draft(STORY, true))).toBe("gate_cannot_be_weakened/2");
  });

  test("with every module on, one command still runs the whole round; each step is given what came before", async () => {
    const script = draftAgent(world, { played: [] });
    const result = await draft(STORY);
    expect(script.played).toEqual([
      "brief",
      "research",
      "outline",
      "write",
      "fact-check",
      "review",
    ]);
    expect(world.hc.terminals.map((t) => t.params.argv[0])).toEqual([
      "claude",
      "codex",
      "claude",
      "agy",
      "codex",
      "claude",
    ]);
    const byStep = Object.fromEntries(runsOf(STORY).map((r) => [r.step, r]));
    const names = (step: string): string[] =>
      (packetOf(world, byStep[step]?.run_id as string)["inputs"] as { name: string }[]).map(
        (i) => i.name,
      );
    expect(names("outline")).toEqual(expect.arrayContaining(["brief", "research/research.json"]));
    expect(names("write")).toEqual(
      expect.arrayContaining(["brief", "research/research.json", "outline/outline.json"]),
    );
    expect(names("review")).toEqual(
      expect.arrayContaining(["brief", "write/variants.json", "fact-check/fact-check.json"]),
    );
    // The brief is made first and is not handed to the steps that only look things up.
    expect(names("research")).not.toContain("brief");
    expect(names("fact-check")).not.toContain("brief");
    expect(all(result)).toContain("Fact check: 1 claim(s) checked, 1 without a supporting source.");
    expect(all(result)).toContain("v1 (unsupported): Starting is the expensive part.");
    const record = readStoryOf(world, STORY).records[0] as { runs: { step: string }[] };
    expect(record.runs.map((r) => r.step)).toEqual([
      "brief",
      "research",
      "outline",
      "write",
      "fact-check",
      "review",
    ]);
  });

  test("the staged path still works for a project that switches its modules on, and a topic stage needs a topic", async () => {
    const dry = await cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: true });
    expect((dry.data["packet"] as { topic: string }).topic).toContain("small products ship faster");
    const file = path.join(world.root, "story-ledger", "stories", `${STORY}.json`);
    const story = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
    delete story["topic"];
    fs.writeFileSync(file, JSON.stringify(story));
    expect(
      await code(() => cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: true })),
    ).toBe("topic_missing/3");
  });
});

describe("existing material is used directly and kept reproducible", () => {
  beforeEach(() => recordSetupGoal(world));

  test("attached files are copied and hashed into the story's evidence, and travel in every packet", async () => {
    const script = path.join(world.root, "..", "script-v1.md");
    fs.writeFileSync(script, "# Script v1\n\nAn existing opening line.\n");
    const added = cmdStory(
      { ...world.deps, cwd: path.dirname(script) },
      world.root,
      "add-material",
      { story: QUICK, material: ["script-v1.md"], kind: "script" },
    );
    expect(all(added)).toContain("Attached 1 file(s) to story quick-story");
    const story = readStoryOf(world, QUICK);
    const item = (story.material ?? [])[0] as {
      name: string;
      kind: string;
      sha256: string;
      path: string;
      from: string;
    };
    expect(item).toMatchObject({ name: "script-v1.md", kind: "script", from: "script-v1.md" });
    expect(item.path).toBe(
      `story-roadmap/stories/quick-story/evidence/material/${item.sha256.slice(0, 12)}-script-v1.md`,
    );
    // Recorded without any absolute path.
    expect(JSON.stringify(story)).not.toContain(path.dirname(script));
    // Attaching the same bytes again attaches nothing.
    const again = cmdStory(
      { ...world.deps, cwd: path.dirname(script) },
      world.root,
      "add-material",
      {
        story: QUICK,
        material: ["script-v1.md"],
      },
    );
    expect(all(again)).toContain("Nothing new");
    expect(readStoryOf(world, QUICK).revision).toBe(story.revision);

    // The original changes afterwards; the round is written from the bytes that were attached.
    fs.writeFileSync(script, "changed after it was attached\n");
    draftAgent(world);
    await draft();
    const writer = runOf("write");
    const packet = packetOf(world, writer?.run_id as string) as {
      inputs: { name: string; path: string; sha256: string }[];
      draft: { material: unknown[] };
    };
    expect(packet.draft.material).toEqual([
      { input: "material/script-v1.md", kind: "script" },
      { input: "material/quick-story-notes.md", kind: "notes" },
    ]);
    const input = packet.inputs.find((i) => i.name === "material/script-v1.md");
    expect(input?.sha256).toBe(item.sha256);
    expect(
      fs.readFileSync(
        path.join(writer?.run_dir as string, ...(input?.path ?? "").split("/")),
        "utf8",
      ),
    ).toContain("An existing opening line.");
    // The file named by the story layer was copied into the evidence too, under its digest.
    const copies = fs.readdirSync(
      path.join(world.root, "story-roadmap", "stories", QUICK, "evidence", "material"),
    );
    expect(copies).toHaveLength(2);
    expect(copies.some((name) => /^[0-9a-f]{12}-quick-story-notes\.md$/.test(name))).toBe(true);
    expect(promptOf(world, writer?.run_id as string)).toContain(
      "work from that instead of starting again from the topic",
    );
  });

  test("a broken copy of a layer's material is replaced: a packet never carries other bytes than its digest says", async () => {
    const source = fs.readFileSync(path.join(world.root, "notes", "quick-story-notes.md"));
    const dry = await draft(QUICK, true);
    const rel = (dry.data["assembly"] as { material: { rel: string }[] }).material[0]
      ?.rel as string;
    const copy = path.join(world.root, ...rel.split("/"));
    fs.mkdirSync(path.dirname(copy), { recursive: true });
    fs.writeFileSync(copy, "TRUNC");
    draftAgent(world);
    await draft();
    expect(fs.readFileSync(copy)).toEqual(source);
    const writer = runOf("write");
    const input = (
      packetOf(world, writer?.run_id as string)["inputs"] as { name: string; path: string }[]
    ).find((i) => i.name === "material/quick-story-notes.md");
    expect(
      fs.readFileSync(path.join(writer?.run_dir as string, ...(input?.path ?? "").split("/"))),
    ).toEqual(source);
  });

  test("a host copy that was changed is refused, and a missing file is a clear error", async () => {
    const notes = path.join(world.root, "extra.md");
    fs.writeFileSync(notes, "extra notes\n");
    cmdStory(world.deps, world.root, "add-material", { story: QUICK, material: ["extra.md"] });
    const item = (readStoryOf(world, QUICK).material ?? [])[0] as { path: string };
    fs.writeFileSync(path.join(world.root, ...item.path.split("/")), "tampered\n");
    expect(await code(() => draft())).toBe("material_changed/4");
    expect(
      await code(() =>
        cmdStory(world.deps, world.root, "add-material", { story: QUICK, material: ["nope.md"] }),
      ),
    ).toBe("material_missing/2");
    expect(
      await code(() =>
        cmdStory(world.deps, world.root, "add-material", { story: QUICK, material: [] }),
      ),
    ).toBe("material_required/2");
  });

  test("story show says what bungo sees: topic, genre, modules, material and where the draft loop stands", () => {
    const result = cmdStory(world.deps, world.root, "show", { story: QUICK, material: [] });
    const text = all(result);
    expect(text).toContain("topic: One habit that keeps a solo product moving");
    expect(text).toContain("genre: explainer (kind: non-fiction)");
    expect(text).toContain("material: quick-story-notes.md (notes,");
    expect(text).toContain(
      "Draft loop: no round yet. To write one: bungo draft --story quick-story",
    );
  });
});

describe("feel: the person says how it reads, and the next round is written from that", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
  });

  test("it needs a person at a terminal and a round to read", async () => {
    expect(await code(() => cmdFeel(world.deps, world.root, QUICK))).toBe("no_draft/3");
    await draft();
    world.human.interactive = false;
    expect(await code(() => cmdFeel(world.deps, world.root, QUICK))).toBe("needs_person/3");
    world.human.interactive = true;
    expect(
      await code(() => cmdFeel({ ...world.deps, env: { BUNGO_RUN_ID: "x" } }, world.root, QUICK)),
    ).toBe("host_only/3");
    world.human.answers.push("");
    expect(await code(() => cmdFeel(world.deps, world.root, QUICK))).toBe("reaction_empty/3");
    world.human.answers.push("It drags.", "2", "n");
    expect(await code(() => cmdFeel(world.deps, world.root, QUICK))).toBe("reaction_declined/3");
    expect(readStoryOf(world, QUICK).records).toHaveLength(1);
  });

  test("it shows the variants and the notes, asks in free words, and offers the reviewer's directions for these drafts", async () => {
    await draft();
    world.human.said.length = 0;
    world.human.asked.length = 0;
    const words = "  v2 is closer, but it sounds like an ad.\nI would never say 'unlock'. ";
    const result = await feel(words, "2");
    const said = world.human.said.join("\n");
    expect(said).toContain("── Variant v1: approach 1");
    expect(said).toContain("Reviewer's notes");
    expect(said).toContain("  2. one example, slower: Keep one example and give it room.");
    expect(world.human.asked).toEqual([
      "How does it read? Say it in your own words.",
      "Where should the next round go? Type the number of a direction above, type a direction of your own, or press Enter for none.",
      "Record this? [y] record  ·  [n] cancel",
    ]);
    // Recorded exactly as typed, with a human source, on the ledger and in the voice log.
    const story = readStoryOf(world, QUICK);
    expect(story.records[1]).toMatchObject({
      type: "reaction",
      round: 1,
      words,
      direction: { from: "reviewer", id: "d2", label: DIRECTIONS[1]?.label },
      source: { kind: "human", channel: "tty", recorded_by: "bungo-host" },
    });
    const log = JSON.parse(
      fs.readFileSync(path.join(world.root, "story-rules", "setup", "voice-log.json"), "utf8"),
    ) as { entries: Record<string, unknown>[] };
    expect(log.entries).toHaveLength(1);
    expect(log.entries[0]).toMatchObject({
      kind: "reaction",
      words,
      direction: "one example, slower",
      origin: { story: QUICK, round: 1 },
      source: { kind: "human" },
    });
    expect(all(result)).toContain("Recorded: your reaction to round 1 of story quick-story");
    expect(all(result)).toContain("Next: bungo draft --story quick-story");
  });

  test("the next packet carries the person's words, the chosen direction and the previous variants", async () => {
    await draft();
    await feel("Too polished. Say it like you would to a friend.", "plainer, like talking");
    world.progress.length = 0;
    const second = await draft();
    expect(shown()).toContain('you said:    "Too polished. Say it like you would to a friend."');
    expect(shown()).toContain("direction:   plainer, like talking");
    expect(all(second)).toContain("Round 2 of 3");
    const story = readStoryOf(world, QUICK);
    expect(story.records[1]).toMatchObject({
      type: "reaction",
      direction: { from: "person", words: "plainer, like talking" },
    });
    expect(story.records[2]).toMatchObject({
      type: "draft",
      round: 2,
      answers: (story.records[1] as { id: string }).id,
    });
    const [, writer, reviewer] = runsOf().filter((r) => r.round === 2);
    const packet = packetOf(world, writer?.run_id as string) as {
      draft: { reaction: Record<string, unknown>; rounds: unknown };
      inputs: { name: string; path: string }[];
    };
    expect(packet.draft.reaction).toEqual({
      input: "reaction",
      words: "Too polished. Say it like you would to a friend.",
      direction: "plainer, like talking",
      previous: "previous",
    });
    expect(packet.draft.rounds).toEqual({ used: 2, max: 3 });
    expect(packet.inputs.map((i) => i.name)).toEqual(
      expect.arrayContaining([
        "reaction",
        "previous/write/variants.json",
        "previous/review/review.json",
      ]),
    );
    const previous = packet.inputs.find((i) => i.name === "previous/write/variants.json");
    expect(
      fs.readFileSync(
        path.join(writer?.run_dir as string, ...(previous?.path ?? "").split("/")),
        "utf8",
      ),
    ).toContain("draft round 1");
    const prompt = promptOf(world, writer?.run_id as string);
    expect(prompt).toContain("## What the person said about the previous round");
    expect(prompt).toContain("> Too polished. Say it like you would to a friend.");
    expect(prompt).toContain("The direction they chose for this round: plainer, like talking");
    expect(prompt).toContain("Their words outrank the reviewer's notes");
    expect(promptOf(world, reviewer?.run_id as string)).toContain(
      "Say in your notes whether it answers them",
    );
  });

  test("a round waits for the person: draft does not write the next one on its own", async () => {
    await draft();
    const before = world.hc.terminals.length;
    expect(await code(() => draft())).toBe("waiting_for_reaction/3");
    expect(world.hc.terminals).toHaveLength(before);
    // Pressing Enter at the directions picks none: the words are the direction.
    await feel("Shorter.", "");
    expect(readStoryOf(world, QUICK).records[1]).toMatchObject({ direction: { from: "none" } });
    expect((await draft()).exit).toBe(0);
  });
});

describe("the round cap is the project's, and accepting is the person's", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    editShared(world, (layer) => {
      layer["review_loop"] = { max_rounds: 2 };
    });
  });

  test("at the cap no further round is written; the person accepts the current draft or raises the cap", async () => {
    await draft();
    await feel("Closer.", "1");
    const second = await draft();
    expect(all(second)).toContain("This was round 2, the last the project's cap allows.");
    const reacted = await feel("Still not it.", "3");
    expect(all(reacted)).toContain("the project's round cap is reached. Accept the current draft");
    expect(await code(() => draft())).toBe("round_cap_reached/3");
    expect(all(cmdNext(world.deps, world.root, QUICK))).toContain(
      "2 round(s) written, which is the project's cap",
    );
    // Raising the cap is a change to the project's layers, and the last reaction goes into round 3.
    editShared(world, (layer) => {
      layer["review_loop"] = { max_rounds: 3 };
    });
    const third = await draft();
    expect(all(third)).toContain("Round 3 of 3");
    const writer = runsOf().findLast((r) => r.step === "write");
    expect(promptOf(world, writer?.run_id as string)).toContain("> Still not it.");
  });

  test("accept needs a person, records their decision for exactly that variant, and publishes nothing", async () => {
    expect(await code(() => cmdAccept(world.deps, world.root, QUICK, {}))).toBe("no_draft/3");
    await draft();
    world.human.interactive = false;
    expect(await code(() => cmdAccept(world.deps, world.root, QUICK, { variant: "v1" }))).toBe(
      "needs_person/3",
    );
    world.human.interactive = true;
    expect(await code(() => cmdAccept(world.deps, world.root, QUICK, { variant: "v9" }))).toBe(
      "unknown_variant/2",
    );
    world.human.answers.push("", "n");
    expect(await code(() => cmdAccept(world.deps, world.root, QUICK, { variant: "v2" }))).toBe(
      "acceptance_declined/3",
    );
    world.human.answers.push("the second one");
    expect(await code(() => cmdAccept(world.deps, world.root, QUICK, {}))).toBe(
      "variant_unclear/3",
    );

    world.human.asked.length = 0;
    world.human.answers.push("2", "This one sounds like me.", "y");
    const accepted = await cmdAccept(world.deps, world.root, QUICK, {});
    expect(world.human.asked).toEqual([
      "Which variant do you accept? Type its id or its number.",
      "Anything you want to say about it? Your words are kept as typed. Press Enter to skip.",
      "Record this? [y] record  ·  [n] cancel",
    ]);
    const story = readStoryOf(world, QUICK);
    const writer = runOf("write");
    expect(story.records.at(-1)).toMatchObject({
      type: "acceptance",
      round: 1,
      variant: "v2",
      verbatim: "This one sounds like me.",
      bound_sha256: writer?.tree_sha256,
      output: "story-roadmap/stories/quick-story/accepted/copy.md",
      source: { kind: "human", channel: "tty" },
    });
    expect(
      fs.readFileSync(
        path.join(world.root, "story-roadmap", "stories", QUICK, "accepted", "copy.md"),
        "utf8",
      ),
    ).toBe("Variant 2 text, draft round 1.\nSecond line of variant 2.\n");
    expect(all(accepted)).toContain("Recorded: you accepted variant v2 of round 1");
    expect(all(accepted)).toContain("Next: publishing is yours to do; bungo publishes nothing.");
    // Accepting a draft is not an approval to publish on the staged path either.
    expect(JSON.stringify(story.records)).not.toContain("publish-approved");

    expect(await code(() => draft())).toBe("already_accepted/3");
    expect(all(cmdNext(world.deps, world.root, QUICK))).toContain(
      "you accepted variant v2 of round 1",
    );
    // A reaction after the acceptance reopens the piece.
    await feel("On second thought, the ending is flat.", "3");
    expect((await draft()).exit).toBe(0);
  });

  test("the person can accept at the cap, with the variant named on the command line", async () => {
    await draft();
    await feel("Closer.", "1");
    await draft();
    world.human.answers.push("", "y");
    const accepted = await cmdAccept(world.deps, world.root, QUICK, { variant: "1" });
    expect(accepted.data["acceptance"]).toMatchObject({ round: 2, variant: "v1", verbatim: "" });
  });
});

describe("hc: an agent that does not start is not waited for", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    setConfig((config) => {
      config["hc"] = { executable: "hc", start_timeout_seconds: 20, poll_seconds: 1 };
    });
  });

  test("when nothing happens after the launch, nor after the one more start, draft fails with what is on the agent's screen and ends both terminals", async () => {
    world.hc.startStatus = null;
    world.hc.screens = ["Welcome to the agent\n\n  Press a key to sign in\n"];
    let failure: BungoError | null = null;
    try {
      await draft();
    } catch (error) {
      failure = error as BungoError;
    }
    expect(`${failure?.code}/${failure?.exit}`).toBe("agent_not_started/1");
    expect(failure?.message).toContain(
      "The brief step did not start, so bungo is not waiting for it.",
    );
    expect(failure?.message).toContain(
      "start 1 (terminal t1): start timeout: nothing happened within 20 seconds",
    );
    expect(failure?.message).toContain(
      "start 2 (terminal t2): start timeout: nothing happened within 20 seconds",
    );
    expect(failure?.message).toContain("What was on its screen:");
    expect(failure?.message).toContain("    | Welcome to the agent");
    expect(failure?.message).toContain("    |   Press a key to sign in");
    // One run, started twice (D-60).
    expect(runsOf().map((r) => r.state)).toEqual(["failed"]);
    expect(world.hc.killed).toEqual(["t1", "t2"]);
    expect(world.hc.pressed).toEqual([]);
    expect(readStoryOf(world, QUICK).records).toEqual([]);
  });

  test("the staged path's run does the same check before it returns", async () => {
    world.hc.startStatus = null;
    world.hc.screens = ["Sign in to continue"];
    const result = await cmdRun(world.deps, world.root, "topic", STORY, {
      with: [],
      dryRun: false,
    });
    expect(result.data).toMatchObject({ run_state: "failed", next_action: "retry" });
    expect(all(result)).toContain(
      "start 2 (terminal t2): start timeout: nothing happened within 20 seconds",
    );
    expect(all(result)).toContain("    | Sign in to continue");
    expect(result.data["screen"]).toEqual(["Sign in to continue"]);
  });

  test("a screen that keeps changing, or a first file, counts as started even when the agent reports no status", async () => {
    world.hc.startStatus = null;
    world.hc.screens = ["starting", "thinking .", "thinking ..", "thinking ..."];
    const result = await cmdRun(world.deps, world.root, "topic", STORY, {
      with: [],
      dryRun: false,
    });
    expect(result.data).toMatchObject({ run_state: "dispatched" });
    const run = cmdStatus(world.deps, world.root, { run: result.data["run_id"] as string });
    expect(all(run)).toContain("the agent started (seen by its screen)");
  });

  test("agy's folder-trust dialog is confirmed with enter: only that dialog, only in the run's own terminal", async () => {
    const dialog = "Do you trust this folder?\n  > Yes, I trust this folder\n    No";
    world.hc.onKeys = (address, keys) => {
      // Once confirmed, the dialog is gone and the agent gets to work.
      expect(keys).toEqual(["enter"]);
      const terminal = world.hc.terminals.find((t) => t.address === address);
      world.hc.screens = ["Working…"];
      if (terminal) terminal.status = "working";
    };
    const script = draftAgent(world, { played: [] });
    const play = world.hc.onRun;
    // The writer is routed to agy in the sample project; hold its work back until the dialog is answered.
    // The brief comes first, on another agent; the dialog is what the writer's terminal opens on.
    world.hc.onRun = (params, terminal) => {
      if (params.argv[0] !== "agy") play?.(params, terminal);
      world.hc.startStatus = null;
      world.hc.screens = [dialog];
    };
    const failed = await code(() => draft());
    expect(world.hc.pressed).toEqual([{ address: "t2", keys: ["enter"] }]);
    const writer = runOf("write");
    expect(writer?.terminal.trust_confirmed).toBe(true);
    expect(writer?.argv).toEqual(
      expect.arrayContaining([
        "--settings",
        JSON.stringify({
          trustedWorkspaces: [writer?.run_dir],
          permissions: { allow: ["command(*)"] },
        }),
      ]),
    );
    expect(shown()).toContain(
      "write: at work in terminal t2 (confirmed its folder-trust dialog for this run dir)",
    );
    // The fake writer never wrote anything here, so the round stops at the writer.
    expect(failed).toBe("still_working/3");
    expect(script.played).toEqual(["brief"]);
  });

  // Claude Code 2.1.335, as it opens in a new run dir: the cursor is on "No, exit".
  const claudeTrust = (cursorOnYes: boolean): string =>
    [
      " Accessing workspace:",
      " /tmp/bungo-runs/0123456789ab/20261203-draft-brief-00000001",
      " Quick safety check: Is this a project you created or one you trust? (Like your own code, a well-known open source project, or work from your team).",
      " Claude Code'll be able to read, edit, and execute files here.",
      " Security guide",
      cursorOnYes ? "   No, exit" : " ❯ No, exit",
      cursorOnYes ? " ❯ Yes, I trust this folder" : "   Yes, I trust this folder",
      " Enter to confirm · Esc to cancel",
    ].join("\n");

  test("claude's folder-trust dialog: the cursor is moved onto the trust option before enter, only in the run's own terminal", async () => {
    world.hc.startStatus = null;
    world.hc.screens = [claudeTrust(false)];
    world.hc.onKeys = (address, keys) => {
      const terminal = world.hc.terminals.find((t) => t.address === address);
      if (keys[0] === "down") world.hc.screens = [claudeTrust(true)];
      if (keys[0] === "enter") {
        world.hc.screens = ["Working…"];
        if (terminal) terminal.status = "working";
      }
    };
    expect(await code(() => draft())).toBe("still_working/3");
    expect(world.hc.terminals[0]?.params.argv[0]).toBe("claude");
    expect(world.hc.pressed).toEqual([
      { address: "t1", keys: ["down"] },
      { address: "t1", keys: ["enter"] },
    ]);
    expect(runOf("brief")?.terminal.trust_confirmed).toBe(true);
    expect(shown()).toContain(
      "brief: at work in terminal t1 (confirmed its folder-trust dialog for this run dir)",
    );
  });

  test("claude's dialog with the cursor already on the trust option gets enter only, never a move that would wrap to No", async () => {
    world.hc.startStatus = null;
    world.hc.screens = [claudeTrust(true)];
    world.hc.onKeys = (address) => {
      world.hc.screens = ["Working…"];
      const terminal = world.hc.terminals.find((t) => t.address === address);
      if (terminal) terminal.status = "working";
    };
    expect(await code(() => draft())).toBe("still_working/3");
    expect(world.hc.pressed).toEqual([{ address: "t1", keys: ["enter"] }]);
  });

  test("a trust dialog the host cannot answer safely fails at once with agent_trust_prompt, without waiting out the start timeout", async () => {
    world.hc.startStatus = null;
    // The dialog's words, but no trust option to choose.
    world.hc.screens = ["Do you trust this folder?"];
    let failure: BungoError | null = null;
    try {
      await draft();
    } catch (error) {
      failure = error as BungoError;
    }
    expect(`${failure?.code}/${failure?.exit}`).toBe("agent_trust_prompt/1");
    expect(world.hc.terminals[0]?.params.argv[0]).toBe("claude");
    expect(world.hc.pressed).toEqual([]);
    expect(world.hc.killed).toEqual(["t1"]);
    expect(failure?.message).not.toContain("nothing happened within");
    expect(failure?.message).toContain("The claude agent waited at a dialog that asks a person");
    expect(failure?.message).toContain("Do not change the agent's own settings");
    expect(failure?.details).toMatchObject({ agent: "claude", prompt: "trust this folder" });
    expect(runOf("brief")?.start_prompt).toBe("trust this folder");
  });

  test("an agent with no declared dialog that shows a known trust prompt fails at once and nothing is typed at it", async () => {
    editShared(world, (layer) => {
      const routing = layer["routing"] as Record<string, unknown>;
      routing["reviewer"] = { kind: "codex", model: "example-research-model", effort: "high" };
    });
    world.hc.startStatus = null;
    world.hc.screens = [
      "> You are in /tmp/run\n  Do you trust the contents of this directory?\n  1. Yes  2. No",
    ];
    let failure: BungoError | null = null;
    try {
      await draft();
    } catch (error) {
      failure = error as BungoError;
    }
    expect(world.hc.terminals[0]?.params.argv[0]).toBe("codex");
    expect(failure?.code).toBe("agent_trust_prompt");
    expect(failure?.message).toContain("bungo has no safe answer for");
    expect(world.hc.pressed).toEqual([]);
  });

  test("a trust dialog that stays open after it was confirmed fails the run instead of being pressed forever", async () => {
    // The brief is made first, on an agent that is not shown a dialog here; the writer's agent opens on it.
    draftAgent(world);
    const play = world.hc.onRun;
    world.hc.onRun = (params, terminal) => {
      if (params.argv[0] !== "agy") play?.(params, terminal);
      world.hc.startStatus = null;
      world.hc.screens = [
        "Do you trust the contents of this project?\n> Yes, I trust this folder\n  No, exit",
      ];
    };
    let failure: BungoError | null = null;
    try {
      await draft();
    } catch (error) {
      failure = error as BungoError;
    }
    expect(failure?.code).toBe("agent_trust_prompt");
    expect(failure?.message).toContain("folder-trust dialog stayed open after it was confirmed");
    expect(world.hc.pressed.map((p) => p.keys)).toEqual([["enter"], ["enter"], ["enter"]]);
  });

  test("a round on a core older than the minimum is written; each step says and records that hc should be updated", async () => {
    draftAgent(world);
    world.hc.version = "0.1.21";
    const result = await draft();
    expect(result.exit).toBe(0);
    expect(shown()).toContain("brief: warning: hc 0.1.21 is older than 0.1.23");
    expect(shown()).toContain("review: warning: hc 0.1.21 is older than 0.1.23");
    for (const run of runsOf()) {
      expect(run.hc?.version).toBe("0.1.21");
      expect(run.warnings.filter((w) => w.includes("`hc update`"))).toHaveLength(1);
    }
  });

  test("a kill hc answers with unavailable is tried again, so every step's terminal still ends", async () => {
    draftAgent(world);
    world.hc.unavailable.kill = 2;
    expect((await draft()).exit).toBe(0);
    expect(world.hc.killed).toEqual(["t1", "t2", "t3"]);
  });

  test("a round on hc 0.1.23 says nothing about hc's version", async () => {
    draftAgent(world);
    world.hc.version = "0.1.23";
    expect((await draft()).exit).toBe(0);
    expect(shown()).not.toContain("older than 0.1.23");
    expect(runsOf().every((r) => r.hc?.version === "0.1.23")).toBe(true);
  });

  test("an hc without terminal.read is refused before anything starts, since the host could not see the agent start", async () => {
    world.hc.methods = ["hello", "terminal.run", "terminal.get", "terminal.list"];
    expect(await code(() => draft())).toBe("hc_capability/3");
    expect(world.hc.terminals).toEqual([]);
    world.hc.failConnect = true;
    expect(await code(() => draft())).toBe("hc_unreachable/3");
  });
});

describe("a round can be picked up again", () => {
  beforeEach(() => recordSetupGoal(world));

  test("when the review is rejected the variants are still shown, the round is not on record, and the next run redoes only the review", async () => {
    const script = draftAgent(world, { played: [], badReview: true });
    expect(await code(() => draft())).toBe("draft_step_rejected/1");
    expect(script.played).toEqual(["brief", "write", "review"]);
    expect(shown()).toContain("── Variant v1: approach 1 of draft round 1 (not yet reviewed) ──");
    expect(shown()).toContain("These variants are written but not yet reviewed");
    expect(readStoryOf(world, QUICK).records).toEqual([]);
    expect(runsOf().map((r) => `${r.step}:${r.state}`)).toEqual([
      "brief:held",
      "write:held",
      "review:invalid",
    ]);
    // No reaction and no acceptance without a reviewed round.
    expect(await code(() => cmdFeel(world.deps, world.root, QUICK))).toBe("no_draft/3");
    expect(await code(() => cmdAccept(world.deps, world.root, QUICK, {}))).toBe("no_draft/3");

    script.badReview = false;
    script.played = [];
    world.progress.length = 0;
    const result = await draft();
    expect(script.played).toEqual(["review"]);
    expect(shown()).toContain("brief: using the result already collected");
    expect(shown()).toContain("write: using the result already collected");
    expect(shown()).toContain(
      "review: starting claude example-writing-model (high, auto), attempt 2",
    );
    expect(result.exit).toBe(0);
    expect(runsOf().map((r) => `${r.step}:${r.state}`)).toEqual([
      "brief:adopted",
      "write:adopted",
      "review:invalid",
      "review:adopted",
    ]);
  });

  test("a step that is still at work is waited for again, never started twice; collect works on a draft run too", async () => {
    setConfig((config) => {
      config["hc"] = { executable: "hc", wait_timeout_seconds: 30, poll_seconds: 1 };
    });
    // The first step starts working and does not finish in time.
    expect(await code(() => draft())).toBe("still_working/3");
    expect(world.hc.terminals).toHaveLength(1);
    const first = runsOf()[0];
    expect(first?.step).toBe("brief");
    expect(first?.state).toBe("dispatched");
    const waiting = await cmdCollect(world.deps, world.root, first?.run_id as string, {
      offline: false,
    });
    expect(waiting.exit).toBe(3);
    // It finishes later; the next draft picks the same run up and goes on to the writer and the review.
    const script = draftAgent(world, { played: [] });
    const terminal = world.hc.terminals[0];
    world.hc.onRun?.(terminal?.params as never, terminal as never);
    world.progress.length = 0;
    const result = await draft();
    expect(shown()).toContain(`brief: picking up run ${first?.run_id} (terminal t1)`);
    expect(script.played).toEqual(["brief", "write", "review"]);
    expect(world.hc.terminals).toHaveLength(3);
    expect(result.exit).toBe(0);
  });

  test("a connection to hc that is lost mid-round loses nothing: the next draft picks the run up", async () => {
    const script = draftAgent(world, { played: [] });
    const play = world.hc.onRun;
    // The first step starts, and then hc stops answering before it is done.
    world.hc.onRun = null;
    const get = world.hc.get.bind(world.hc);
    let looks = 0;
    world.hc.get = (address) =>
      ++looks > 2 ? Promise.reject(new HcTransportError("connection lost")) : get(address);
    expect(await code(() => draft())).toBe("hc_lost/3");
    expect(runsOf().map((r) => r.state)).toEqual(["dispatched"]);
    expect(readStoryOf(world, QUICK).records).toEqual([]);
    // hc is back and that step has finished in the meantime.
    world.hc.get = get;
    world.hc.onRun = play;
    const terminal = world.hc.terminals[0];
    play?.(terminal?.params as never, terminal as never);
    expect((await draft()).exit).toBe(0);
    expect(script.played).toEqual(["brief", "write", "review"]);
    expect(world.hc.terminals).toHaveLength(3);
  });

  test("a step still in flight is not picked up for other inputs: it is ended, and the round holds one draft and its own review", async () => {
    setConfig((config) => {
      config["hc"] = { executable: "hc", wait_timeout_seconds: 30, poll_seconds: 1 };
    });
    // The brief and the writer hand in; the reviewer starts and does not finish in time.
    const script = draftAgent(world, { played: [] });
    const play = world.hc.onRun;
    world.hc.onRun = (params, terminal) => {
      if (params.labels["bungo_step"] !== "review") play?.(params, terminal);
    };
    expect(await code(() => draft())).toBe("still_working/3");
    expect(runsOf().map((r) => `${r.step}:${r.state}`)).toEqual([
      "brief:held",
      "write:held",
      "review:dispatched",
    ]);
    // The person changes what the piece is about. Everything written so far is about something else.
    editLayer(world, "story/quick-story.json", (layer) => {
      layer["topic"] = "Another habit altogether";
    });
    world.hc.onRun = play;
    world.progress.length = 0;
    script.played = [];
    const result = await draft();
    expect(script.played).toEqual(["brief", "write", "review"]);
    expect(shown()).toContain("was started from other inputs; ended it");
    expect(world.hc.killed).toContain("t3");
    const runs = runsOf();
    expect(runs.map((r) => `${r.step}:${r.state}`)).toEqual([
      "brief:held",
      "write:held",
      "review:failed",
      "brief:adopted",
      "write:adopted",
      "review:adopted",
    ]);
    // The recorded review is of the recorded draft, not of the earlier one.
    const record = (result.data["draft"] as { runs: { step: string; run_id: string }[] }).runs;
    const writer = runs[4];
    expect(record.map((r) => r.run_id)).toEqual([runs[3]?.run_id, writer?.run_id, runs[5]?.run_id]);
    expect(runs[5]?.review_targets[0]).toMatchObject({
      run_id: writer?.run_id,
      tree_sha256: writer?.tree_sha256,
    });
  });

  test("an agent that says it stopped and left no result is ended, with its screen shown; the next run starts a new attempt", async () => {
    setConfig((config) => {
      config["hc"] = { executable: "hc", poll_seconds: 1 };
    });
    world.hc.screens = ["I am not sure what to do.\n> "];
    const get = world.hc.get.bind(world.hc);
    let looks = 0;
    // At work at first; then its turn ends and nothing was written.
    world.hc.get = async (address) => {
      const terminal = await get(address);
      if (++looks > 2) terminal.status = "idle";
      return terminal;
    };
    let failure: BungoError | null = null;
    try {
      await draft();
    } catch (error) {
      failure = error as BungoError;
    }
    expect(`${failure?.code}/${failure?.exit}`).toBe("no_result/1");
    expect(failure?.message).toContain("The brief step stopped without a result");
    expect(failure?.message).toContain("  | I am not sure what to do.");
    expect(world.hc.killed).toEqual(["t1"]);
    expect(runsOf().map((r) => r.state)).toEqual(["failed"]);
    // Nothing is stuck: the next draft starts attempt 2.
    world.hc.get = get;
    draftAgent(world);
    expect((await draft()).exit).toBe(0);
    expect(runsOf().map((r) => `${r.step}:a${r.attempt}:${r.state}`)).toEqual([
      "brief:a1:failed",
      "brief:a2:adopted",
      "write:a1:adopted",
      "review:a1:adopted",
    ]);
  });

  test("a run given up on after its terminal started does not leave the agent behind", async () => {
    const get = world.hc.get.bind(world.hc);
    world.hc.get = () => Promise.reject(new HcRpcError("internal", -32603, "core error"));
    expect(await code(() => draft())).toBe("agent_not_started/1");
    world.hc.get = get;
    expect(world.hc.killed).toEqual(["t1"]);
    const run = runsOf()[0];
    expect(run?.state).toBe("failed");
    expect(run?.history.at(-1)?.note).toContain(
      "after terminal t1 had started; its terminal t1 was ended",
    );
    // And an hc that could not end or answer a terminal is refused before anything starts.
    world.hc.methods = ["hello", "terminal.run", "terminal.get", "terminal.list", "terminal.read"];
    expect(await code(() => draft())).toBe("hc_capability/3");
    expect(world.hc.terminals).toHaveLength(1);
  });

  test("a round whose evidence was reformatted can still be read: the host's own copy of the same bytes is used", async () => {
    draftAgent(world);
    await draft();
    const record = readStoryOf(world, QUICK).records[0] as {
      runs: { step: string; evidence: string }[];
    };
    const file = path.join(
      world.root,
      ...(record.runs.find((r) => r.step === "write")?.evidence ?? "").split("/"),
      "candidate",
      "variants.json",
    );
    fs.writeFileSync(file, JSON.stringify(JSON.parse(fs.readFileSync(file, "utf8"))));
    world.human.answers.push("Reads fine.", "", "y");
    expect((await cmdFeel(world.deps, world.root, QUICK)).exit).toBe(0);
    // With no copy of those bytes left, nothing else is read in their place.
    const writer = runOf("write");
    fs.rmSync(path.join(world.root, ".bungo", "runs", writer?.run_id as string, "frozen"), {
      recursive: true,
    });
    expect(await code(() => cmdAccept(world.deps, world.root, QUICK, { variant: "v1" }))).toBe(
      "evidence_changed/4",
    );
  });

  test("when what a step is given changes between runs, its held result is not reused", async () => {
    const script = draftAgent(world, { played: [], badReview: true });
    await code(() => draft());
    script.badReview = false;
    script.played = [];
    // A new piece of material is a new input: the brief is made again, and the writer writes again.
    fs.writeFileSync(path.join(world.root, "more.md"), "one more note\n");
    cmdStory(world.deps, world.root, "add-material", { story: QUICK, material: ["more.md"] });
    await draft();
    expect(script.played).toEqual(["brief", "write", "review"]);
  });
});
