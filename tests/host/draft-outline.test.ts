import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { cmdApprove, cmdDraft, cmdNext, cmdStatus, cmdStory } from "../../src/host/commands.ts";
import { listDraftRuns } from "../../src/host/runs.ts";
import { openProject } from "../../src/host/project.ts";
import {
  draftAgent,
  makeWorld,
  packetOf,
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
  await expect(decide(false, first)).rejects.toMatchObject({ code: "outline_changed" });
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
  await expect(decide(false, "missing-run")).rejects.toMatchObject({ code: "outline_changed" });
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
  ).rejects.toMatchObject({ code: "outline_changed" });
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
