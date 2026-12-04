/**
 * What the staged path's packets carry of the story itself (D-29): the goal
 * (recorded for the copy stage) and all of the story's material, bound into
 * each run's inputs; a packet that would carry none of it is not dispatched;
 * and `next` offers no staged run before the first draft round.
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

async function code(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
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

/** Dispatch the next role of the demo story, let the agent answer, collect; returns the run id. */
async function runAndCollect(): Promise<string> {
  const step = nextStep(world);
  if (step.kind !== "dispatch") throw new Error(`expected a dispatch, got ${step.kind}`);
  const started = await cmdRun(world.deps, world.root, step.stage, STORY, {
    with: [],
    dryRun: false,
  });
  const runId = started.data["run_id"] as string;
  playAgent(world, runId);
  world.hc.finishAll();
  await cmdCollect(world.deps, world.root, runId, { offline: false });
  return runId;
}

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
    expect(result.data["warnings"] as string[]).not.toContainEqual(
      expect.stringContaining("no goal"),
    );
  });

  test("the prompt labels the goal as the piece's own and marks a direction file as the person's words", async () => {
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
    expect(prompt).toContain("## Topic");
    // The packet lists the host's copy of the file with its digest.
    const packet = packetOf(world, runId) as unknown as WorkPacket;
    const input = packet.inputs.find((i) => i.name === "material/owner-words.md");
    const material = readStoryOf(world, STORY).material ?? [];
    expect(input?.sha256).toBe(material[0]?.["sha256"]);
  });

  test("the outline reviewer is given what the writer was given", async () => {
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
  });

  test("with adopted topic research the task says to build on it, and only then", () => {
    expect(outlineTask({ goal: true, research: false })).toBe(OUTLINE_TASK);
    expect(outlineTask({ goal: true, research: true })).toContain("adopted research");
    expect(outlineTask({ goal: false, research: false })).not.toContain("adopted research");
    expect(outlineTask({ goal: false, research: false })).toContain("No goal is recorded");
  });

  test("a story without a goal: the packet is dispatched with a loud warning, in text and JSON, and the task does not mention a goal it does not have", async () => {
    attach(STORY, "notes.md", "What we learned shipping alone.\n");
    const { packet, result } = await dryRun("outline");
    expect(packet.goal).toBeNull();
    expect(packet.task).toContain("No goal is recorded for this piece yet");
    const warnings = result.data["warnings"] as string[];
    const warning = warnings.find((w) => w.includes("has no goal of its own"));
    expect(warning).toContain("Recording one later makes this work stale");
    expect(warning).toContain("bungo goal --story demo-story");
    expect(result.text.join("\n")).toContain(`Warning: ${warning}`);
  });

  test("a story with nothing but a topic: warned that the packet carries no goal and no material", async () => {
    const { result } = await dryRun("outline");
    expect((result.data["warnings"] as string[]).join("\n")).toContain(
      "carries no goal and no material",
    );
  });

  test("a project default goal is named in the warning: the staged path does not use it", async () => {
    await recordSetupGoal(world);
    const { packet, result } = await dryRun("outline");
    expect(packet.goal).toBeNull();
    expect((result.data["warnings"] as string[]).join("\n")).toContain(
      "The project's default goal is used by bungo draft, not by the staged path.",
    );
  });

  test("bungo goal --stage outline is still refused, and says the goal belongs to copy and reaches the outline", async () => {
    world.human.interactive = false;
    const error = await cmdGoal(world.deps, world.root, STORY, "outline", {
      relayedFrom: CHAT,
      answers: ANSWERS,
    }).catch((e: unknown) => e as BungoError);
    expect(error).toBeInstanceOf(BungoError);
    expect((error as BungoError).code).toBe("no_goal_gate");
    expect((error as BungoError).message).toContain("it belongs to the copy stage");
    expect((error as BungoError).message).toContain(
      "also given to the outline stage's writer and reviewer",
    );
    expect(readStory(world).records).toEqual([]);
  });
});

