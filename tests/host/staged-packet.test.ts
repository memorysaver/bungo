/**
 * What the staged outline is given of the story itself (D-29): the goal the
 * draft loop would use and all of the story's material, bound into the
 * outline's inputs; other stages keep their 0.10.0 packets and are warned
 * about; the goal comes before the outline; and `next` offers no staged run
 * before the first draft round.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import { OUTLINE_TASK, outlineTask } from "../../src/core/model.ts";
import type { WorkPacket } from "../../src/core/packet.ts";
import {
  cmdAdopt,
  cmdCollect,
  cmdDraft,
  cmdGoal,
  cmdNext,
  cmdRun,
  cmdStory,
  type CommandResult,
} from "../../src/host/commands.ts";
import {
  advance,
  draftAgent,
  editLayer,
  makeWorld,
  nextStep,
  packetOf,
  playAgent,
  promptOf,
  QUICK,
  readStory,
  readStoryOf,
  recordSetupGoal,
  STORY,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(() => {
  world = makeWorld();
});
afterEach(() => world.cleanup());

const CHAT = "the chat with the owner, 2026-12-04";
const ANSWERS = {
  audience: "People who run a small product alone",
  desired_action: "Try owning one whole loop for a week",
  takeaway: "One owner ships faster than a handoff chain",
};
const DIRECTION = "Keep it plain. No hype, and say what we tried that failed.";

async function failure(fn: () => unknown): Promise<BungoError | null> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  return null;
}

async function code(fn: () => unknown): Promise<string> {
  const error = await failure(fn);
  return error ? `${error.code}/${error.exit}` : "no error";
}

/** Research off for every story, so the demo story's staged path starts at the outline. */
function researchOff(): void {
  editLayer(world, "shared.json", (layer) => {
    layer["modules"] = { research: false, outline: true };
  });
}

function attach(story: string, name: string, text: string, kind?: string): CommandResult {
  const dir = path.join(world.root, "..", "attach");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), text);
  return cmdStory({ ...world.deps, cwd: dir }, world.root, "add-material", {
    story,
    material: [name],
    ...(kind !== undefined ? { kind } : {}),
  });
}

const relayGoal = (story: string, answers = ANSWERS): Promise<CommandResult> =>
  cmdGoal(world.deps, world.root, story, "copy", { relayedFrom: CHAT, answers });

async function dryRun(
  stage: string,
  story = STORY,
  role?: string,
): Promise<{ packet: WorkPacket; result: CommandResult }> {
  const result = await cmdRun(world.deps, world.root, stage, story, {
    with: [],
    dryRun: true,
    ...(role !== undefined ? { role } : {}),
  });
  return { packet: result.data["packet"] as WorkPacket, result };
}

/** Start a role of the demo story (fake hc) and return the prompt the host wrote for it. */
async function promptFor(stage: string, role?: string): Promise<string> {
  const started = await cmdRun(world.deps, world.root, stage, STORY, {
    with: [],
    dryRun: false,
    ...(role !== undefined ? { role } : {}),
  });
  return promptOf(world, started.data["run_id"] as string);
}

/** Dispatch the next role of the demo story, let the agent answer, collect. */
async function runAndCollect(): Promise<{ runId: string; collected: CommandResult }> {
  const step = nextStep(world);
  if (step.kind !== "dispatch") throw new Error(`expected a dispatch, got ${step.kind}`);
  const started = await cmdRun(world.deps, world.root, step.stage, STORY, {
    with: [],
    dryRun: false,
  });
  const runId = started.data["run_id"] as string;
  playAgent(world, runId);
  world.hc.finishAll();
  const collected = await cmdCollect(world.deps, world.root, runId, { offline: false });
  return { runId, collected };
}

const warningsOf = (result: CommandResult): string =>
  (result.data["warnings"] as string[]).join("\n");

