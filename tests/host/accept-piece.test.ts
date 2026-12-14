import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { sha256 } from "../../src/core/digest.ts";
import { draftState } from "../../src/core/draft.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdAccept,
  cmdDraft,
  cmdFeel,
  cmdNext,
  cmdProduction,
  cmdRewrite,
  type CommandResult,
} from "../../src/host/commands.ts";
import { loadStory, openProject } from "../../src/host/project.ts";
import { RUN_ENV } from "../../src/host/human.ts";
import {
  draftAgent,
  makeWorld,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  scriptAgent,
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
const accepted = (name = "copy.md"): string =>
  path.join(world.root, "story-roadmap", "stories", QUICK, "accepted", name);

/** The person's own text, in a file outside the project, as an agent saved it for them. */
function ownTextFile(text: string): string {
  const file = path.join(path.dirname(world.root), "settled.md");
  fs.writeFileSync(file, text);
  return file;
}

const OWN =
  "Round two's middle, with the first opening.\nWrite down tonight the one thing that moved today.\n";

async function draftRound(): Promise<void> {
  await recordSetupGoal(world);
  draftAgent(world);
  await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
}

describe("accept --text-file: the person's own text is the piece", () => {
  beforeEach(draftRound);

  test("relayed, it is recorded as theirs with its digest, the relay source and their words, and written to accepted/copy.md", async () => {
    const file = ownTextFile(OWN);
    const result = await cmdAccept(world.deps, world.root, QUICK, {
      textFile: file,
      relayedFrom: "chat",
      verbatim: "Use my version, the one I pasted.",
    });
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("the person accepted their own text");
    expect(fs.readFileSync(accepted(), "utf8")).toBe(OWN);
    const record = readStoryOf(world, QUICK).records.at(-1) as Record<string, unknown>;
    expect(record).toMatchObject({
      type: "acceptance",
      stage: "copy",
      variant: "",
      round: 1,
      piece: { kind: "own-text", sha256: sha256(OWN), bytes: Buffer.byteLength(OWN) },
      verbatim: "Use my version, the one I pasted.",
      source: {
        kind: "relayed",
        said_at: "chat",
        words_sha256: sha256("Use my version, the one I pasted."),
      },
    });
    // The host keeps its own copy; the draft loop reads accepted.
    const piece = record["piece"] as { copy: string };
    expect(fs.readFileSync(path.join(world.root, ...piece.copy.split("/")), "utf8")).toBe(OWN);
    const loop = draftState(loadStory(openProject(world.root), QUICK), 3);
    expect(loop.next).toBe("accepted");
    expect(all(cmdNext(world.deps, world.root, QUICK))).toContain("the person's own text");
  });

  test("a later rewrite starts from the own text, read from the host's copy", async () => {
    await cmdAccept(world.deps, world.root, QUICK, {
      textFile: ownTextFile(OWN),
      relayedFrom: "chat",
      verbatim: "Mine.",
    });
    scriptAgent(world);
    const dry = await cmdRewrite(world.deps, world.root, QUICK, "narration", { dryRun: true });
    const prompt = dry.data["prompt"] as string;
    expect(prompt).toContain("the person's own text, which they accepted as the piece");
    // Changing the file the person named afterwards changes nothing.
    fs.writeFileSync(path.join(path.dirname(world.root), "settled.md"), "Something else.");
    const again = await cmdRewrite(world.deps, world.root, QUICK, "narration", { dryRun: true });
    expect(JSON.stringify(again.data["packet"])).not.toContain("Something else.");
  });

  test("at a terminal the person is shown the text and confirms", async () => {
    world.human.answers.push("This is how I want it.", "y");
    const result = await cmdAccept(world.deps, world.root, QUICK, { textFile: ownTextFile(OWN) });
    expect(result.exit).toBe(0);
    expect(world.human.said.join("\n")).toContain("Write down tonight the one thing");
    expect(readStoryOf(world, QUICK).records.at(-1)).toMatchObject({
      piece: { kind: "own-text" },
      verbatim: "This is how I want it.",
      source: { kind: "human" },
    });
  });

  test("a missing file, an empty file, or two pieces named are refused and nothing is recorded", async () => {
    const before = readStoryOf(world, QUICK).revision;
    const relay = { relayedFrom: "chat", verbatim: "Mine." };
    expect(
      await code(() =>
        cmdAccept(world.deps, world.root, QUICK, { textFile: "no-such-file.md", ...relay }),
      ),
    ).toBe("text_file_missing/2");
    expect(
      await code(() =>
        cmdAccept(world.deps, world.root, QUICK, { textFile: ownTextFile("  \n\n"), ...relay }),
      ),
    ).toBe("text_empty/2");
    expect(
      await code(() =>
        cmdAccept(world.deps, world.root, QUICK, {
          textFile: ownTextFile(OWN),
          variant: "v1",
          ...relay,
        }),
      ),
    ).toBe("accept_one_piece/2");
    expect(readStoryOf(world, QUICK).revision).toBe(before);
    expect(fs.existsSync(accepted())).toBe(false);
  });

  test("relayed words are still required, and a shell inside a run cannot relay", async () => {
    const file = ownTextFile(OWN);
    expect(
      await code(() =>
        cmdAccept(world.deps, world.root, QUICK, { textFile: file, relayedFrom: "chat" }),
      ),
    ).toBe("relay_needs_verbatim/2");
    world.human.interactive = false;
    expect(await code(() => cmdAccept(world.deps, world.root, QUICK, { textFile: file }))).toBe(
      "needs_person/3",
    );
    world.deps.env = { [RUN_ENV]: "a-run" };
    expect(
      await code(() =>
        cmdAccept(world.deps, world.root, QUICK, {
          textFile: file,
          relayedFrom: "chat",
          verbatim: "Mine.",
        }),
      ),
    ).toBe("host_only/3");
    expect(fs.existsSync(accepted())).toBe(false);
  });
});

/** Every packet input file of the story's draft runs named `name`, as the host wrote them. */
function packetInputs(name: string): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === name && full.includes(`${path.sep}inputs${path.sep}`))
        found.push(full);
    }
  };
  // Runs live beside the project, in the world's runs root.
  walk(path.dirname(world.root));
  return found;
}

