import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { sha256 } from "../../src/core/digest.ts";
import { BungoError } from "../../src/core/errors.ts";
import { RUN_ENV } from "../../src/host/human.ts";
import {
  cmdDirection,
  cmdDraft,
  cmdFeel,
  cmdReframe,
  cmdStory,
  type CommandResult,
} from "../../src/host/commands.ts";
import {
  draftAgent,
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

const all = (result: CommandResult): string => result.text.join("\n");
type Material = {
  name: string;
  kind: string;
  sha256: string;
  path: string;
  decided_by?: Record<string, unknown>;
};
const lastMaterial = (): Material =>
  (readStoryOf(world, QUICK).material ?? []).at(-1) as unknown as Material;

describe("direction: an instruction, or what an agent decided, is not feel", () => {
  test("the person's instruction is recorded as their words, relayed, as material of kind direction", async () => {
    const words = "Keep it under a minute and open on the oven.";
    const result = await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "person",
      relayedFrom: "chat",
      verbatim: words,
    });
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("the person's direction");
    const entry = lastMaterial();
    expect(entry).toMatchObject({
      kind: "direction",
      sha256: sha256(words),
      decided_by: {
        by: "person",
        source: { kind: "relayed", said_at: "chat", words_sha256: sha256(words) },
      },
    });
    expect(fs.readFileSync(path.join(world.root, ...entry.path.split("/")), "utf8")).toBe(words);
    // It is not a reaction: nothing was added to the ledger's records.
    expect(readStoryOf(world, QUICK).records.filter((r) => r["type"] === "reaction")).toEqual([]);
  });

  test("an agent's decision under the person's delegation names the agent and keeps their delegating words", async () => {
    const result = await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "the producer agent",
      text: "Lead with the night-shift photo; drop the price line.",
      relayedFrom: "chat",
      verbatim: "You decide the order, I trust you.",
    });
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("decided by the producer agent, which the person left to it");
    expect(lastMaterial()).toMatchObject({
      kind: "direction",
      decided_by: {
        by: "agent",
        agent: "the producer agent",
        delegation: {
          words: "You decide the order, I trust you.",
          source: { kind: "relayed", said_at: "chat" },
        },
      },
    });
    const show = cmdStory(world.deps, world.root, "show", { story: QUICK, material: [] });
    expect(all(show)).toContain(
      "decided by the agent the producer agent, which the person left it to",
    );
    // Without delegating words it is the agent's own decision, and says so.
    await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "the producer agent",
      text: "Close on the shop sign.",
    });
    expect(lastMaterial().decided_by).toEqual({ by: "agent", agent: "the producer agent" });
  });

  test("the writer of the next round is told who decided each direction", async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "the producer agent",
      text: "Lead with the night-shift photo.",
    });
    const dry = await cmdDraft(world.deps, world.root, QUICK, { dryRun: true });
    const prompt = JSON.stringify(dry.data);
    expect(prompt).toContain("decided by the agent the producer agent");
    expect(prompt).toContain("not the person's words");
  });

  test("reframe never reads an agent's direction as the person's words", async () => {
    await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "the producer agent",
      text: "Make it feel brisk.",
    });
    expect(
      await code(() =>
        cmdReframe(world.deps, world.root, undefined, { story: QUICK, from: "direction" }),
      ),
    ).toBe("direction_not_person/2");
  });

  test("who decided is required, the person's direction takes their words only, an agent's takes text", async () => {
    const relay = { relayedFrom: "chat", verbatim: "Shorter." };
    expect(await code(() => cmdDirection(world.deps, world.root, QUICK, { ...relay }))).toBe(
      "decided_by_required/2",
    );
    expect(
      await code(() =>
        cmdDirection(world.deps, world.root, QUICK, {
          decidedBy: "person",
          text: "Shorter.",
          ...relay,
        }),
      ),
    ).toBe("direction_person_takes_words/2");
    expect(
      await code(() =>
        cmdDirection(world.deps, world.root, QUICK, { decidedBy: "an agent", ...relay }),
      ),
    ).toBe("direction_text_required/2");
    expect(
      await code(() =>
        cmdDirection(world.deps, world.root, QUICK, {
          decidedBy: "person",
          relayedFrom: "chat",
        }),
      ),
    ).toBe("relay_needs_verbatim/2");
    world.human.interactive = false;
    expect(
      await code(() => cmdDirection(world.deps, world.root, QUICK, { decidedBy: "person" })),
    ).toBe("needs_person/3");
    world.deps.env = { [RUN_ENV]: "a-run" };
    expect(
      await code(() =>
        cmdDirection(world.deps, world.root, QUICK, { decidedBy: "an agent", text: "x" }),
      ),
    ).toBe("host_only/3");
    expect(readStoryOf(world, QUICK).material ?? []).toEqual([]);
  });

  test("feel with --relayed-from and --verbatim works as before", async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    const felt = await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: "chat",
      verbatim: "The second one reads warm, the first one is stiff.",
    });
    expect(felt.exit).toBe(0);
    expect(readStoryOf(world, QUICK).records.at(-1)).toMatchObject({
      type: "reaction",
      words: "The second one reads warm, the first one is stiff.",
    });
  });
});
