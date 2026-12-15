import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import { cmdDirection, cmdDraft, cmdStory, type CommandResult } from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { listDraftRuns } from "../../src/host/runs.ts";
import {
  draftAgent,
  makeWorld,
  promptOf,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  type World,
} from "../helpers.ts";

// Everything a person says here is invented for the test.
const DIRECTION_NOTE =
  "Close on my own view: I think a habit you can do while tired beats one you have to feel ready for.\n";
const REFLECTION =
  "Looking back, I believe the smallest honest step is the only one I ever kept doing.\n";
const AGENT_DIRECTION = "Say that evening routines are overrated and morning ones are better.";
const NOTES = "quick-story-notes.md";
const IN_NOTES = "starting is the expensive part, and the line makes starting cheap.";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
});
afterEach(() => world.cleanup());

const all = (result: CommandResult): string => result.text.join("\n");
const draft = (): Promise<CommandResult> =>
  cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
const runOf = (step: string) =>
  listDraftRuns(openProject(world.root), QUICK).findLast((r) => r.step === step && r.round === 1);

/** A file of the test's own, attached to the quick story under a kind. */
function attach(name: string, text: string, kind: string): void {
  const dir = path.join(world.root, "..", "attach");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), text);
  cmdStory({ ...world.deps, cwd: dir }, world.root, "add-material", {
    story: QUICK,
    material: [name],
    kind,
  });
}

/** The story's material: each file's name and kind. */
function kindsOf(): { name: string; kind: string }[] {
  const story = readStoryOf(world, QUICK) as { material?: { name: string; kind: string }[] };
  return story.material ?? [];
}

/** The name the story gives the material it holds of a kind. */
function nameOf(kind: string): string {
  const story = readStoryOf(world, QUICK) as { material?: { name: string; kind: string }[] };
  const hit = (story.material ?? []).find((m) => m.kind === kind);
  if (!hit) throw new Error(`no material of kind ${kind}`);
  return hit.name;
}