describe("accept --text-file before any round", () => {
  test("the person's own text can be the piece before a round is written; next says it is accepted", async () => {
    const result = await cmdAccept(world.deps, world.root, QUICK, {
      textFile: ownTextFile(OWN),
      relayedFrom: "chat",
      verbatim: "I wrote it myself, this is it.",
    });
    expect(result.exit).toBe(0);
    expect(readStoryOf(world, QUICK).records.at(-1)).toMatchObject({
      piece: { kind: "own-text" },
      draft: "",
      round: 0,
    });
    const next = cmdNext(world.deps, world.root, QUICK);
    expect(next.data["draft"]).toMatchObject({ next: "accepted" });
    expect(all(next)).toContain("you accepted the person's own text");
    expect(fs.readFileSync(accepted(), "utf8")).toBe(OWN);
    // The piece is accepted: nothing is recommended, and no goal is asked for.
    expect(next.data["recommended"]).toBeNull();
    expect(all(next)).not.toContain("no goal on record yet");
    expect(all(next)).toContain(`To have bungo draft it: bungo draft --story ${QUICK}`);
  });

  test("it is no dead end: next names a first round as an option, draft writes it from the own text, and feel then works", async () => {
    await recordSetupGoal(world);
    await cmdAccept(world.deps, world.root, QUICK, {
      textFile: ownTextFile(OWN),
      relayedFrom: "chat",
      verbatim: "Start from mine.",
    });
    const next = cmdNext(world.deps, world.root, QUICK);
    // Accepted: nothing is recommended; a first round stays an option.
    expect(next.data["recommended"]).toBeNull();
    expect(all(next)).toContain(`To have bungo draft it: bungo draft --story ${QUICK}`);
    expect(all(next)).not.toContain("To reopen it");
    // The first step's packet carries the host's copy of their text.
    const dry = await cmdDraft(world.deps, world.root, QUICK, { dryRun: true });
    const inputs = (dry.data["packet"] as { inputs: { name: string; sha256: string }[] }).inputs;
    expect(inputs).toContainEqual(
      expect.objectContaining({ name: "own-text", sha256: sha256(OWN) }),
    );
    expect(dry.data["prompt"] as string).toContain("## The person's own text");
    // The first step is no writer: it is told the round is written from it, not to write it.
    expect(dry.data["prompt"] as string).toContain("This round is written from it.");
    expect(dry.data["prompt"] as string).not.toContain("Write this round from it");
    draftAgent(world);
    const drafted = await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    expect(drafted.exit).toBe(0);
    // The brief, write and review steps were each given it.
    expect(packetInputs("own-text.md").length).toBeGreaterThanOrEqual(3);
    for (const file of packetInputs("own-text.md")) expect(fs.readFileSync(file, "utf8")).toBe(OWN);
    expect(draftState(loadStory(openProject(world.root), QUICK), 3).next).toBe("feel");
    const felt = await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: "chat",
      verbatim: "Closer, but keep my ending.",
    });
    expect(felt.exit).toBe(0);
  });
});

