import { describe, expect, test } from "vite-plus/test";
import { stagedStoryInputs } from "../../src/core/model.ts";
import { checkCarried } from "../../src/core/packet.ts";

const base = {
  storyId: "s1",
  stage: "outline" as const,
  role: "writer" as const,
  carries: { goal: true, material: true },
};

describe("what a staged packet carries of the story is checked before dispatch (D-29)", () => {
  test("the topic stage carries material and no goal; from the outline on, both", () => {
    expect(stagedStoryInputs("topic")).toEqual({ goal: false, material: true });
    expect(stagedStoryInputs("outline")).toEqual({ goal: true, material: true });
    expect(stagedStoryInputs("copy")).toEqual({ goal: true, material: true });
    expect(stagedStoryInputs("social")).toEqual({ goal: true, material: true });
  });

  test("refused when the story has a goal or material and the packet would carry neither", () => {
    const out = checkCarried({
      ...base,
      story: { goal: true, defaultGoal: false, material: ["material/a.md"] },
      packet: { goal: false, material: [] },
    });
    expect(out.refuse).toContain("would carry neither the goal nor the material of story s1");
    expect(out.refuse).toContain("bungo draft --story s1");
    const onlyMaterial = checkCarried({
      ...base,
      stage: "topic",
      carries: { goal: false, material: true },
      story: { goal: true, defaultGoal: false, material: ["material/a.md"] },
      packet: { goal: false, material: [] },
    });
    expect(onlyMaterial.refuse).toContain("which has 1 material file(s)");
  });

  test("warned when it carries part of it", () => {
    const noGoal = checkCarried({
      ...base,
      story: { goal: true, defaultGoal: false, material: ["material/a.md"] },
      packet: { goal: false, material: ["material/a.md"] },
    });
    expect(noGoal.refuse).toBeNull();
    expect(noGoal.warnings.join("\n")).toContain("does not carry the goal");
    const someMaterial = checkCarried({
      ...base,
      story: { goal: true, defaultGoal: false, material: ["material/a.md", "material/b.md"] },
      packet: { goal: true, material: ["material/a.md"] },
    });
    expect(someMaterial.refuse).toBeNull();
    expect(someMaterial.warnings).toEqual([
      "The packet for the writer of stage outline leaves out material of story s1: material/b.md. The agent does not see it.",
    ]);
  });

  test("nothing to say when it carries everything the story has", () => {
    expect(
      checkCarried({
        ...base,
        story: { goal: true, defaultGoal: false, material: ["material/a.md"] },
        packet: { goal: true, material: ["material/a.md"] },
      }),
    ).toEqual({ refuse: null, warnings: [] });
  });

  test("a stage that is given the goal, of a story with none, is warned about; before copy, that it goes stale later", () => {
    const outline = checkCarried({
      ...base,
      story: { goal: false, defaultGoal: true, material: [] },
      packet: { goal: false, material: [] },
    });
    const text = outline.warnings.join("\n");
    expect(text).toContain("Story s1 has no goal of its own");
    expect(text).toContain("Recording one later makes this work stale");
    expect(text).toContain("default goal is used by bungo draft, not by the staged path");
    expect(text).toContain("carries no goal and no material");
    const script = checkCarried({
      ...base,
      stage: "script",
      story: { goal: false, defaultGoal: false, material: ["material/a.md"] },
      packet: { goal: false, material: ["material/a.md"] },
    });
    expect(script.warnings.join("\n")).not.toContain("stale");
  });
});
