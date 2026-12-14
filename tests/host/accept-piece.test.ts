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
