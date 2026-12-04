import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { cmdApprove, cmdDraft, cmdNext, cmdStatus, cmdStory } from "../../src/host/commands.ts";
import { listDraftRuns } from "../../src/host/runs.ts";
import { loadSetup, personWords } from "../../src/host/setup.ts";
import { openProject } from "../../src/host/project.ts";
import {
  draftAgent,
  editLayer,
  makeWorld,
  packetOf,
  promptOf,
  readStoryOf,
  recordSetupGoal,
  STORY,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
});
afterEach(() => world.cleanup());
const draft = (dryRun = false) => cmdDraft(world.deps, world.root, STORY, { dryRun });
const runs = () => listDraftRuns(openProject(world.root), STORY);
const outline = () => runs().findLast((r) => r.step === "outline")!;
const decide = (revise = false, run = outline().run_id) =>
  cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", {
    run,
    revise,
    relayedFrom: "test conversation",
    verbatim: revise
      ? "Move the example before the explanation."
      : "This outline is ready to write.",
  });

test("outline holds the round, repeated draft starts nothing, and approval resumes only write and review", async () => {
  const script = draftAgent(world, { played: [] });
  const held = await draft();
  expect(held.exit).toBe(3);
  expect(held.data).toMatchObject({
    state: "waiting_for_outline",
    outline: { run_id: outline().run_id },
  });
  expect(script.played).toEqual(["brief", "research", "outline"]);
  expect(readStoryOf(world, STORY).records).toEqual([]);
  script.played = [];
  expect((await draft()).exit).toBe(3);
  expect(script.played).toEqual([]);
  const approval = await decide();
  expect(approval.data["approval"]).toMatchObject({
    verbatim: "This outline is ready to write.",
    source: { kind: "relayed" },
    draft_outline: { run_id: outline().run_id, decision: "approve" },
  });
  expect((await draft()).exit).toBe(0);
  expect(script.played).toEqual(["write", "fact-check", "review"]);
  for (const run of runs().filter((r) => r.step === "write" || r.step === "review")) {
    expect(promptOf(world, run.run_id)).toContain("The person approved this outline for writing");
    expect(promptOf(world, run.run_id)).toContain("`outline-approval`");
  }
});

test("next, status and dry run show the held outline and exact decision commands", async () => {
  draftAgent(world);
  const preview = await draft(true);
  expect(preview.data["outline_stop"]).toMatchObject({
    after: "outline",
    gate: "draft-outline-approved",
  });
  expect(runs()).toEqual([]);
  await draft();
  for (const result of [
    cmdNext(world.deps, world.root, STORY),
    cmdStatus(world.deps, world.root, { story: STORY }),
    await draft(true),
  ]) {
    expect(JSON.stringify(result.data)).toContain("waiting_for_outline");
    expect(result.text.join("\n")).toContain(
      `--gate draft-outline-approved --run ${outline().run_id}`,
    );
    expect(result.text.join("\n")).toContain("--revise");
  }
});

test("requested changes make a new outline, carry the exact words and prior outline, and need fresh approval", async () => {
  const script = draftAgent(world, { played: [] });
  await draft();
  const first = outline().run_id;
  await decide(true);
  script.played = [];
  expect((await draft()).exit).toBe(3);
  expect(script.played).toEqual(["outline"]);
  expect(outline().run_id).not.toBe(first);
  const packet = packetOf(world, outline().run_id);
  const inputs = packet["inputs"] as { name: string; path: string }[];
  expect(inputs.map((i) => i.name)).toContain("outline-changes");
  expect(inputs.map((i) => i.name)).toContain("previous-outline/outline.json");
  const input = inputs.find((i) => i.name === "outline-changes")!;
  expect(fs.readFileSync(path.join(outline().run_dir, input.path), "utf8")).toContain(
    "Move the example before the explanation.",
  );
  expect(packet["draft"]).toMatchObject({
    outline_revision: {
      input: "outline-changes",
      words: "Move the example before the explanation.",
      previous: "previous-outline",
      source: { kind: "relayed", said_at: "test conversation" },
    },
  });
  const prompt = promptOf(world, outline().run_id);
  expect(prompt).toContain("## What the person said about the previous outline");
  expect(prompt).toContain("> Move the example before the explanation.");
  expect(prompt).toContain("Revise the previous outline");
  expect(prompt).toContain("previous-outline/");
  expect(prompt).toContain("test conversation");
  await expect(decide(false, first)).rejects.toMatchObject({ code: "outline_changed", exit: 4 });
  await decide();
  expect((await draft()).exit).toBe(0);
});

