import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { cmdApprove, cmdDraft, cmdNext, cmdStatus } from "../../src/host/commands.ts";
import { listDraftRuns } from "../../src/host/runs.ts";
import { openProject } from "../../src/host/project.ts";
import { draftAgent, editLayer, makeWorld, packetOf, readStoryOf, recordSetupGoal, STORY, type World } from "../helpers.ts";

let world: World;
beforeEach(async () => { world = makeWorld(); await recordSetupGoal(world); });
afterEach(() => world.cleanup());
const draft = (dryRun = false) => cmdDraft(world.deps, world.root, STORY, { dryRun });
const runs = () => listDraftRuns(openProject(world.root), STORY);
const outline = () => runs().findLast(r => r.step === "outline")!;
const decide = (revise = false, run = outline().run_id) => cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", { run, revise, relayedFrom: "test conversation", verbatim: revise ? "Move the example before the explanation." : "This outline is ready to write." });

test("outline holds the round, repeated draft starts nothing, and approval resumes only write and review", async () => {
  const script = draftAgent(world, { played: [] });
  const held = await draft();
  expect(held.exit).toBe(3);
  expect(held.data).toMatchObject({ state: "waiting_for_outline", outline: { run_id: outline().run_id } });
  expect(script.played).toEqual(["brief", "research", "outline"]);
  expect(readStoryOf(world, STORY).records).toEqual([]);
  script.played = [];
  expect((await draft()).exit).toBe(3);
  expect(script.played).toEqual([]);
  const approval = await decide();
  expect(approval.data["approval"]).toMatchObject({ verbatim: "This outline is ready to write.", source: { kind: "relayed" }, draft_outline: { run_id: outline().run_id, decision: "approve" } });
  expect((await draft()).exit).toBe(0);
  expect(script.played).toEqual(["write", "fact-check", "review"]);
});

test("next, status and dry run show the held outline and exact decision commands", async () => {
  draftAgent(world);
  const preview = await draft(true);
  expect(preview.data["outline_stop"]).toMatchObject({ after: "outline", gate: "draft-outline-approved" });
  expect(runs()).toEqual([]);
  await draft();
  for (const result of [cmdNext(world.deps, world.root, STORY), cmdStatus(world.deps, world.root, { story: STORY }), await draft(true)]) {
    expect(JSON.stringify(result.data)).toContain("waiting_for_outline");
    expect(result.text.join("\n")).toContain(`--gate draft-outline-approved --run ${outline().run_id}`);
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
  expect(inputs.map(i => i.name)).toContain("outline-changes");
  expect(inputs.map(i => i.name)).toContain("previous-outline/outline.json");
  const input = inputs.find(i => i.name === "outline-changes")!;
  expect(fs.readFileSync(path.join(outline().run_dir, input.path), "utf8")).toContain("Move the example before the explanation.");
  await expect(decide(false, first)).rejects.toMatchObject({ code: "outline_changed" });
  await decide();
  expect((await draft()).exit).toBe(0);
});

test("changed inputs invalidate a held outline and its approval", async () => {
  const script = draftAgent(world, { played: [] });
  await draft();
  const first = outline().run_id;
  await decide();
  editLayer(world, "story/demo-story.json", layer => { layer["topic"] = "A different invented subject"; });
  script.played = [];
  expect((await draft()).exit).toBe(3);
  expect(script.played).toEqual(["brief", "research", "outline"]);
  await expect(decide(false, first)).rejects.toMatchObject({ code: "outline_changed" });
});

test("approval refuses missing words, missing source, worker shells and the wrong run", async () => {
  draftAgent(world); await draft();
  const base = { run: outline().run_id };
  await expect(cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", { ...base, relayedFrom: "test" })).rejects.toMatchObject({ code: "relay_needs_verbatim" });
  await expect(cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", { ...base, verbatim: "Ready." })).rejects.toMatchObject({ code: "relay_needs_source" });
  await expect(decide(false, "missing-run")).rejects.toMatchObject({ code: "outline_changed" });
  world.deps.env["BUNGO_RUN_ID"] = "worker";
  await expect(decide()).rejects.toMatchObject({ code: "host_only" });
  expect(readStoryOf(world, STORY).records).toEqual([]);
});

test("terminal decisions and verbatim files use the existing person validation", async () => {
  draftAgent(world); await draft();
  world.human.answers.push("Please move the example first.", "y");
  await cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", { run: outline().run_id, revise: true });
  await draft();
  const file = path.join(world.root, "reply.txt");
  fs.writeFileSync(file, "Now write this outline.\n");
  await cmdApprove(world.deps, world.root, STORY, "draft-outline-approved", { run: outline().run_id, relayedFrom: "test conversation", verbatimFile: file });
  expect((await draft()).exit).toBe(0);
});