describe("a reopened loop after the person's own text", () => {
  test("the next round's brief, writer and reviewer are given the own text, and the round after is not", async () => {
    await draftRound();
    await cmdAccept(world.deps, world.root, QUICK, {
      textFile: ownTextFile(OWN),
      relayedFrom: "chat",
      verbatim: "Mine, as it stands.",
    });
    await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: "chat",
      verbatim: "Change my ending: it should land on tomorrow.",
    });
    const dry = await cmdDraft(world.deps, world.root, QUICK, { dryRun: true });
    const prompt = dry.data["prompt"] as string;
    expect(prompt).toContain("## The person's own text");
    expect(prompt).toContain("What they said below is about this text");
    expect(
      (dry.data["packet"] as { inputs: { name: string }[] }).inputs.map((i) => i.name),
    ).toContain("own-text");
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    expect(packetInputs("own-text.md").length).toBeGreaterThanOrEqual(3);
    await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: "chat",
      verbatim: "Better. Shorter still.",
    });
    const third = await cmdDraft(world.deps, world.root, QUICK, { dryRun: true });
    expect(third.data["prompt"] as string).not.toContain("## The person's own text");
  });
});

describe("an accepted rewrite whose round was never accepted", () => {
  test("next recommends its handoff, until something comes after it", async () => {
    await draftRound();
    scriptAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "narration", {});
    const id = (readStoryOf(world, QUICK).records.at(-1) as { id: string }).id;
    await cmdAccept(world.deps, world.root, QUICK, {
      rewrite: id,
      relayedFrom: "chat",
      verbatim: "Produce this one.",
    });
    const next = cmdNext(world.deps, world.root, QUICK);
    expect(next.data["draft"]).toMatchObject({ next: "feel" });
    expect(String(next.data["recommended"])).toContain(
      `bungo production handoff --story ${QUICK} --rewrite ${id}`,
    );
    // The person's words on the round after it move on from the handoff.
    await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: "chat",
      verbatim: "The copy itself still needs a warmer close.",
    });
    expect(cmdNext(world.deps, world.root, QUICK).data["recommended"]).toBe(
      `bungo draft --story ${QUICK}`,
    );
  });
});

describe("what accept writes", () => {
  test("a new variant acceptance names its piece kind", async () => {
    await draftRound();
    world.human.answers.push("1", "Good.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
    expect(readStoryOf(world, QUICK).records.at(-1)).toMatchObject({
      type: "acceptance",
      variant: "v1",
      piece: { kind: "variant" },
    });
  });

  test("a file that is not UTF-8 is refused with its own code and leaves no copy behind", async () => {
    await draftRound();
    const file = path.join(path.dirname(world.root), "latin1.md");
    fs.writeFileSync(file, Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]));
    expect(
      await code(() =>
        cmdAccept(world.deps, world.root, QUICK, {
          textFile: file,
          relayedFrom: "chat",
          verbatim: "Mine.",
        }),
      ),
    ).toBe("text_not_utf8/2");
    expect(fs.existsSync(path.dirname(accepted()))).toBe(false);
  });

  test("a rewrite planned from own text names it so in its assembly", async () => {
    await draftRound();
    await cmdAccept(world.deps, world.root, QUICK, {
      textFile: ownTextFile(OWN),
      relayedFrom: "chat",
      verbatim: "Mine.",
    });
    scriptAgent(world);
    const dry = await cmdRewrite(world.deps, world.root, QUICK, "narration", { dryRun: true });
    expect(all(dry)).toContain("base:        the person's own text, accepted at");
    expect(all(dry)).not.toContain("variant own-text");
  });
});