test("changed inputs invalidate a held outline and its approval", async () => {
  const script = draftAgent(world, { played: [] });
  await draft();
  const first = outline().run_id;
  await decide();
  cmdStory(world.deps, world.root, "topic", {
    story: STORY,
    topic: "A different invented subject",
    material: [],
  });
  script.played = [];
  expect((await draft()).exit).toBe(3);
  expect(script.played).toEqual(["brief", "research", "outline"]);
  await expect(decide(false, first)).rejects.toMatchObject({ code: "outline_changed" });
});

test("approval refuses missing words, missing source, worker shells and the wrong run", async () => {
  draftAgent(world);
  await draft();
  const base = { run: outline().run_id };
  await expect(
    cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", {
      ...base,
      relayedFrom: "test",
    }),
  ).rejects.toMatchObject({ code: "relay_needs_verbatim" });
  await expect(
    cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", {
      ...base,
      verbatim: "Ready.",
    }),
  ).rejects.toMatchObject({ code: "relay_needs_source" });
  await expect(decide(false, "missing-run")).rejects.toMatchObject({
    code: "outline_changed",
    exit: 4,
  });
  world.deps.env["BUNGO_RUN_ID"] = "worker";
  await expect(decide()).rejects.toMatchObject({ code: "host_only" });
  expect(readStoryOf(world, STORY).records).toEqual([]);
});

test("terminal decisions and verbatim files use the existing person validation", async () => {
  draftAgent(world);
  await draft();
  world.human.answers.push("Please move the example first.", "y");
  await cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", {
    run: outline().run_id,
    revise: true,
  });
  await draft();
  const file = path.join(world.root, "reply.txt");
  fs.writeFileSync(file, "Now write this outline.\n");
  await cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", {
    run: outline().run_id,
    relayedFrom: "test conversation",
    verbatimFile: file,
  });
  expect((await draft()).exit).toBe(0);
});

test("a relay without a current run, and a nonterminal without a relay, record nothing", async () => {
  draftAgent(world);
  await draft();
  await expect(
    cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", {
      relayedFrom: "test conversation",
      verbatim: "Ready to write.",
    }),
  ).rejects.toMatchObject({ code: "outline_needs_run", exit: 2 });
  world.human.interactive = false;
  await expect(
    cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", {
      run: outline().run_id,
    }),
  ).rejects.toMatchObject({ code: "needs_person" });
  expect(readStoryOf(world, STORY).records).toEqual([]);
});

test("terminal cancellation and an empty answer never release the hold", async () => {
  const script = draftAgent(world, { played: [] });
  await draft();
  world.human.answers.push("Ready.", "n");
  await expect(
    cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", { run: outline().run_id }),
  ).rejects.toMatchObject({ code: "approval_declined" });
  world.human.answers.push(" ");
  await expect(
    cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", { run: outline().run_id }),
  ).rejects.toMatchObject({ code: "approval_empty" });
  script.played = [];
  expect((await draft()).exit).toBe(3);
  expect(script.played).toEqual([]);
  expect(readStoryOf(world, STORY).records).toEqual([]);
});

test("changed frozen bytes cannot be approved or inherit an earlier approval", async () => {
  const script = draftAgent(world, { played: [] });
  await draft();
  await decide();
  const first = outline().run_id;
  const file = path.join(world.root, ".bungo", "runs", first, "frozen", "outline.json");
  fs.appendFileSync(file, " ");
  await expect(decide()).rejects.toMatchObject({ code: "outline_changed" });
  script.played = [];
  expect((await draft()).exit).toBe(3);
  expect(script.played).toEqual(["outline"]);
  expect(outline().run_id).not.toBe(first);
});

test("changing inputs back never revives an older outline's approval", async () => {
  const original = readStoryOf(world, STORY).topic;
  draftAgent(world);
  await draft();
  await decide();
  const first = outline().run_id;
  cmdStory(world.deps, world.root, "topic", {
    story: STORY,
    topic: "Another invented topic",
    material: [],
  });
  expect((await draft()).exit).toBe(3);
  const second = outline().run_id;
  cmdStory(world.deps, world.root, "topic", { story: STORY, topic: original, material: [] });
  expect((await draft()).exit).toBe(3);
  expect(outline().run_id).not.toBe(first);
  expect(outline().run_id).not.toBe(second);
});

