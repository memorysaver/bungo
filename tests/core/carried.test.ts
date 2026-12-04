import { describe, expect, test } from "vite-plus/test";
import { stagedStoryInputs } from "../../src/core/model.ts";
import { checkCarried } from "../../src/core/packet.ts";

const outline = { storyId: "s1", stage: "outline" as const, role: "writer" as const };

describe("what a staged packet carries of the story is checked before dispatch (D-29)", () => {
  test("only the outline stage is given the story's goal and material; every other stage keeps its 0.10.0 packet", () => {
    expect(stagedStoryInputs("outline")).toEqual({ goal: true, material: true });
    for (const stage of ["topic", "copy", "script", "social", "ready"] as const)
      expect(stagedStoryInputs(stage)).toEqual({ goal: false, material: false });
  });

  test("an outline packet that would carry neither the goal nor any material the story has is refused", () => {
    const out = checkCarried({
      ...outline,
      story: { goal: "story", material: ["a"] },
      packet: { goal: false, material: [] },
    });
    expect(out.refuse).toContain("would carry neither the goal nor the material of story s1");
    expect(out.refuse).toContain("which has a goal and 1 material file(s)");
    expect(out.refuse).toContain("a fault in bungo");
    const onlyMaterial = checkCarried({
      ...outline,
      story: { goal: null, material: ["a"] },
      packet: { goal: false, material: [] },
    });
    expect(onlyMaterial.refuse).toContain("which has 1 material file(s)");
  });

  test("an outline packet that carries part of it is warned about, by digest", () => {
    const noGoal = checkCarried({
      ...outline,
      story: { goal: "story", material: ["a"] },
      packet: { goal: false, material: ["a"] },
    });
    expect(noGoal.refuse).toBeNull();
    expect(noGoal.warnings).toEqual([
      "The packet for the writer of stage outline does not carry the goal story s1 has.",
    ]);
    const someMaterial = checkCarried({
      ...outline,
      story: { goal: "story", material: ["a", "b"] },
      packet: { goal: true, material: ["a"] },
    });
    expect(someMaterial.refuse).toBeNull();
    expect(someMaterial.warnings).toEqual([
      "The packet for the writer of stage outline leaves out 1 material file(s) of story s1. The agent does not see them.",
    ]);
  });

  test("nothing to say when the outline carries everything the story has", () => {
    expect(
      checkCarried({
        ...outline,
        story: { goal: "story", material: ["a"] },
        packet: { goal: true, material: ["a"] },
      }),
    ).toEqual({ refuse: null, warnings: [] });
  });

  test("the cases a person meets: the project's default goal, no material, no goal", () => {
    const fallback = checkCarried({
      ...outline,
      story: { goal: "project-default", material: [] },
      packet: { goal: true, material: [] },
    });
    expect(fallback.refuse).toBeNull();
    expect(fallback.warnings.join("\n")).toContain(
      "is given the project's default goal, as bungo draft is",
    );
    expect(fallback.warnings.join("\n")).toContain("works from the goal and the topic alone");
    const none = checkCarried({
      ...outline,
      story: { goal: null, material: [] },
      packet: { goal: false, material: [] },
    });
    expect(none.refuse).toBeNull();
    expect(none.warnings.join("\n")).toContain("Story s1 has no goal");
  });

  test("another stage is never refused; it is warned that it does not carry what the story has", () => {
    const copy = checkCarried({
      storyId: "s1",
      stage: "copy",
      role: "writer",
      story: { goal: "story", material: ["a", "b"] },
      packet: { goal: true, material: [] },
    });
    expect(copy.refuse).toBeNull();
    expect(copy.warnings).toEqual([
      "The packet for the writer of stage copy does not carry the story's material (2 file(s)): on the staged path only the outline is given them. bungo draft --story s1 is what writes from the goal and the material.",
    ]);
    const topic = checkCarried({
      storyId: "s1",
      stage: "topic",
      role: "researcher",
      story: { goal: "project-default", material: [] },
      packet: { goal: false, material: [] },
    });
    expect(topic.warnings.join("\n")).toContain("does not carry the story's goal");
    const bare = checkCarried({
      storyId: "s1",
      stage: "script",
      role: "writer",
      story: { goal: null, material: [] },
      packet: { goal: false, material: [] },
    });
    expect(bare).toEqual({ refuse: null, warnings: [] });
  });
});
