/**
 * The check of a staged packet is not a check of the packet against itself
 * (D-29): with the model wrongly marking the outline as carrying nothing of
 * the story, `bungo run outline` builds a packet without the goal and the
 * material, and the check, which reads the story apart from the builder,
 * refuses it before anything is dispatched.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import { cmdGoal, cmdRun, cmdStory } from "../../src/host/commands.ts";
import { editLayer, makeWorld, STORY, type World } from "../helpers.ts";

vi.mock("../../src/core/model.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../src/core/model.ts")>();
  return { ...real, stagedStoryInputs: () => ({ goal: false, material: false }) };
});

let world: World;
beforeEach(() => {
  world = makeWorld();
  editLayer(world, "shared.json", (layer) => {
    layer["modules"] = { research: false, outline: true };
  });
});
afterEach(() => world.cleanup());

test("an outline packet built without the goal and the material the story has is refused, exit 1, also as a dry run", async () => {
  await cmdGoal(world.deps, world.root, STORY, "copy", {
    relayedFrom: "the chat, 2026-12-05",
    answers: { audience: "a", desired_action: "b", takeaway: "c" },
  });
  const dir = path.join(world.root, "..", "attach");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "notes.md"), "Notes.\n");
  cmdStory({ ...world.deps, cwd: dir }, world.root, "add-material", {
    story: STORY,
    material: ["notes.md"],
  });
  for (const dryRun of [true, false]) {
    let error: unknown = null;
    try {
      await cmdRun(world.deps, world.root, "outline", STORY, { with: [], dryRun });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(BungoError);
    const refused = error as BungoError;
    expect(`${refused.code}/${refused.exit}`).toBe("packet_empty/1");
    expect(refused.message).toContain(
      "would carry neither the goal nor the material of story demo-story, which has a goal and 1 material file(s)",
    );
    expect(refused.message).toContain("a fault in bungo");
  }
  // Nothing was started.
  expect(world.hc.terminals).toEqual([]);
});