describe("the person's own stance is never a gap (D-60)", () => {
  test("a stance from a direction note or from their verbatim text is kept; an unsourced fact is still a gap", async () => {
    attach("my-direction.md", DIRECTION_NOTE, "direction");
    attach("closing-reflection.md", REFLECTION, "verbatim");
    const direction = nameOf("direction");
    const verbatim = nameOf("verbatim");
    draftAgent(world, {
      claims: [
        {
          id: "own-close",
          claim: "A habit you can do while tired beats one you have to feel ready for",
          who: "the person",
          status: "stance",
          material: direction,
          quote: "I think a habit you can do while tired beats one you have to feel ready for.",
          looked_in: [direction],
        },
        {
          id: "own-step",
          claim: "The smallest honest step is the only one worth keeping",
          who: "the person",
          status: "stance",
          material: verbatim,
          quote: "the smallest honest step is the only one I ever kept doing",
          looked_in: [verbatim],
        },
        {
          id: "explained",
          claim: "Starting is what costs, not the work",
          who: null,
          status: "explained",
          material: NOTES,
          quote: IN_NOTES,
          looked_in: [NOTES],
        },
        {
          id: "how-it-works",
          claim: "Writing tomorrow's first line lowers the cost of starting by half",
          who: "the person",
          status: "gap",
          missing: "Nothing says how much it lowers the cost, or who measured it.",
          get: "A study or a measurement of the effect.",
          looked_in: [NOTES, direction, verbatim],
        },
      ],
    });
    const result = await draft();
    expect(result.exit).toBe(0);
    const text = all(result);

    // The stances are kept, shown as the person's own; the fact without a source is the one gap.
    expect((result.data["gaps"] as { id: string }[]).map((g) => g.id)).toEqual(["how-it-works"]);
    const checked = result.data["material_check"] as { id: string; status: string }[];
    expect(checked.map((c) => [c.id, c.status])).toEqual([
      ["own-close", "stance"],
      ["own-step", "stance"],
      ["explained", "explained"],
      ["how-it-works", "gap"],
    ]);
    expect(text).toContain(
      "Your own stance, kept (in your own words; needs no source, never a gap): 2",
    );
    expect(text).toContain(
      "  ✓ own-close the person: A habit you can do while tired beats one you have to feel ready for",
    );
    expect(text).toContain("GAPS, named but not explained: 1 of 4");
    expect(text).toContain(
      "LEFT OUT: round 1 dropped 1 gap(s) without a source: the material names them and does not explain them",
    );
    const left = result.data["left_out"] as { gaps: { id: string }[] };
    expect(left.gaps.map((g) => g.id)).toEqual(["how-it-works"]);

    // The writer is told to keep them, as the person's own, and why a fact is different.
    const writer = promptOf(world, runOf("write")?.run_id as string);
    expect(writer).toContain(
      "The person's own stance (2). The host found each in the person's own words; it is theirs to say, needs no source and is never a gap:",
    );
    expect(writer).toContain(
      "- `own-step` the person: The smallest honest step is the only one worth keeping",
    );
    expect(writer).toContain("Keep the person's own stance listed above");
    expect(writer).toContain(
      "The person's own stance is the exception: what they think, listed above as their stance, is theirs to say and needs no source",
    );
    expect(writer).toContain("a fact, a number, an event or what someone else said still needs");
    // The reviewer is told not to reject it for having no source.
    const reviewer = promptOf(world, runOf("review")?.run_id as string);
    expect(reviewer).toContain(
      "The person's own stance, listed as theirs above, is theirs to say: never reject it for having no source.",
    );
    // The brief itself was told the difference between a stance and a claim.
    const briefPrompt = promptOf(world, runOf("brief")?.run_id as string);
    expect(briefPrompt).toContain(
      "The person's own stance is theirs, never a gap: a view, an opinion or a reflection the person states in their own words, in material of the kind `direction` that they gave or of the kind `verbatim`",
    );
    expect(briefPrompt).toContain(
      "How something works, a number, an event, or what someone else said or did is a claim that needs a source, also when the person states it",
    );
  });

  test("the fact check is told which views are the person's, and is still not handed the brief", async () => {
    fs.mkdirSync(path.join(world.root, "story-rules", "layers", "story"), { recursive: true });
    fs.writeFileSync(
      path.join(world.root, "story-rules", "layers", "story", `${QUICK}.json`),
      JSON.stringify({
        schema: "bungo-layer/v1",
        layer: "story",
        id: QUICK,
        modules: { fact_check: true },
      }),
    );
    attach("closing-reflection.md", REFLECTION, "verbatim");
    const verbatim = nameOf("verbatim");
    draftAgent(world, {
      claims: [
        {
          id: "own-step",
          claim: "The smallest honest step is the only one worth keeping",
          who: "the person",
          status: "stance",
          material: verbatim,
          quote: "the smallest honest step is the only one I ever kept doing",
          looked_in: [verbatim],
        },
      ],
    });
    const result = await draft();
    expect(result.exit).toBe(0);
    const run = runOf("fact-check");
    expect(run).toBeDefined();
    const checker = promptOf(world, run?.run_id as string);
    expect(checker).toContain("## The person's own stance");
    expect(checker).toContain(
      "The person's own stance (1). The host found each in the person's own words; it is theirs to say, needs no source and is never a gap:",
    );
    expect(checker).toContain(
      "- `own-step` the person: The smallest honest step is the only one worth keeping",
    );
    expect(checker).toContain("never mark it unsupported");
    // Only the stance: the fact check looks things up itself and gets no reader card.
    expect(checker).not.toContain("## The reader");
  });

  test("a stance read out of someone else's text, or out of a direction an agent decided, is a gap", async () => {
    await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "helper-agent",
      text: AGENT_DIRECTION,
    });
    const agentDirection = nameOf("direction");
    draftAgent(world, {
      claims: [
        {
          id: "from-notes",
          claim: "Starting is the expensive part",
          who: "the notes",
          status: "stance",
          material: NOTES,
          quote: IN_NOTES,
          looked_in: [NOTES],
        },
        {
          id: "from-agent",
          claim: "Evening routines are overrated",
          who: "helper-agent",
          status: "stance",
          material: agentDirection,
          quote: "evening routines are overrated and morning ones are better",
          looked_in: [agentDirection],
        },
      ],
    });
    const result = await draft();
    const text = all(result);
    expect((result.data["gaps"] as { id: string }[]).map((g) => g.id)).toEqual([
      "from-notes",
      "from-agent",
    ]);
    expect(text).toContain(
      `missing: it was given as the person's own stance, but ${NOTES} is not their own words (only a direction they gave and text of theirs attached as verbatim are), so it is a claim that needs a source`,
    );
    expect(text).not.toContain("Your own stance, kept");
  });

  test("a stance whose words are not in the person's file is a gap, like any passage the host cannot find", async () => {
    attach("closing-reflection.md", REFLECTION, "verbatim");
    const verbatim = nameOf("verbatim");
    draftAgent(world, {
      claims: [
        {
          id: "misquoted",
          claim: "Big plans are a way of not starting",
          who: "the person",
          status: "stance",
          material: verbatim,
          quote: "big plans are only a polite way of never starting at all",
          looked_in: [verbatim],
        },
      ],
    });
    const result = await draft();
    expect((result.data["gaps"] as { id: string }[]).map((g) => g.id)).toEqual(["misquoted"]);
    expect(all(result)).toContain(`missing: the passage cited for it is not in ${verbatim}`);
  });
});