describe("the staged outline packet carries the story's goal, material and topic", () => {
  beforeEach(researchOff);

  test("goal (read-only, from the copy stage), every material file with its kind, the topic, and the draft loop's outline task", async () => {
    await relayGoal(STORY);
    attach(STORY, "notes.md", "What we learned shipping alone.\n");
    attach(STORY, "owner-words.md", `${DIRECTION}\n`, "direction");
    const { packet, result } = await dryRun("outline", STORY, "writer");
    expect(packet.stage).toBe("outline");
    expect(packet.role).toBe("writer");
    expect(packet.goal?.answers).toEqual(ANSWERS);
    expect(packet.goal_stage).toBe("copy");
    expect(packet.topic).toBe("Why small products ship faster when one person owns the whole loop");
    expect(packet.material).toEqual([
      { input: "material/notes.md", kind: "material" },
      { input: "material/owner-words.md", kind: "direction" },
    ]);
    expect(packet.inputs.map((i) => i.name)).toEqual([
      "material/notes.md",
      "material/owner-words.md",
      "goal",
    ]);
    // No research was adopted: the task is the draft loop's outline task.
    expect(packet.task).toBe(OUTLINE_TASK);
    expect(packet.task).not.toContain("adopted research");
    // A goal of its own and material: no warning about either.
    expect(warningsOf(result)).not.toContain("goal");
    expect(warningsOf(result)).not.toContain("material");
  });

  test("the writer's prompt labels the goal as the piece's own and marks a direction file as the person's words", async () => {
    await relayGoal(STORY);
    attach(STORY, "owner-words.md", `${DIRECTION}\n`, "direction");
    const started = await cmdRun(world.deps, world.root, "outline", STORY, {
      with: [],
      dryRun: false,
    });
    const runId = started.data["run_id"] as string;
    const prompt = promptOf(world, runId);
    expect(prompt).toContain("## The goal, in the person's own words");
    expect(prompt).toContain("recorded for the copy stage");
    expect(prompt).toContain("read-only");
    expect(prompt).toContain(
      "- direction: input `material/owner-words.md`: the person's own words about this piece",
    );
    expect(prompt).toContain("Use it directly");
    expect(prompt).toContain("## Topic");
    const packet = packetOf(world, runId) as unknown as WorkPacket;
    const input = packet.inputs.find((i) => i.name === "material/owner-words.md");
    expect(input?.sha256).toBe((readStoryOf(world, STORY).material ?? [])[0]?.["sha256"]);
  });

  test("the outline reviewer is given what the writer was given, and its prompt says so", async () => {
    await relayGoal(STORY);
    attach(STORY, "notes.md", "What we learned shipping alone.\n");
    await runAndCollect();
    expect(nextStep(world)).toMatchObject({ kind: "dispatch", stage: "outline", role: "reviewer" });
    const { packet } = await dryRun("outline", STORY, "reviewer");
    expect(packet.goal?.answers).toEqual(ANSWERS);
    expect(packet.material).toEqual([{ input: "material/notes.md", kind: "material" }]);
    const names = packet.inputs.map((i) => i.name);
    expect(names).toContain("goal");
    expect(names).toContain("material/notes.md");
    expect(names.some((n) => n.startsWith("outline/writer/"))).toBe(true);
    const prompt = await promptFor("outline", "reviewer");
    expect(prompt).toContain("This is what the writer was given; you have the same files.");
    expect(prompt).not.toContain("Use it directly");
  });

  test("with adopted topic research the task says to build on it, and only then", () => {
    expect(outlineTask({ goal: true, research: false })).toBe(OUTLINE_TASK);
    expect(outlineTask({ goal: true, research: true })).toContain("adopted research");
    expect(outlineTask({ goal: false, research: false })).not.toContain("adopted research");
    expect(outlineTask({ goal: false, research: false })).toContain("No goal is recorded");
  });

  test("without material the writer works from the goal and the topic, and is warned so", async () => {
    await relayGoal(STORY);
    const { result } = await dryRun("outline");
    expect(warningsOf(result)).toContain(
      "has no material, so the writer of stage outline works from the goal and the topic alone",
    );
    const writer = await promptFor("outline");
    expect(writer).toContain("None is attached to this story: work from the goal and the topic");
    expect(writer).not.toContain("Use it directly");
  });

  test("a reviewer's prompt without material says the writer was given the goal and the topic only", async () => {
    await relayGoal(STORY);
    await runAndCollect();
    const prompt = await promptFor("outline", "reviewer");
    expect(prompt).toContain(
      "None is attached to this story: the writer was given the goal and the topic only.",
    );
  });

  test("a base draft in a staged outline gets staged wording, not the draft loop's variants or brief", async () => {
    await relayGoal(STORY);
    attach(STORY, "old-version.md", "The piece as it was.\n", "base-draft");
    const writer = await promptFor("outline");
    expect(writer).toContain("## The base draft of this piece");
    expect(writer).toContain("Outline the rewrite: keep its parts where nobody asked for a change");
    expect(writer).not.toContain("variant");
    expect(writer).not.toContain("the brief");
    // Only a base draft: no subject material, so no "use it directly" line.
    expect(writer).not.toContain("Use it directly");
  });

  test("material a story's own layer names is in the outline packet, as the draft loop has it, also in a dry run", async () => {
    await relayGoal(STORY);
    fs.writeFileSync(path.join(world.root, "notes", "demo-notes.md"), "Notes the layer names.\n");
    fs.writeFileSync(
      path.join(world.root, "story-rules", "layers", "story", `${STORY}.json`),
      JSON.stringify({
        schema: "bungo-layer/v1",
        layer: "story",
        id: STORY,
        material: [{ path: "notes/demo-notes.md", kind: "notes" }],
      }),
    );
    const { packet, result } = await dryRun("outline");
    expect(packet.material).toEqual([{ input: "material/demo-notes.md", kind: "notes" }]);
    expect(packet.inputs.map((i) => i.name)).toContain("material/demo-notes.md");
    expect(warningsOf(result)).not.toContain("leaves out");
    expect(warningsOf(result)).not.toContain("has no material");
  });

  test("the project's default goal stands in when the story has none, labelled as such", async () => {
    await recordSetupGoal(world);
    const { packet, result } = await dryRun("outline");
    expect(packet.goal?.id).toBe("setup-default-goal");
    expect(packet.goal_stage).toBe("copy");
    expect(warningsOf(result)).toContain("is given the project's default goal, as bungo draft is");
    const prompt = await promptFor("outline");
    expect(prompt).toContain("## The project's default goal, in the person's own words");
    expect(prompt).toContain("This story has no goal of its own");
  });

  test("with no goal at all the outline is not written: the goal comes first, still recorded for copy", async () => {
    expect(nextStep(world)).toMatchObject({
      kind: "human",
      stage: "copy",
      record: "goal",
      gate: "goal-confirmed",
    });
    expect(
      await code(() =>
        cmdRun(world.deps, world.root, "outline", STORY, { with: [], dryRun: true }),
      ),
    ).toBe("not_next/3");
    await relayGoal(STORY);
    expect(nextStep(world)).toMatchObject({
      kind: "dispatch",
      stage: "outline",
      role: "writer",
      reason: "first",
    });
    expect(readStory(world).records.filter((r) => r["type"] === "goal")).toMatchObject([
      { stage: "copy" },
    ]);
  });

  test("bungo goal --stage outline is still refused, and says the goal belongs to copy and reaches the outline", async () => {
    world.human.interactive = false;
    const error = await failure(() =>
      cmdGoal(world.deps, world.root, STORY, "outline", { relayedFrom: CHAT, answers: ANSWERS }),
    );
    expect(error?.code).toBe("no_goal_gate");
    expect(error?.message).toContain("it belongs to the copy stage");
    expect(error?.message).toContain("also given to the outline stage's writer and reviewer");
    expect(readStory(world).records).toEqual([]);
  });
});