test("an approved outline survives an interrupted review; only the review is retried", async () => {
  const script = draftAgent(world, { played: [], badReview: true });
  await draft();
  await decide();
  await expect(draft()).rejects.toMatchObject({ code: "draft_step_rejected" });
  await expect(decide(true)).rejects.toMatchObject({ code: "outline_in_use" });
  script.badReview = false;
  script.played = [];
  expect((await draft()).exit).toBe(0);
  expect(script.played).toEqual(["review"]);
});

test("CLI routes revise and verbatim-file and refuses unsupported flags before recording", async () => {
  draftAgent(world);
  await draft();
  const file = path.join(world.root, "outline-reply.txt");
  fs.writeFileSync(file, "Move the example first.\n");
  const args = [
    "approve",
    "--story",
    STORY,
    "--gate",
    "draft-outline-approved",
    "--run",
    outline().run_id,
    "--relayed-from",
    "test conversation",
    "--verbatim-file",
    file,
    "--json",
  ];
  const out: string[] = [];
  const err: string[] = [];
  expect(
    await main(
      [...args, "--dry-run"],
      world.deps,
      (s) => out.push(s),
      (s) => err.push(s),
    ),
  ).toBe(2);
  expect(readStoryOf(world, STORY).records).toEqual([]);
  out.length = 0;
  expect(
    await main(
      [...args, "--revise"],
      world.deps,
      (s) => out.push(s),
      (s) => err.push(s),
    ),
  ).toBe(0);
  expect(JSON.parse(out.join("\n"))).toMatchObject({
    approval: { verbatim: "Move the example first.", draft_outline: { decision: "revise" } },
  });
  expect((await draft()).exit).toBe(3);
});

test.each(["missing bytes", "changed bytes", "missing state"])(
  "revision still reaches the writer with %s for the previous outline",
  async (damage) => {
    draftAgent(world);
    await draft();
    const first = outline().run_id;
    await decide(true);
    const dir = path.join(world.root, ".bungo", "runs", first);
    if (damage === "missing state") fs.unlinkSync(path.join(dir, "state.json"));
    else if (damage === "missing bytes") fs.rmSync(path.join(dir, "frozen"), { recursive: true });
    else fs.appendFileSync(path.join(dir, "frozen", "outline.json"), " ");
    expect((await draft()).exit).toBe(3);
    expect(outline().run_id).not.toBe(first);
    const packet = packetOf(world, outline().run_id);
    expect(packet["draft"]).toMatchObject({
      outline_revision: { words: "Move the example before the explanation.", previous: null },
    });
    const prompt = promptOf(world, outline().run_id);
    expect(prompt).toContain("> Move the example before the explanation.");
    expect(prompt).toContain("The previous outline is unavailable");
    expect(
      (packet["inputs"] as { name: string }[]).some((i) => i.name.startsWith("previous-outline/")),
    ).toBe(false);
    await decide();
    expect((await draft()).exit).toBe(0);
  },
);

test("a decided newer outline ends the old revision request even if inputs then change", async () => {
  draftAgent(world);
  await draft();
  await decide(true);
  await draft();
  const second = outline().run_id;
  await decide();
  cmdStory(world.deps, world.root, "topic", {
    story: STORY,
    topic: "A new invented subject",
    material: [],
  });
  expect((await draft()).exit).toBe(3);
  expect(outline().run_id).not.toBe(second);
  const packet = packetOf(world, outline().run_id);
  expect(packet["draft"]).not.toHaveProperty("outline_revision");
  expect((packet["inputs"] as { name: string }[]).map((i) => i.name)).not.toContain(
    "outline-changes",
  );
  expect(promptOf(world, outline().run_id)).not.toContain(
    "Move the example before the explanation.",
  );
});

test("approve then revise before writing makes a fresh outline; revise then approve is refused", async () => {
  const script = draftAgent(world, { played: [] });
  await draft();
  const first = outline().run_id;
  await decide();
  await decide(true);
  await expect(decide()).rejects.toMatchObject({ code: "outline_changes_requested", exit: 3 });
  script.played = [];
  expect((await draft()).exit).toBe(3);
  expect(outline().run_id).not.toBe(first);
  expect(script.played).toEqual(["outline"]);
  expect(readStoryOf(world, STORY).records.filter((r) => r.type === "approval")).toHaveLength(2);
});

test.each([{ run: "invented-run" }, { revise: true }])(
  "staged gates refuse outline flags %j",
  async (flags) => {
    await expect(
      cmdApprove(world.deps, world.root, STORY, "topic-go", {
        ...flags,
        relayedFrom: "test conversation",
        verbatim: "Ready for this topic.",
      }),
    ).rejects.toMatchObject({ code: "outline_flags", exit: 2 });
    expect(readStoryOf(world, STORY).records).toEqual([]);
  },
);

