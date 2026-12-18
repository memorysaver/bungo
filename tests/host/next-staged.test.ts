import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdAccept,
  cmdDraft,
  cmdGoal,
  cmdNext,
  cmdRun,
  cmdStory,
} from "../../src/host/commands.ts";
import {
  draftAgent,
  editShared,
  GOAL_ANSWERS,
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

/** The draft loop needs copy.writer and copy.reviewer only; the staged copy stage also has a researcher and a recommender. */
function unrouteStagedCopy(): void {
  editShared(world, (layer) => {
    const routing = layer["routing"] as Record<string, unknown>;
    delete routing["researcher"];
    delete routing["recommender"];
  });
}

describe("next recommends what is actually possible", () => {
  test("an accepted story whose staged roles have no route is not sent to bungo run", async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("1", "Good.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
    unrouteStagedCopy();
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
    // An accepted piece has nothing to run.
    expect(next.data["recommended"]).toBeNull();
    // The staged step is still reported, as nothing to run.
    expect(next.data["next_action"]).toMatchObject({ runnable: false });
    // The staged goal gate is not set up, so it asks for nothing either.
    expect(out).not.toContain("a person has to answer (goal");
    expect(out).not.toContain(`bungo goal --story ${QUICK}`);
  });

  test("with the project's goal and no staged routes, next neither asks for a story goal nor recommends one", async () => {
    await recordSetupGoal(world);
    unrouteStagedCopy();
    const next = cmdNext(world.deps, world.root, QUICK);
    const out = text(next.text);
    expect(out).not.toContain("a person has to answer (goal");
    expect(out).not.toContain(`bungo goal --story ${QUICK}`);
    expect(next.data["recommended"]).toBe(`bungo draft --story ${QUICK}`);
    // The project's goal confirms the gate (D-102): the staged path stands at
    // its first role, which has no route, so there is still nothing to run.
    expect(next.data["next_action"]).toMatchObject({
      kind: "dispatch",
      role: "researcher",
      runnable: false,
    });
    expect(JSON.stringify(next.data["stages"])).toContain(
      '{"id":"goal-confirmed","source":"core","satisfied":true}',
    );
  });

  test("with the project's goal and a staged path that is set up, the project's goal confirms the staged goal gate (D-102)", async () => {
    await recordSetupGoal(world);
    const next = cmdNext(world.deps, world.root, QUICK);
    const out = text(next.text);
    expect(next.data["staged"]).toMatchObject({ set_up: true, stage: "copy" });
    expect(out).not.toContain("a person has to answer (goal-confirmed");
    expect(next.data["next_action"]).toMatchObject({ kind: "dispatch", role: "researcher" });
    expect((next.data["next_action"] as Record<string, unknown>)["runnable"]).toBeUndefined();
    // A goal of the piece's own takes its place, and what was built on the other is stale.
    world.human.answers.push(...GOAL_ANSWERS);
    await cmdGoal(world.deps, world.root, QUICK, "copy");
    expect(cmdNext(world.deps, world.root, QUICK).data["next_action"]).toMatchObject({
      kind: "dispatch",
      role: "researcher",
    });
    // The draft loop has the project's goal, so what next recommends is a round.
    expect(next.data["recommended"]).toBe(`bungo draft --story ${QUICK}`);
  });

  test("a staged run already in flight is still waited for when a later role of its stage has no route", async () => {
    world.human.answers.push(...GOAL_ANSWERS);
    await cmdGoal(world.deps, world.root, QUICK, "copy");
    expect(cmdNext(world.deps, world.root, QUICK).data["next_action"]).toMatchObject({
      kind: "dispatch",
      role: "researcher",
    });
    const run = await cmdRun(world.deps, world.root, "copy", QUICK, { with: [], dryRun: false });
    const runId = run.data["run_id"] as string;
    // The recommender comes later in the copy stage; its route goes away.
    editShared(world, (layer) => {
      delete (layer["routing"] as Record<string, unknown>)["recommender"];
    });
    const next = cmdNext(world.deps, world.root, QUICK);
    const step = next.data["next_action"] as Record<string, unknown>;
    expect(step).toMatchObject({ kind: "wait", run_id: runId });
    expect(step["runnable"]).toBeUndefined();
    expect(next.data["staged"]).toMatchObject({
      set_up: true,
      missing_routes: ["copy.recommender"],
    });
    const out = text(next.text);
    expect(out).toContain(String(step["command"]));
    expect(out).not.toContain("not set up for stage copy");
    // The missing route is still said, as a warning.
    expect(next.data["warnings"]).toEqual(
      expect.arrayContaining([expect.stringContaining('"copy.recommender"')]),
    );
  });

  test("without any goal, next asks for the project's first and names the piece's own as the other way (D-102)", () => {
    const next = cmdNext(world.deps, world.root, QUICK);
    const out = text(next.text);
    expect(out).toContain(`bungo goal --story ${QUICK}`);
    expect(out.indexOf("bungo setup goal")).toBeLessThan(
      out.indexOf(`bungo goal --story ${QUICK}`),
    );
    expect(next.data["recommended"]).toBe("bungo setup goal");
    expect(next.data["next_action"]).toMatchObject({
      kind: "human",
      gate: "goal-confirmed",
      command: "bungo setup goal",
      alternative: `bungo goal --story ${QUICK} --stage copy`,
    });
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