describe("text attached before 0.20 under another kind can be made the person's own (D-60)", () => {
  test("attaching the same bytes as verbatim is refused with the commands that do it, and those commands work", async () => {
    attach("closing-reflection.md", REFLECTION, "notes");
    const notes = kindsOf()[0] as { name: string; kind: string };
    expect(notes.kind).toBe("notes");

    let refused: BungoError | null = null;
    try {
      attach("closing-reflection.md", REFLECTION, "verbatim");
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
      refused = error;
    }
    expect(`${refused?.code}/${refused?.exit}`).toBe("material_kind_differs/2");
    expect(refused?.message).toContain(
      `is already attached to story ${QUICK}, byte for byte, as "${notes.name}" of the kind notes. Nothing was attached, and its kind was not changed.`,
    );
    expect(refused?.message).toContain(
      `bungo story remove-material --story ${QUICK} "${notes.name}", then bungo story add-material --story ${QUICK} <path> --kind verbatim`,
    );
    // Still notes: nothing changed without a word.
    expect(kindsOf().map((m) => m.kind)).toEqual(["notes"]);

    // A stance cited from it is a gap, and the reason says how to make it theirs.
    draftAgent(world, {
      claims: [
        {
          id: "own-step",
          claim: "The smallest honest step is the only one worth keeping",
          who: "the person",
          status: "stance",
          material: notes.name,
          quote: "the smallest honest step is the only one I ever kept doing",
          looked_in: [notes.name],
        },
      ],
    });
    const first = await draft();
    expect((first.data["gaps"] as { id: string }[]).map((g) => g.id)).toEqual(["own-step"]);
    expect(all(first)).toContain(
      "When that file is the person's own text, attach it as theirs: bungo story remove-material, then bungo story add-material --kind verbatim",
    );

    // The remedy the refusal named: out, then in as verbatim.
    cmdStory(world.deps, world.root, "remove-material", { story: QUICK, material: [notes.name] });
    attach("closing-reflection.md", REFLECTION, "verbatim");
    expect(nameOf("verbatim")).toBeDefined();
  });

  test("the person's own text attached again with no --kind, or as direction, is refused too: its kind is never changed without a word", async () => {
    attach("closing-reflection.md", REFLECTION, "verbatim");
    const dir = path.join(world.root, "..", "attach");
    for (const kind of [undefined, "direction"]) {
      let code = "";
      try {
        cmdStory({ ...world.deps, cwd: dir }, world.root, "add-material", {
          story: QUICK,
          material: ["closing-reflection.md"],
          ...(kind !== undefined ? { kind } : {}),
        });
      } catch (error) {
        if (!(error instanceof BungoError)) throw error;
        code = `${error.code}/${error.exit}`;
      }
      expect(code, String(kind)).toBe("material_kind_differs/2");
    }
    expect(kindsOf().map((m) => m.kind)).toEqual(["verbatim"]);
  });

  test("a file attached again under the same kind, or between two kinds that say nothing of whose words it is, is still just skipped", async () => {
    attach("closing-reflection.md", REFLECTION, "notes");
    attach("closing-reflection.md", REFLECTION, "notes");
    attach("closing-reflection.md", REFLECTION, "outline");
    expect(kindsOf().map((m) => m.kind)).toEqual(["notes"]);
  });
});