describe("a held run made from other material or another goal is not current", () => {
  beforeEach(researchOff);

  test("adding material after the outline writer ran: its held run is stale, not adopted, and the writer runs again", async () => {
    await relayGoal(STORY);
    const held = await runAndCollect();
    expect(nextStep(world)).toMatchObject({ kind: "dispatch", stage: "outline", role: "reviewer" });
    attach(STORY, "late-notes.md", "Something the person found later.\n");
    expect(nextStep(world)).toMatchObject({
      kind: "dispatch",
      stage: "outline",
      role: "writer",
      reason: "inputs_changed",
    });
    expect(
      await code(() => cmdAdopt(world.deps, world.root, held, readStory(world).revision)),
    ).toBe("stale_run/4");
    const { packet } = await dryRun("outline", STORY, "writer");
    expect(packet.material).toEqual([{ input: "material/late-notes.md", kind: "material" }]);
  });

  test("changing the goal after the outline writer ran: its held run is stale", async () => {
    await relayGoal(STORY);
    const held = await runAndCollect();
    await relayGoal(STORY, { ...ANSWERS, takeaway: "A different takeaway" });
    expect(nextStep(world)).toMatchObject({
      kind: "dispatch",
      stage: "outline",
      role: "writer",
      reason: "inputs_changed",
    });
    expect(
      await code(() => cmdAdopt(world.deps, world.root, held, readStory(world).revision)),
    ).toBe("stale_run/4");
  });

  test("an adopted outline goes stale when material is added, and the stage is open again", async () => {
    await relayGoal(STORY);
    await advance(world, (s) => s.kind === "human" && s.stage === "outline");
    attach(STORY, "late-notes.md", "Something the person found later.\n");
    expect(nextStep(world)).toMatchObject({ kind: "dispatch", stage: "outline", role: "writer" });
  });

  test("adding the first material file changes what the outline run is bound to", async () => {
    await relayGoal(STORY);
    const before = (await dryRun("outline")).packet.inputs_sha256;
    attach(STORY, "notes.md", "Notes.\n");
    const after = (await dryRun("outline")).packet.inputs_sha256;
    expect(after).not.toBe(before);
  });
});

describe("every staged stage carries the material; the copy stage too", () => {
  test("the copy researcher and the topic researcher are given the story's material; topic gets no goal", async () => {
    await relayGoal(QUICK);
    attach(QUICK, "extra.md", "More about the subject.\n");
    const copy = await dryRun("copy", QUICK);
    expect(copy.packet.goal?.answers).toEqual(ANSWERS);
    expect(copy.packet.goal_stage).toBeUndefined();
    expect(copy.packet.material?.map((m) => m.input)).toContain("material/extra.md");
    attach(STORY, "notes.md", "Notes.\n");
    await relayGoal(STORY);
    const topic = await dryRun("topic");
    expect(topic.packet.goal).toBeNull();
    expect(topic.packet.material).toEqual([{ input: "material/notes.md", kind: "material" }]);
  });
});

describe("next does not offer the staged path before the first draft round", () => {
  test("before a round: the first line is bungo draft, no Run line, and the JSON says the staged path is not offered", async () => {
    researchOff();
    await relayGoal(STORY);
    const next = cmdNext(world.deps, world.root, STORY);
    expect(next.text[0]).toBe("Next: bungo draft --story demo-story");
    const text = next.text.join("\n");
    expect(text).not.toContain("Run: bungo run");
    expect(text).toContain("Not offered yet: the writer for stage outline");
    expect(next.data["staged_path"]).toEqual({
      offered: false,
      why: expect.stringContaining("bungo draft --story demo-story"),
    });
    // The shape is kept: next_action is still the staged step.
    expect(next.data["next_action"]).toMatchObject({
      kind: "dispatch",
      stage: "outline",
      role: "writer",
    });
    expect((next.data["draft"] as Record<string, unknown>)["command"]).toBe(
      "bungo draft --story demo-story",
    );
  });

  test("a staged run started before a round says so in its warnings, also as a dry run", async () => {
    researchOff();
    await relayGoal(STORY);
    const { result } = await dryRun("outline");
    expect((result.data["warnings"] as string[]).join("\n")).toContain(
      "`bungo next` does not offer it before the first round",
    );
  });

  test("after a round: the staged step is offered with its Run line", async () => {
    await recordSetupGoal(world);
    await relayGoal(QUICK);
    draftAgent(world);
    expect((await cmdDraft(world.deps, world.root, QUICK, { dryRun: false })).exit).toBe(0);
    const next = cmdNext(world.deps, world.root, QUICK);
    expect(next.data["staged_path"]).toEqual({ offered: true, why: null });
    expect(next.text[0]).toContain("Story quick-story");
    expect(next.text.join("\n")).toContain("Run: bungo run copy --story quick-story");
  });
});
