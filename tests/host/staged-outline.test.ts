import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { cmdRun, cmdStory } from "../../src/host/commands.ts";
import {
  advance,
  dispatchAndCollect,
  makeWorld,
  promptOf,
  recordSetupGoal,
  SETUP_GOAL_ANSWERS,
  STORY,
  type World,
} from "../helpers.ts";

// What the person attaches here is invented for the test.
const NOTE = "Open on the empty desk at six; the habit is one line written the night before.\n";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
});
afterEach(() => world.cleanup());

function attach(name: string, text: string, kind: string): void {
  const dir = path.join(world.root, "..", "attach");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), text);
  cmdStory({ ...world.deps, cwd: dir }, world.root, "add-material", {
    story: STORY,
    material: [name],
    kind,
  });
}

interface Packet {
  goal: { id: string; answers: Record<string, string> } | null;
  material?: { input: string; kind: string }[];
  inputs: { name: string }[];
}

describe("the staged outline is written from the story's goal and material (D-60, PR #34)", () => {
  test("the outline writer and its reviewer are given the goal and every material file with its kind", async () => {
    attach("my-notes.md", NOTE, "direction");
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "outline");
    const dry = await cmdRun(world.deps, world.root, "outline", STORY, { with: [], dryRun: true });
    const packet = dry.data["packet"] as Packet;
    // The story has no copy goal of its own: the project's default goal is the one it is written for.
    expect(packet.goal?.answers["audience"]).toBe(SETUP_GOAL_ANSWERS[2]);
    expect(packet.material).toEqual([{ input: "material/my-notes.md", kind: "direction" }]);
    expect(packet.inputs.map((i) => i.name)).toEqual(
      expect.arrayContaining(["goal", "material/my-notes.md"]),
    );

    const started = await cmdRun(world.deps, world.root, "outline", STORY, {
      with: [],
      dryRun: false,
    });
    const prompt = promptOf(world, started.data["run_id"] as string);
    expect(prompt).toContain("## Material");
    expect(prompt).toContain("- direction: input `material/my-notes.md`");
    expect(prompt).toContain("This is what the story is written from, as the person attached it.");
    expect(prompt).toContain("## The goal, in the person's own words");
    expect(prompt).toContain(
      "Write the angle and a descriptive outline from the goal, the topic, the attached material and any adopted research.",
    );
  });

  test("an earlier draft is told apart: never a thing to start from, and the reviewer gets its own words", async () => {
    attach("my-notes.md", NOTE, "notes");
    attach("old-version.md", "An older take that opened on advice.\n", "prior-draft");
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "outline");
    const writerPrompt = promptOf(world, await dispatchAndCollect(world));
    const listed = writerPrompt.slice(
      writerPrompt.indexOf("## Material"),
      writerPrompt.indexOf("This is what the story is written from"),
    );
    expect(listed).toContain("- notes: input `material/my-notes.md`");
    expect(listed).not.toContain("prior-draft");
    expect(writerPrompt).toContain("## An earlier draft of this piece");
    expect(writerPrompt).toContain("- prior-draft: input `material/old-version.md`");
    expect(writerPrompt).toContain("Do not copy its wording, its structure or its order of points");

    await advance(
      world,
      (s) => s.kind === "dispatch" && s.stage === "outline" && s.role === "reviewer",
    );
    const reviewerPrompt = promptOf(world, await dispatchAndCollect(world));
    expect(reviewerPrompt).toContain("The writer was told to work from it and from the goal");
    expect(reviewerPrompt).not.toContain(
      "when it already holds a script or an outline, start from that",
    );
    expect(reviewerPrompt).toContain("## An earlier draft of this piece");
    expect(reviewerPrompt).toContain(
      "Judge the outline against the goal and the material, not against this draft.",
    );
    expect(reviewerPrompt).not.toContain("Do not copy its wording");
  });

  test("a base draft is the outline's start, told in words for the outline: no variants, no brief, no gap rule", async () => {
    attach("my-notes.md", NOTE, "notes");
    attach("the-version-to-rework.md", "A version that opened on the desk at six.\n", "base-draft");
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "outline");
    const writerPrompt = promptOf(world, await dispatchAndCollect(world));
    expect(writerPrompt).toContain("## The base draft of this piece");
    expect(writerPrompt).toContain("- base-draft: input `material/the-version-to-rework.md`");
    expect(writerPrompt).toContain(
      "Outline from it: keep its parts and their order where the person did not ask for a change",
    );
    const section = writerPrompt.slice(writerPrompt.indexOf("## The base draft of this piece"));
    const own = section.slice(0, section.indexOf("\n## ", 5));
    expect(own).not.toContain("variants");
    expect(own).not.toContain("the brief");
    expect(own).not.toContain("Hard rules");

    await advance(
      world,
      (s) => s.kind === "dispatch" && s.stage === "outline" && s.role === "reviewer",
    );
    const reviewerPrompt = promptOf(world, await dispatchAndCollect(world));
    expect(reviewerPrompt).toContain(
      "The writer was told to start from it and keep what the person did not ask to change.",
    );
    expect(reviewerPrompt).not.toContain("Outline from it:");
  });

  test("a stage that does not write from the story is not given its material", async () => {
    attach("my-notes.md", NOTE, "notes");
    const topic = await cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: true });
    expect((topic.data["packet"] as Packet).material).toBeUndefined();
  });
});
