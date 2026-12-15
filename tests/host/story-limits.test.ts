import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { sha256 } from "../../src/core/digest.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdDirection,
  cmdDraft,
  cmdFeel,
  cmdNext,
  cmdStory,
  cmdStoryLimits,
  type CommandResult,
  type StoryLimitsOptions,
} from "../../src/host/commands.ts";
import { RUN_ENV } from "../../src/host/human.ts";
import {
  draftAgent,
  editShared,
  makeWorld,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  type World,
} from "../helpers.ts";

// The person's words here are invented for the test.
const SAID = "Fine, give it one more round.";
const LEFT_IT = "You decide how many rounds it needs.";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
});
afterEach(() => world.cleanup());

const all = (result: CommandResult): string => result.text.join("\n");
const layerFile = (): string =>
  path.join(world.root, "story-rules", "layers", "story", `${QUICK}.json`);
const layer = (): Record<string, unknown> =>
  JSON.parse(fs.readFileSync(layerFile(), "utf8")) as Record<string, unknown>;
const limits = (options: StoryLimitsOptions): Promise<CommandResult> =>
  cmdStoryLimits(world.deps, world.root, QUICK, options);
const draft = (): Promise<CommandResult> =>
  cmdDraft(world.deps, world.root, QUICK, { dryRun: false });

async function failure(fn: () => Promise<unknown>): Promise<BungoError> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  throw new Error("expected the command to fail");
}

/** Say how the round reads and pick a direction, as a person at a terminal would. */
async function feel(words: string): Promise<CommandResult> {
  world.human.answers.push(words, "1", "y");
  return cmdFeel(world.deps, world.root, QUICK);
}