describe("a held outline made from other material or another goal is not current", () => {
  beforeEach(researchOff);

  test("adding material after the outline writer ran: its held run is stale, not adopted, and the writer runs again", async () => {
    await relayGoal(STORY);
    const { runId } = await runAndCollect();
    expect(nextStep(world)).toMatchObject({ kind: "dispatch", stage: "outline", role: "reviewer" });
    attach(STORY, "late-notes.md", "Something the person found later.\n");
    expect(nextStep(world)).toMatchObject({
      kind: "dispatch",
      stage: "outline",
      role: "writer",
      reason: "inputs_changed",
    });
    expect(
      await code(() => cmdAdopt(world.deps, world.root, runId, readStory(world).revision)),
    ).toBe("stale_run/4");
    const { packet } = await dryRun("outline", STORY, "writer");
    expect(packet.material).toEqual([{ input: "material/late-notes.md", kind: "material" }]);
  });

  test("changing the goal's answers after the outline writer ran makes its held run stale; the same answers again change nothing", async () => {
    await relayGoal(STORY);
    const { runId } = await runAndCollect();
    await relayGoal(STORY);
    expect(nextStep(world)).toMatchObject({ kind: "dispatch", stage: "outline", role: "reviewer" });
    await relayGoal(STORY, { ...ANSWERS, takeaway: "A different takeaway" });
    expect(nextStep(world)).toMatchObject({
      kind: "dispatch",
      stage: "outline",
      role: "writer",
      reason: "inputs_changed",
    });
    expect(
      await code(() => cmdAdopt(world.deps, world.root, runId, readStory(world).revision)),
    ).toBe("stale_run/4");
  });

  test("an adopted outline goes stale when material is added, and the stage is open again", async () => {
    await relayGoal(STORY);
    await advance(world, (s) => s.kind === "human" && s.stage === "outline");
    attach(STORY, "late-notes.md", "Something the person found later.\n");
    expect(nextStep(world)).toMatchObject({ kind: "dispatch", stage: "outline", role: "writer" });
  });
});

