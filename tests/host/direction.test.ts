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

describe("direction: who decided is kept apart", () => {
  test("the person giving an agent's wording as their own instruction is recorded as theirs, beside the agent's", async () => {
    await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "the producer agent",
      text: "Make it feel brisk.",
    });
    const agentName = lastMaterial().name;
    const theirs = await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "person",
      relayedFrom: "chat",
      verbatim: "Make it feel brisk.",
    });
    expect(theirs.data["added"]).toBe(true);
    const entry = lastMaterial();
    expect(entry.name).not.toBe(agentName);
    expect(entry.decided_by).toMatchObject({ by: "person", source: { kind: "relayed" } });
    // The agent's entry is still the agent's, and reframe still refuses it by name.
    expect(
      await code(() =>
        cmdReframe(world.deps, world.root, undefined, {
          story: QUICK,
          from: "direction",
          material: agentName,
        }),
      ),
    ).toBe("direction_not_person/2");
    // The same decider with the same text is nothing new.
    const again = await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "the producer agent",
      text: "Make it feel brisk.",
    });
    expect(again.data["added"]).toBe(false);
  });

  test("the same agent's same text, given again with the person's delegating words, records the delegation", async () => {
    await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "the producer agent",
      text: "Close on the first loaf out of the oven.",
    });
    const first = lastMaterial();
    expect(first.decided_by).not.toHaveProperty("delegation");
    const relayed = await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "the producer agent",
      text: "Close on the first loaf out of the oven.",
      relayedFrom: "chat",
      verbatim: "Pick the ending yourself.",
    });
    expect(relayed.data["added"]).toBe(true);
    const entry = lastMaterial();
    expect(entry.name).not.toBe(first.name);
    expect(entry.decided_by).toMatchObject({
      by: "agent",
      agent: "the producer agent",
      delegation: { words: "Pick the ending yourself." },
    });
    // The same delegating words again are nothing new; other words are recorded.
    const same = await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "the producer agent",
      text: "Close on the first loaf out of the oven.",
      relayedFrom: "chat",
      verbatim: "Pick the ending yourself.",
    });
    expect(same.data["added"]).toBe(false);
    const other = await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "the producer agent",
      text: "Close on the first loaf out of the oven.",
      relayedFrom: "call",
      verbatim: "Whatever ending you like.",
    });
    expect(other.data["added"]).toBe(true);
  });

  test("person is read in any case, a name that spells the person is refused, and file refusals speak of the direction", async () => {
    await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "Person",
      relayedFrom: "chat",
      verbatim: "Open on the empty street.",
    });
    expect(lastMaterial().decided_by).toMatchObject({ by: "person" });
    for (const name of ["the person", "The-Person", "PERSON "]) {
      const result = await code(() =>
        cmdDirection(world.deps, world.root, QUICK, { decidedBy: name, text: "Go slower." }),
      );
      // "PERSON " trims to the person, who takes words, not --text.
      expect(result).toBe(
        name.trim().toLowerCase() === "person"
          ? "direction_person_takes_words/2"
          : "invalid_decided_by/2",
      );
    }
    try {
      await cmdDirection(world.deps, world.root, QUICK, {
        decidedBy: "the producer agent",
        textFile: "no-such-direction.md",
      });
      throw new Error("not refused");
    } catch (error) {
      expect((error as BungoError).code).toBe("text_file_missing");
      expect((error as Error).message).toContain("the direction");
      expect((error as Error).message).not.toContain("person's own text");
    }
  });
});

describe("words before any round (D-60, the need of PR #36)", () => {
  test("feel before any round says there is no round yet and names bungo direction for the person's words", async () => {
    await recordSetupGoal(world);
    let message = "";
    try {
      await cmdFeel(world.deps, world.root, QUICK, {
        relayedFrom: "chat",
        verbatim: "I want it to end on the desk, not on advice.",
      });
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
      message = `${error.code}: ${error.message}`;
    }
    expect(message).toContain("no_draft: Nothing has been drafted");
    expect(message).toContain(
      `bungo direction --story ${QUICK} --decided-by person --relayed-from "<where they said it>" --verbatim "<their exact words>"`,
    );
  });
});