describe("bungo story limits: one more round for one story (D-60)", () => {
  test("at the cap the error names the exact command; it raises this story's cap, keeps the layer's other keys, and the next round is written", async () => {
    draftAgent(world);
    editShared(world, (shared) => {
      shared["review_loop"] = { max_rounds: 1 };
    });
    const first = await draft();
    expect(all(first)).toContain(
      `raise this story's cap: bungo story limits --story ${QUICK} --max-rounds 2 --decided-by person --relayed-from "<where they said it>" --verbatim "<their exact words>"`,
    );
    await feel("Closer, but the ending drags.");
    const capped = await failure(() => draft());
    expect(capped.code).toBe("round_cap_reached");
    expect(capped.message).toContain(
      `bungo story limits --story ${QUICK} --max-rounds 2 --decided-by person --relayed-from "<where they said it>" --verbatim "<their exact words>"`,
    );
    expect(all(cmdNext(world.deps, world.root, QUICK))).toContain(
      `bungo story limits --story ${QUICK} --max-rounds 2 --decided-by person`,
    );

    const before = layer();
    const result = await limits({
      maxRounds: 2,
      decidedBy: "person",
      relayedFrom: "chat",
      verbatim: SAID,
    });
    expect(result.exit).toBe(0);
    expect(all(result)).toContain(
      `Recorded: round cap 2 for story ${QUICK} in story-rules/layers/story/${QUICK}.json`,
    );
    expect(all(result)).toContain(`as the person said, relayed from "chat": "${SAID}"`);
    expect(all(result)).toContain("before: round cap 1");
    expect(all(result)).toContain(`Next: bungo draft --story ${QUICK}`);
    // Every other key of the story's layer is as it was; only the cap is added.
    const after = layer();
    expect(after).toEqual({ ...before, review_loop: { max_rounds: 2 } });

    // Who decided is on the story's ledger, with the person's words and their digest.
    const record = readStoryOf(world, QUICK).records.findLast((r) => r["type"] === "limits");
    expect(record).toMatchObject({
      set: { max_rounds: 2 },
      before: { max_rounds: 1, from: { max_rounds: "shared:shared" } },
      layer: `story-rules/layers/story/${QUICK}.json`,
      layer_sha256: sha256(fs.readFileSync(layerFile(), "utf8")),
      decided_by: { by: "person", source: { kind: "relayed", said_at: "chat" } },
      words: SAID,
    });
    expect(all(cmdStory(world.deps, world.root, "show", { story: QUICK, material: [] }))).toContain(
      `  limits: round cap 2 in story-rules/layers/story/${QUICK}.json at revision`,
    );

    const second = await draft();
    expect(all(second)).toContain("Round 2 of 2");
  });

  test("a story with no layer of its own gets one, with its schema, layer and id; timeouts merge key by key", async () => {
    fs.rmSync(layerFile());
    await limits({ waitTimeout: 3300, decidedBy: "person", relayedFrom: "chat", verbatim: SAID });
    expect(layer()).toEqual({
      schema: "bungo-layer/v1",
      layer: "story",
      id: QUICK,
      timeouts: { wait_seconds: 3300 },
    });
    await limits({ startTimeout: 300, decidedBy: "person", relayedFrom: "chat", verbatim: SAID });
    expect(layer()["timeouts"]).toEqual({ wait_seconds: 3300, start_seconds: 300 });
    // The same again is nothing new and records nothing.
    const records = readStoryOf(world, QUICK).records.length;
    const again = await limits({
      startTimeout: 300,
      decidedBy: "person",
      relayedFrom: "chat",
      verbatim: SAID,
    });
    expect(all(again)).toContain("Nothing new");
    expect(readStoryOf(world, QUICK).records).toHaveLength(records);
  });

  test("an agent sets them only with the person's words that left it to the agent, and is recorded as the agent", async () => {
    const before = fs.readFileSync(layerFile(), "utf8");
    const refused = await failure(() => limits({ maxRounds: 5, decidedBy: "helper-agent" }));
    expect(refused.code).toBe("limits_need_delegation");
    expect(fs.readFileSync(layerFile(), "utf8")).toBe(before);

    const result = await limits({
      maxRounds: 5,
      decidedBy: "helper-agent",
      relayedFrom: "chat",
      verbatim: LEFT_IT,
    });
    expect(all(result)).toContain(
      `decided by helper-agent, which the person left it to, relayed from "chat": "${LEFT_IT}"`,
    );
    const record = readStoryOf(world, QUICK).records.findLast((r) => r["type"] === "limits");
    expect(record).toMatchObject({
      decided_by: {
        by: "agent",
        agent: "helper-agent",
        delegation: { words: LEFT_IT, source: { kind: "relayed", said_at: "chat" } },
      },
      words: null,
    });
  });

  test("at a terminal the person confirms what is set; declined, nothing is written", async () => {
    const before = fs.readFileSync(layerFile(), "utf8");
    world.human.answers.push("n");
    expect((await failure(() => limits({ maxRounds: 4, decidedBy: "person" }))).code).toBe(
      "limits_declined",
    );
    expect(fs.readFileSync(layerFile(), "utf8")).toBe(before);
    world.human.answers.push("y");
    await limits({ maxRounds: 4, decidedBy: "person" });
    expect(layer()["review_loop"]).toEqual({ max_rounds: 4 });
    const record = readStoryOf(world, QUICK).records.findLast((r) => r["type"] === "limits");
    expect(record).toMatchObject({ decided_by: { by: "person" }, words: null });
  });

  test("what moved while the person confirmed is kept, and who decided is on the ledger with the new cap", async () => {
    world.human.ask = async () => {
      // Meanwhile an agent records a direction, and someone edits the layer by hand.
      await cmdDirection(world.deps, world.root, QUICK, {
        decidedBy: "helper-agent",
        text: "Keep it under a minute.",
      });
      fs.writeFileSync(
        layerFile(),
        JSON.stringify({ ...layer(), timeouts: { wait_seconds: 3000 } }, null, 2),
      );
      return "y";
    };
    const result = await limits({ maxRounds: 4, decidedBy: "person" });
    expect(result.exit).toBe(0);
    // The layer has the new cap and what was put there meanwhile.
    expect(layer()["review_loop"]).toEqual({ max_rounds: 4 });
    expect(layer()["timeouts"]).toEqual({ wait_seconds: 3000 });
    // The decision is recorded after the direction, bound to the layer as written.
    const story = readStoryOf(world, QUICK);
    const record = story.records.at(-1) as Record<string, unknown>;
    expect(record).toMatchObject({
      type: "limits",
      decided_by: { by: "person" },
      revision: story.revision,
    });
    expect(record["layer_sha256"]).toBe(sha256(fs.readFileSync(layerFile(), "utf8")));
  });

  test("a mistyped story action lists limits with the others", () => {
    let message = "";
    try {
      cmdStory(world.deps, world.root, "limit", { story: QUICK, material: [] });
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
      message = `${error.code}: ${error.message}`;
    }
    expect(message).toContain('unknown_action: Unknown story action "limit". Use add,');
    expect(message).toContain(", show, limits.");
  });

  test("what is refused writes nothing: no limit, no decider, a run's own shell, a broken layer", async () => {
    const before = fs.readFileSync(layerFile(), "utf8");
    expect((await failure(() => limits({ decidedBy: "person" }))).code).toBe("limits_required");
    expect((await failure(() => limits({ maxRounds: 3 }))).code).toBe("decided_by_required");
    expect(
      (await failure(() => limits({ maxRounds: 3, decidedBy: "the person", verbatim: SAID }))).code,
    ).toBe("invalid_decided_by");
    world.deps.env = { [RUN_ENV]: "a-run" };
    await failure(() =>
      limits({ maxRounds: 3, decidedBy: "person", relayedFrom: "chat", verbatim: SAID }),
    );
    world.deps.env = {};
    expect(fs.readFileSync(layerFile(), "utf8")).toBe(before);
    fs.writeFileSync(layerFile(), JSON.stringify({ ...layer(), review_loop: { rounds: 2 } }));
    const broken = fs.readFileSync(layerFile(), "utf8");
    expect(
      (
        await failure(() =>
          limits({ maxRounds: 3, decidedBy: "person", relayedFrom: "chat", verbatim: SAID }),
        )
      ).code,
    ).toBe("invalid_layer");
    expect(fs.readFileSync(layerFile(), "utf8")).toBe(broken);
  });
});