describe("the other stages keep their 0.10.0 packets and are warned about", () => {
  test("the copy stage carries its gate's goal and no material, and says bungo draft is what carries it", async () => {
    await relayGoal(QUICK);
    const { packet, result } = await dryRun("copy", QUICK);
    expect(packet.goal?.answers).toEqual(ANSWERS);
    expect(packet.goal_stage).toBeUndefined();
    expect(packet.material).toBeUndefined();
    expect(packet.inputs.some((i) => i.name.startsWith("material/"))).toBe(false);
    expect(warningsOf(result)).toContain(
      "does not carry the story's material (1 file(s)): on the staged path only the outline is given them. bungo draft --story quick-story is what writes from the goal and the material.",
    );
  });

  test("the topic researcher gets neither the goal nor the material, and is warned about both", async () => {
    attach(STORY, "notes.md", "Notes.\n");
    await relayGoal(STORY);
    const { packet, result } = await dryRun("topic");
    expect(packet.goal).toBeNull();
    expect(packet.material).toBeUndefined();
    expect(packet.inputs).toEqual([]);
    expect(warningsOf(result)).toContain(
      "does not carry the story's goal or its material (1 file(s))",
    );
  });

  test("adopted and approved topic work stays valid when material is added afterwards", async () => {
    await relayGoal(STORY);
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "outline");
    attach(STORY, "late-notes.md", "Something the person found later.\n");
    expect(nextStep(world)).toMatchObject({ kind: "dispatch", stage: "outline", role: "writer" });
    const next = cmdNext(world.deps, world.root, STORY);
    const topic = (next.data["stages"] as { stage: string; complete: boolean }[]).find(
      (s) => s.stage === "topic",
    );
    expect(topic?.complete).toBe(true);
  });
});