describe("accept --rewrite: a rewrite's script is the piece", () => {
  let rewriteId: string;
  beforeEach(async () => {
    await draftRound();
    world.human.answers.push("2", "That one.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
    scriptAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "narration", {});
    const first = (readStoryOf(world, QUICK).records.at(-1) as { id: string }).id;
    await cmdFeel(world.deps, world.root, QUICK, {
      rewrite: first,
      relayedFrom: "chat",
      verbatim: "One scene is enough.",
    });
    await cmdRewrite(world.deps, world.root, QUICK, "narration", { fromRewrite: first });
    rewriteId = (readStoryOf(world, QUICK).records.at(-1) as { id: string }).id;
  });

  test("relayed, it names the rewrite and its digest, and writes the script to accepted/", async () => {
    const result = await cmdAccept(world.deps, world.root, QUICK, {
      rewrite: rewriteId,
      relayedFrom: "chat",
      verbatim: "This is the one we produce.",
    });
    expect(result.exit).toBe(0);
    expect(all(result)).toContain(`the person accepted rewrite ${rewriteId}`);
    const record = readStoryOf(world, QUICK).records.at(-1) as Record<string, unknown>;
    expect(record).toMatchObject({
      type: "acceptance",
      stage: "script",
      piece: {
        kind: "rewrite",
        rewrite: rewriteId,
        script_sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
        tree_sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      },
      source: { kind: "relayed", said_at: "chat" },
    });
    const copy = fs.readFileSync(accepted(), "utf8");
    expect(copy).toContain("The proofing shelf in one long shot");
    expect(copy).toContain("Before the street wakes, the dough is already rising.");
    const script = JSON.parse(fs.readFileSync(accepted("script.json"), "utf8")) as {
      scenes: unknown[];
    };
    expect(script.scenes).toHaveLength(1);
    // The draft loop is untouched, and next names the accepted rewrite.
    const next = cmdNext(world.deps, world.root, QUICK);
    expect(all(next)).toContain(`Accepted: rewrite ${rewriteId} is the piece`);
    expect(next.data["draft"]).toMatchObject({ next: "accepted" });
    // Production hands off the accepted rewrite as before.
    const handoff = await cmdProduction(world.deps, world.root, QUICK, "handoff", {
      rewrite: rewriteId,
      designTokensSha256: "a".repeat(64),
      producer: "an invented producer",
    });
    expect(handoff.exit).toBe(0);
    // Handed off: next no longer names the handoff, so it is not filed twice.
    const after = cmdNext(world.deps, world.root, QUICK);
    expect(after.data["recommended"]).toBeNull();
    expect(all(after)).toContain(`Accepted: rewrite ${rewriteId} is the piece`);
    expect(all(after)).not.toContain("For production: bungo production handoff");
  });

  test("next recommends the handoff of an accepted rewrite", async () => {
    await cmdAccept(world.deps, world.root, QUICK, {
      rewrite: rewriteId,
      relayedFrom: "chat",
      verbatim: "This is the one we produce.",
    });
    expect(String(cmdNext(world.deps, world.root, QUICK).data["recommended"])).toContain(
      `bungo production handoff --story ${QUICK} --rewrite ${rewriteId}`,
    );
  });

  test("a later copy acceptance removes the accepted script beside it", async () => {
    await cmdAccept(world.deps, world.root, QUICK, {
      rewrite: rewriteId,
      relayedFrom: "chat",
      verbatim: "This one.",
    });
    expect(fs.existsSync(accepted("script.json"))).toBe(true);
    await cmdAccept(world.deps, world.root, QUICK, {
      textFile: ownTextFile(OWN),
      relayedFrom: "chat",
      verbatim: "No, my own words after all.",
    });
    expect(fs.existsSync(accepted("script.json"))).toBe(false);
    expect(fs.readFileSync(accepted(), "utf8")).toBe(OWN);
    expect(cmdNext(world.deps, world.root, QUICK).data["recommended"]).toBeNull();
  });

  test("a rewrite handed off before it was accepted: next does not name the handoff again", async () => {
    const handoff = await cmdProduction(world.deps, world.root, QUICK, "handoff", {
      rewrite: rewriteId,
      designTokensSha256: "b".repeat(64),
      producer: "an invented producer",
    });
    expect(handoff.exit).toBe(0);
    await cmdAccept(world.deps, world.root, QUICK, {
      rewrite: rewriteId,
      relayedFrom: "chat",
      verbatim: "Yes, the one already in production.",
    });
    const next = cmdNext(world.deps, world.root, QUICK);
    expect(next.data["recommended"]).toBeNull();
    expect(all(next)).toContain(`Accepted: rewrite ${rewriteId} is the piece`);
    expect(all(next)).not.toContain("For production:");
  });

  test("an unknown rewrite is refused, and nothing is written", async () => {
    const before = fs.readFileSync(accepted(), "utf8");
    expect(
      await code(() =>
        cmdAccept(world.deps, world.root, QUICK, {
          rewrite: "rewrite-r9-nope",
          relayedFrom: "chat",
          verbatim: "That one.",
        }),
      ),
    ).toBe("rewrite_missing/3");
    expect(
      await code(() =>
        cmdAccept(world.deps, world.root, QUICK, {
          rewrite: rewriteId,
          variant: "v1",
          relayedFrom: "chat",
          verbatim: "That one.",
        }),
      ),
    ).toBe("accept_one_piece/2");
    expect(fs.readFileSync(accepted(), "utf8")).toBe(before);
  });

  test("a later plain rewrite still starts from the accepted copy, not the accepted script", async () => {
    await cmdAccept(world.deps, world.root, QUICK, {
      rewrite: rewriteId,
      relayedFrom: "chat",
      verbatim: "This one.",
    });
    const dry = await cmdRewrite(world.deps, world.root, QUICK, "narration", { dryRun: true });
    const draft = (dry.data["packet"] as { draft: { rewrite: { base: { variant: string } } } })
      .draft;
    expect(draft.rewrite.base.variant).toBe("v2");
  });
});