describe("the command line of story limits", () => {
  async function run(argv: string[]): Promise<{ code: number; out: string; err: string }> {
    const out: string[] = [];
    const err: string[] = [];
    const code = await main(
      argv,
      world.deps,
      (l) => out.push(l),
      (l) => err.push(l),
    );
    return { code, out: out.join("\n"), err: err.join("\n") };
  }

  test("takes whole numbers of at least 1; other story actions do not take its flags", async () => {
    const project = ["--project", world.root];
    const zero = await run([
      "story",
      "limits",
      "--story",
      QUICK,
      "--max-rounds",
      "0",
      "--decided-by",
      "person",
      ...project,
    ]);
    expect(zero.code).toBe(2);
    expect(zero.err).toContain(
      "--max-rounds takes the number of rounds, a whole number of at least 1",
    );
    const added = await run(["story", "add", "--story", "x", "--max-rounds", "3", ...project]);
    expect(added.err).toContain("bungo story does not take --max-rounds");
    const ok = await run([
      "story",
      "limits",
      "--story",
      QUICK,
      "--wait-timeout",
      "3300",
      "--decided-by",
      "person",
      "--relayed-from",
      "chat",
      "--verbatim",
      SAID,
      ...project,
    ]);
    expect(ok.code).toBe(0);
    expect(ok.out).toContain("wait 55 minutes");
    const flag = await run(["draft", "--story", QUICK, "--start-timeout", "abc", ...project]);
    expect(flag.err).toContain("--start-timeout takes seconds, a whole number of at least 1");
  });
});