describe("next does not offer the staged path before the first draft round", () => {
  test("before a round: the first line is bungo draft, no staged line starts with Next:, and next_action carries no command", async () => {
    researchOff();
    await relayGoal(STORY);
    const next = cmdNext(world.deps, world.root, STORY);
    expect(next.text[0]).toBe("Next: bungo draft --story demo-story");
    const text = next.text.join("\n");
    expect(text).not.toContain("Run: bungo run");
    const from = next.text.findIndex((l) => l.startsWith("Staged path (optional"));
    expect(next.text.slice(from).filter((l) => l.trim().startsWith("Next:"))).toEqual([]);
    expect(text).toContain(
      "Staged path, once there is a draft round: the writer for stage outline.",
    );
    expect(text).toContain("To work stage by stage, run bungo draft --story demo-story once");
    expect(next.data["staged_path"]).toEqual({
      offered: false,
      why: expect.stringContaining("bungo draft --story demo-story"),
      command: "bungo run outline --story demo-story --role writer",
    });
    const action = next.data["next_action"] as Record<string, unknown>;
    expect(action).toMatchObject({ kind: "dispatch", stage: "outline", role: "writer" });
    expect("command" in action).toBe(false);
    expect((next.data["draft"] as Record<string, unknown>)["command"]).toBe(
      "bungo draft --story demo-story",
    );
  });

  test("collect, adopt and a refused run say the same, in text and JSON", async () => {
    researchOff();
    await relayGoal(STORY);
    const { collected } = await runAndCollect();
    expect(collected.text.join("\n")).toContain(
      "Staged path, once there is a draft round: the reviewer for stage outline.",
    );
    expect(collected.text.join("\n")).not.toContain("Run: bungo run");
    expect(collected.data["staged_path"]).toMatchObject({ offered: false });
    expect("command" in (collected.data["next_action"] as object)).toBe(false);
    const review = await runAndCollect();
    const adopted = cmdAdopt(world.deps, world.root, review.runId, readStory(world).revision);
    expect(adopted.data["staged_path"]).toMatchObject({ offered: false });
    expect(adopted.text.join("\n")).toContain("Staged path, once there is a draft round:");
    expect(adopted.text.join("\n")).not.toMatch(/^Next:/m);
    const refused = await failure(() =>
      cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: true }),
    );
    expect(refused?.code).toBe("not_next");
    expect(refused?.message).toContain("Staged path, once there is a draft round:");
    expect(refused?.details).toMatchObject({ staged_path: { offered: false } });
  });

  test("before a round no staged step carries its command in JSON, a wait, an adoption or an approval neither; the goal's step keeps its own", async () => {
    // The goal's step: bungo draft needs the goal too, so its command stays.
    researchOff();
    const goalFirst = cmdNext(world.deps, world.root, STORY);
    expect(goalFirst.data["next_action"]).toMatchObject({
      kind: "human",
      record: "goal",
      command: "bungo goal --story demo-story --stage copy",
    });
    expect("command" in (goalFirst.data["staged_path"] as object)).toBe(false);
    expect(goalFirst.text.join("\n")).toContain(
      "The person gives it with bungo goal --story demo-story, at a terminal or relayed word for word",
    );
    await relayGoal(STORY);
    // A wait: the writer's run is in flight.
    const started = await cmdRun(world.deps, world.root, "outline", STORY, {
      with: [],
      dryRun: false,
    });
    const runId = started.data["run_id"] as string;
    const waiting = cmdNext(world.deps, world.root, STORY);
    expect(waiting.data["next_action"]).toMatchObject({ kind: "wait", run_id: runId });
    expect("command" in (waiting.data["next_action"] as object)).toBe(false);
    expect(waiting.data["staged_path"]).toMatchObject({
      offered: false,
      command: `bungo collect --run ${runId}`,
    });
    playAgent(world, runId);
    world.hc.finishAll();
    await cmdCollect(world.deps, world.root, runId, { offline: false });
    // An adoption.
    const adopt = await advance(world, (s) => s.kind === "adopt");
    expect("command" in (adopt as object)).toBe(false);
    expect(cmdNext(world.deps, world.root, STORY).data["staged_path"]).toMatchObject({
      command: expect.stringMatching(/^bungo adopt --run /),
    });
    // An approval, and the stages' own steps: no staged command anywhere but staged_path.
    await advance(world, (s) => s.kind === "human" && s.record === "approval");
    const approval = cmdNext(world.deps, world.root, STORY);
    expect(approval.data["next_action"]).toMatchObject({
      kind: "human",
      record: "approval",
      gate: "outline-approved",
    });
    expect("command" in (approval.data["next_action"] as object)).toBe(false);
    expect(approval.data["staged_path"]).toMatchObject({
      command: "bungo approve --story demo-story --gate outline-approved",
    });
    for (const stage of approval.data["stages"] as { step?: Record<string, unknown> }[])
      if (stage.step) expect("command" in stage.step).toBe(false);
  });

  test("a staged run started before a round says so in its warnings, also as a dry run", async () => {
    researchOff();
    await relayGoal(STORY);
    const { result } = await dryRun("outline");
    expect(warningsOf(result)).toContain("`bungo next` does not offer it before the first round");
  });

  test("after a round: the staged step is offered with its Run line and its command", async () => {
    await recordSetupGoal(world);
    await relayGoal(QUICK);
    draftAgent(world);
    expect((await cmdDraft(world.deps, world.root, QUICK, { dryRun: false })).exit).toBe(0);
    const next = cmdNext(world.deps, world.root, QUICK);
    expect(next.data["staged_path"]).toEqual({ offered: true, why: null });
    expect(next.data["next_action"]).toMatchObject({
      command: "bungo run copy --story quick-story --role researcher",
    });
    expect(next.text[0]).toContain("Story quick-story");
    expect(next.text.join("\n")).toContain("Run: bungo run copy --story quick-story");
  });
});
