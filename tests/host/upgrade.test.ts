/**
 * An outline a bungo made before D-29 bound it to the story's goal and
 * material (0.10.0), held and never adopted, is stale once the goal is on
 * record, and `next` and `adopt` say why in their text. The earlier bungo is
 * played by switching the outline's story inputs off while the run is made.
 */
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import { BOUND_LATER } from "../../src/core/next.ts";
import { cmdAdopt, cmdCollect, cmdGoal, cmdNext, cmdRun } from "../../src/host/commands.ts";
import { editLayer, makeWorld, playAgent, readStory, STORY, type World } from "../helpers.ts";

const earlier = vi.hoisted(() => ({ unbound: false }));
vi.mock("../../src/core/model.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../src/core/model.ts")>();
  return {
    ...real,
    stagedStoryInputs: (stage: Parameters<typeof real.stagedStoryInputs>[0]) =>
      earlier.unbound ? { goal: false, material: false } : real.stagedStoryInputs(stage),
  };
});

let world: World;
beforeEach(() => {
  world = makeWorld();
  editLayer(world, "shared.json", (layer) => {
    layer["modules"] = { research: false, outline: true };
  });
});
afterEach(() => {
  earlier.unbound = false;
  world.cleanup();
});

test("a held 0.10.0 outline is stale once the goal is recorded, and next and adopt say it was made before the binding", async () => {
  // The earlier bungo: no goal asked first, an outline packet with nothing of the story.
  earlier.unbound = true;
  const started = await cmdRun(world.deps, world.root, "outline", STORY, {
    with: [],
    dryRun: false,
  });
  const runId = started.data["run_id"] as string;
  playAgent(world, runId);
  world.hc.finishAll();
  await cmdCollect(world.deps, world.root, runId, { offline: false });
  earlier.unbound = false;

  await cmdGoal(world.deps, world.root, STORY, "copy", {
    relayedFrom: "the chat, 2026-12-05",
    answers: { audience: "a", desired_action: "b", takeaway: "c" },
  });
  const next = cmdNext(world.deps, world.root, STORY);
  expect(next.data["next_action"]).toMatchObject({
    kind: "dispatch",
    stage: "outline",
    role: "writer",
    reason: "inputs_changed",
    note: BOUND_LATER,
  });
  expect(next.text.join("\n")).toContain(
    `Staged path, once there is a draft round: the writer for stage outline. ${BOUND_LATER}`,
  );

  let refused: unknown = null;
  try {
    cmdAdopt(world.deps, world.root, runId, readStory(world).revision);
  } catch (error) {
    refused = error;
  }
  expect(refused).toBeInstanceOf(BungoError);
  expect(`${(refused as BungoError).code}/${(refused as BungoError).exit}`).toBe("stale_run/4");
  expect((refused as BungoError).message).toContain(
    "this run was made before bungo gave the outline the story's goal and material and bound it to them (D-29)",
  );
});
