import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import { cmdAccept, cmdDraft, cmdNext, cmdStory } from "../../src/host/commands.ts";
import {
  draftAgent,
  editShared,
  makeWorld,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(() => {
  world = makeWorld();
});
afterEach(() => world.cleanup());

async function code(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

const text = (lines: readonly string[]): string => lines.join("\n");

describe("next recommends what is actually possible", () => {
  test("an accepted story whose staged roles have no route is not sent to bungo run", async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("1", "Good.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
    // The draft loop needs copy.writer and copy.reviewer only; the staged
    // copy stage also has a researcher and a recommender, routed nowhere here.
    editShared(world, (layer) => {
      const routing = layer["routing"] as Record<string, unknown>;
      delete routing["researcher"];
      delete routing["recommender"];
    });
    const next = cmdNext(world.deps, world.root, QUICK);
    expect(next.exit).toBe(0);
    const out = text(next.text);
    expect(out).not.toContain("bungo run copy");
    expect(out).toContain("not set up");
    expect(out).toContain("copy.researcher");
    expect(next.data["staged"]).toMatchObject({
      set_up: false,
      stage: "copy",
      missing_routes: expect.arrayContaining(["copy.researcher", "copy.recommender"]),
    });
    expect(String(next.data["recommended"])).not.toContain("bungo run");
    expect(next.data["recommended"]).toBe(`bungo feel --story ${QUICK}`);
  });

  test("with the project's goal on record, next does not ask for a story goal", async () => {
    await recordSetupGoal(world);
    const next = cmdNext(world.deps, world.root, QUICK);
    const out = text(next.text);
    expect(out).not.toContain("a person has to answer (goal");
    expect(out).not.toContain(`bungo goal --story ${QUICK}`);
    expect((next.data["next_action"] as { kind: string }).kind).not.toBe("human");
    // Every staged role is routed in this project, so the staged step is offered.
    expect(next.data["staged"]).toMatchObject({ set_up: true, stage: "copy" });
    expect(out).toContain(`bungo run copy --story ${QUICK} --role researcher`);
  });

  test("without any goal, next still asks for one", () => {
    const next = cmdNext(world.deps, world.root, QUICK);
    expect(text(next.text)).toContain(`bungo goal --story ${QUICK}`);
  });
});

describe("story add --series needs the series rules layer", () => {
  test("a series with no layer file is refused with exit 2 and the file to write; nothing is created", async () => {
    world.deps.cwd = world.root;
    expect(
      await code(() =>
        cmdStory(world.deps, world.root, "add", {
          story: "harbour-night",
          material: [],
          series: "harbour-nights",
        }),
      ),
    ).toBe("series_layer_missing/2");
    try {
      cmdStory(world.deps, world.root, "add", {
        story: "harbour-night",
        material: [],
        series: "harbour-nights",
      });
    } catch (error) {
      expect((error as Error).message).toContain("story-rules/layers/series/harbour-nights.json");
      expect((error as Error).message).toContain("bungo series");
    }
    expect(
      fs.existsSync(path.join(world.root, "story-ledger", "stories", "harbour-night.json")),
    ).toBe(false);
  });

  test("a series whose layer exists is attached", () => {
    const added = cmdStory(world.deps, world.root, "add", {
      story: "harbour-night",
      material: [],
      series: "daily-short",
    });
    expect(added.exit).toBe(0);
    expect(readStoryOf(world, "harbour-night")).toMatchObject({ series: "daily-short" });
  });
});