test("switching the outline module off during a hold resumes the ordinary draft loop", async () => {
  const script = draftAgent(world, { played: [] });
  await draft();
  editLayer(world, "shared.json", (layer) => {
    layer["modules"] = { research: true, outline: false };
  });
  script.played = [];
  expect((await draft()).exit).toBe(0);
  expect(script.played).toEqual(["write", "fact-check", "review"]);
  expect(readStoryOf(world, STORY).records.some((r) => r.type === "approval")).toBe(false);
});

test("a typed decision from a worker shell records nothing and never asks", async () => {
  draftAgent(world);
  await draft();
  world.human.asked.length = 0;
  world.deps.env["BUNGO_RUN_ID"] = "invented-worker";
  await expect(
    cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", { run: outline().run_id }),
  ).rejects.toMatchObject({ code: "host_only" });
  expect(world.human.asked).toEqual([]);
  expect(readStoryOf(world, STORY).records).toEqual([]);
});

test("outline approvals and revision requests are excluded from voice-log candidates", async () => {
  draftAgent(world);
  await draft();
  await decide();
  await decide(true);
  const project = openProject(world.root);
  expect(personWords(project, loadSetup(project))).toEqual([]);
});

test("next keeps left-out history and the unconfirmed replay label while round two holds", async () => {
  draftAgent(world, {
    claims: [
      {
        id: "missing-example",
        claim: "An invented method",
        who: null,
        status: "gap",
        missing: "No example explains the method.",
        get: "The original description.",
        looked_in: [],
      },
    ],
  });
  await draft();
  await decide();
  await draft();
  const story = readStoryOf(world, STORY);
  const first = story.records.find((r) => r.type === "draft")!;
  // Seed an invented replay record directly; this test exercises next, not feel.
  story.records.push({
    type: "reaction",
    id: "invented-replay",
    stage: "copy",
    draft: first["id"],
    round: 1,
    words: "Make the example easier to follow.",
    direction: { from: "none" },
    source: { kind: "replay", said_at: "invented test transcript", recorded_by: "bungo-host" },
    recorded_at: world.deps.now().toISOString(),
  });
  fs.writeFileSync(
    path.join(world.root, "story-ledger", "stories", `${STORY}.json`),
    JSON.stringify(story),
  );
  expect((await draft()).exit).toBe(3);
  const result = cmdNext(world.deps, world.root, STORY);
  expect(result.text.join("\n")).toContain("waiting_for_outline");
  expect(result.text.join("\n")).toContain("History: round 1 left out 1 gap(s)");
  expect(result.text.join("\n")).toContain(
    'is a replay (from "invented test transcript") that nobody confirmed',
  );
  expect(result.data["draft"]).toMatchObject({
    previous_left_out: { gaps: [{ id: "missing-example" }] },
  });
});

test("a reviewer route edit requires a new outline and the binding breadth is explained", async () => {
  draftAgent(world);
  const held = await draft();
  expect(held.text.join("\n")).toContain("technique pick or reviewer route");
  const first = outline().run_id;
  await decide();
  editLayer(world, "shared.json", (layer) => {
    (layer["routing"] as Record<string, unknown>)["copy.reviewer"] = {
      kind: "claude",
      model: "another-example-review-model",
      effort: "high",
    };
  });
  await expect(decide(false, first)).rejects.toMatchObject({
    code: "outline_changed",
    exit: 4,
    message: expect.stringContaining("technique pick or reviewer route"),
  });
  expect((await draft()).exit).toBe(3);
  expect(outline().run_id).not.toBe(first);
});

test("an approved outline is regenerated if an earlier step must return different input", async () => {
  const script = draftAgent(world, { played: [] });
  await draft();
  await decide(true);
  await draft();
  await decide();
  const approved = outline().run_id;
  const brief = runs().findLast((r) => r.step === "brief")!;
  fs.rmSync(path.join(world.root, ".bungo", "runs", brief.run_id, "frozen"), { recursive: true });
  script.claims = [
    {
      id: "new-gap",
      claim: "Another invented explanation",
      who: null,
      status: "gap",
      missing: "The material does not explain it.",
      get: "The original explanation.",
      looked_in: [],
    },
  ];
  script.played = [];
  expect((await draft()).exit).toBe(3);
  expect(outline().run_id).not.toBe(approved);
  expect(script.played).toEqual(["brief", "outline"]);
  expect(packetOf(world, outline().run_id)["draft"]).not.toHaveProperty("outline_revision");
});
