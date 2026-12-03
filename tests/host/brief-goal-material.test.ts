import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { MAX_CARD_LINE } from "../../src/core/brief.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdDraft,
  cmdFeel,
  cmdNext,
  cmdStory,
  type CommandResult,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { listDraftRuns } from "../../src/host/runs.ts";
import {
  draftAgent,
  makeWorld,
  promptOf,
  QUICK,
  READER,
  readStoryOf,
  recordSetupGoal,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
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

const draft = (dryRun = false): Promise<CommandResult> =>
  cmdDraft(world.deps, world.root, QUICK, { dryRun });
const all = (result: CommandResult): string => result.text.join("\n");
const briefRuns = () =>
  listDraftRuns(openProject(world.root), QUICK).filter((r) => r.step === "brief");

const NOTES = "quick-story-notes.md";
const GAP = {
  id: "c2",
  claim: "Shutdown ritual",
  who: "a productivity author",
  status: "gap",
  missing: "The notes never say what the ritual is or show anyone doing it.",
  get: "The chapter where the ritual is described, with its example.",
  looked_in: [NOTES],
};

/** A file of the test's own, attached to the quick story. */
function attach(name: string, text: string, kind?: string): CommandResult {
  const dir = path.join(world.root, "..", "attach");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), text);
  return cmdStory({ ...world.deps, cwd: dir }, world.root, "add-material", {
    story: QUICK,
    material: [name],
    ...(kind !== undefined ? { kind } : {}),
  });
}

describe("a rejected step tells the next attempt why", () => {
  test("an over-long reader.basis is rejected with its length; the next attempt is told, and passes", async () => {
    const long = "The goal supplies the reader's interests. ".repeat(14);
    const script = draftAgent(world, { reader: { ...READER, basis: long } });
    expect(await code(() => draft())).toBe("draft_step_rejected/1");
    const [first] = briefRuns();
    expect(first?.problems).toEqual([
      `reader.basis is ${long.length} characters long; the limit is ${MAX_CARD_LINE} (the brief is short)`,
    ]);
    // The first prompt already said the number.
    expect(promptOf(world, first?.run_id as string)).toContain(
      `at most ${MAX_CARD_LINE} characters each`,
    );
    expect(promptOf(world, first?.run_id as string)).not.toContain(
      "## An earlier attempt was rejected",
    );

    // A dry run shows the prompt the next attempt would get, with the reason.
    const dry = await draft(true);
    expect(dry.data["prompt"]).toContain(
      `- attempt 1: reader.basis is ${long.length} characters long; the limit is ${MAX_CARD_LINE}`,
    );
    expect((dry.data["packet"] as { identity: { attempt: number } }).identity.attempt).toBe(2);

    script.reader = READER;
    const result = await draft();
    expect(result.exit).toBe(0);
    const second = briefRuns()[1];
    expect(second?.attempt).toBe(2);
    const prompt = promptOf(world, second?.run_id as string);
    expect(prompt).toContain("## An earlier attempt was rejected");
    expect(prompt).toContain(
      `- attempt 1: reader.basis is ${long.length} characters long; the limit is ${MAX_CARD_LINE} (the brief is short)`,
    );
    // Shown before the output section, under its own label.
    expect(prompt.indexOf("## An earlier attempt was rejected")).toBeLessThan(
      prompt.indexOf("## Output"),
    );
  });

  test("what is fed back is bounded: one line per problem, cut to a fixed length, at most twelve", async () => {
    const claims = Array.from({ length: 30 }, (_unused, i) => ({
      id: `Bad id ${i} ${"x".repeat(600)}`,
      claim: "c",
      who: null,
      status: "explained",
      material: NOTES,
      quote: "q",
      looked_in: [NOTES],
    }));
    const script = draftAgent(world, { claims });
    expect(await code(() => draft())).toBe("draft_step_rejected/1");
    script.claims = [];
    await draft();
    const prompt = promptOf(world, briefRuns()[1]?.run_id as string);
    const fed = prompt.split("\n").filter((line) => line.startsWith("- attempt 1: "));
    expect(fed.length).toBeGreaterThan(0);
    expect(fed.length).toBeLessThanOrEqual(12);
    for (const line of fed) expect(line.length).toBeLessThanOrEqual(500 + "- attempt 1: ".length);
  });
});

describe("the goal is never a claim", () => {
  test("the brief prompt says what goes into the material check and what does not", async () => {
    const dry = await draft(true);
    const prompt = dry.data["prompt"] as string;
    expect(prompt).toContain("## What goes into the material check, and what does not");
    expect(prompt).toContain(
      "Not in: the goal. What the person wants the reader to understand, feel, remember or do is the effect the piece aims at",
    );
    expect(prompt).toContain("never put the goal in `who`");
  });

  test("a brief that lists the goal as a claim is rejected, and the next attempt is told why", async () => {
    const goalClaim = {
      id: "c3",
      claim: "The piece should help the reader remember one habit.",
      who: "The person's goal.",
      status: "gap",
      missing: "No episode shows it.",
      get: "An example.",
      looked_in: [NOTES],
    };
    const script = draftAgent(world, { claims: [goalClaim, GAP] });
    expect(await code(() => draft())).toBe("draft_step_rejected/1");
    script.claims = [GAP];
    const result = await draft();
    expect(result.exit).toBe(0);
    const prompt = promptOf(world, briefRuns()[1]?.run_id as string);
    expect(prompt).toContain(
      '- attempt 1: claims[0].who is "The person\'s goal.": a claim attributed to the goal is the goal, not a claim about the subject.',
    );
  });
});

describe("gaps left out without a source are said loudly", () => {
  test("the round's output, --json, the draft record, next and story show all say what was dropped", async () => {
    draftAgent(world, { claims: [GAP] });
    const result = await draft();
    const text = all(result);
    expect(text).toContain(
      "LEFT OUT: round 1 dropped 1 gap(s) without a source: the material names them and does not explain them, and nothing was fetched because the fill module is off. The writer was told to leave them out of every variant:",
    );
    expect(text).toContain("  ✗ c2 a productivity author: Shutdown ritual");
    expect(text).toContain(`bungo story add-material --story ${QUICK} <file>`);
    expect(text).toContain(
      'switch the fill module on in a rules layer ("modules": {"fill": true})',
    );
    // Said at the end, after the drafts, not only in the check at the top.
    expect(text.lastIndexOf("LEFT OUT")).toBeGreaterThan(text.indexOf("── Variant v1"));

    const leftOut = {
      round: 1,
      draft: (result.data["draft"] as { id: string }).id,
      because: "fill_off",
      gaps: [
        {
          id: "c2",
          claim: "Shutdown ritual",
          who: "a productivity author",
          missing: GAP.missing,
        },
      ],
    };
    expect(result.data["left_out"]).toEqual(leftOut);
    const record = readStoryOf(world, QUICK).records.find((r) => r["type"] === "draft");
    expect(record?.["left_out"]).toEqual({ gaps: ["c2"], because: "fill_off" });

    const next = cmdNext(world.deps, world.root, QUICK);
    expect(all(next)).toContain("Draft loop: LEFT OUT: round 1 dropped 1 gap(s) without a source");
    expect(all(next)).toContain("Draft loop:   ✗ c2 a productivity author: Shutdown ritual");
    expect((next.data["draft"] as { left_out: unknown }).left_out).toEqual(leftOut);
    const show = cmdStory(world.deps, world.root, "show", { story: QUICK, material: [] });
    expect(all(show)).toContain("Draft loop: LEFT OUT: round 1 dropped 1 gap(s)");
    expect((show.data["draft"] as { left_out: unknown }).left_out).toEqual(leftOut);
    // While the round waits for the person, its list is the current one and there is no history.
    for (const data of [next.data, show.data])
      expect((data["draft"] as { previous_left_out: unknown }).previous_left_out).toBeNull();
    expect(all(next)).not.toContain("History:");
  });

  test("a round with no gap says nothing of the kind", async () => {
    draftAgent(world, { claims: [] });
    const result = await draft();
    expect(all(result)).not.toContain("LEFT OUT");
    expect(result.data["left_out"]).toBeNull();
    expect(all(cmdNext(world.deps, world.root, QUICK))).not.toContain("LEFT OUT");
  });

  test("after the person reacts, the round's list is history, not an order for the next writer", async () => {
    draftAgent(world, { claims: [GAP] });
    const result = await draft();
    await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: "chat",
      verbatim: "the direction is off",
    });
    const next = cmdNext(world.deps, world.root, QUICK);
    const show = cmdStory(world.deps, world.root, "show", { story: QUICK, material: [] });
    for (const text of [all(next), all(show)]) {
      expect(text).not.toContain("LEFT OUT");
      expect(text).not.toContain("The writer was told to leave them out");
      expect(text).toContain(
        "Draft loop: History: round 1 left out 1 gap(s), given the material it had then. Not an instruction for the next round:",
      );
      expect(text).toContain("Draft loop:   - c2 a productivity author: Shutdown ritual");
      expect(text).toContain("No material was attached since round 1.");
    }
    const history = {
      round: 1,
      draft: (result.data["draft"] as { id: string }).id,
      because: "fill_off",
      gaps: [
        { id: "c2", claim: "Shutdown ritual", who: "a productivity author", missing: GAP.missing },
      ],
      material_added_since: [],
    };
    for (const data of [next.data, show.data]) {
      const loop = data["draft"] as { left_out: unknown; previous_left_out: unknown };
      expect(loop.left_out).toBeNull();
      expect(loop.previous_left_out).toEqual(history);
    }
  });

  test("material attached after a reaction is named, and the old gaps are never handed on as orders", async () => {
    const script = draftAgent(world, { claims: [GAP] });
    await draft();
    await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: "chat",
      verbatim: "say what the ritual is",
    });
    const RITUAL = "Close the laptop on a written next step, every evening.";
    attach("ritual.md", `# The ritual\n\n${RITUAL}\n`, "source");

    const next = cmdNext(world.deps, world.root, QUICK);
    const show = cmdStory(world.deps, world.root, "show", { story: QUICK, material: [] });
    for (const text of [all(next), all(show)]) {
      expect(text).not.toContain("LEFT OUT");
      expect(text).not.toContain("leave them out of every variant");
      expect(text).toContain("History: round 1 left out 1 gap(s), given the material it had then");
      expect(text).toContain("Draft loop:   Material attached since round 1: ritual.md.");
    }
    for (const data of [next.data, show.data]) {
      const loop = data["draft"] as {
        left_out: unknown;
        previous_left_out: { material_added_since: string[] };
      };
      expect(loop.left_out).toBeNull();
      expect(loop.previous_left_out.material_added_since).toEqual(["ritual.md"]);
    }

    // Round 2: the new material explains c2, and the brief finds another gap.
    const OTHER = {
      ...GAP,
      id: "c8",
      claim: "Where to see the address on a phone",
      who: null,
      missing: "The notes never say where a phone shows it.",
    };
    script.claims = [
      {
        id: "c2",
        claim: "Shutdown ritual",
        who: "a productivity author",
        status: "explained",
        material: "ritual.md",
        quote: RITUAL,
        looked_in: ["ritual.md"],
      },
      OTHER,
    ];
    const second = await draft();
    expect(second.exit).toBe(0);
    const runs = listDraftRuns(openProject(world.root), QUICK);
    const round2 = (step: string): string =>
      promptOf(world, runs.filter((r) => r.step === step).at(-1)?.run_id as string);
    // The writer of round 2 is told to leave out round 2's gap, and nothing of round 1's.
    const write = round2("write");
    const gapsOf = (prompt: string): string =>
      prompt.slice(prompt.indexOf("Gaps: named, and not explained"));
    expect(gapsOf(write)).toContain("c8");
    expect(gapsOf(write)).not.toContain("c2");
    expect(write).not.toContain("History: round 1");
    // The brief of round 2 is told the earlier check is history, and to look again.
    expect(round2("brief")).toContain(
      "That round's material check is history: its gaps were gaps in the material that round had. Look every claim up again in the material as it is now, and do not carry a gap over only because that round had it.",
    );

    // Once round 2 is written, only its list is the current one.
    const after = cmdNext(world.deps, world.root, QUICK);
    const afterShow = cmdStory(world.deps, world.root, "show", { story: QUICK, material: [] });
    for (const text of [all(after), all(afterShow)]) {
      expect(text).toContain("Draft loop: LEFT OUT: round 2 dropped 1 gap(s)");
      expect(text).toContain("✗ c8 Where to see the address on a phone");
      expect(text).not.toContain("Shutdown ritual");
      expect(text).not.toContain("round 1");
    }
    for (const data of [after.data, afterShow.data]) {
      const loop = data["draft"] as {
        left_out: { round: number; gaps: { id: string }[] };
        previous_left_out: unknown;
      };
      expect(loop.left_out.round).toBe(2);
      expect(loop.left_out.gaps.map((g) => g.id)).toEqual(["c8"]);
      expect(loop.previous_left_out).toBeNull();
    }
  });
});

describe("an earlier draft of the piece is marked as one", () => {
  const OLD = "about-draft-v2.md";
  const OLD_TEXT = "# About (v2)\n\nEvery evening, close the laptop on a written next step.\n";

  test("prior-draft material: shown as one, told to the writer, the reviewer and the brief", async () => {
    const added = attach(OLD, OLD_TEXT, "prior-draft");
    expect(all(added)).not.toContain("Warning:");
    const sha = (added.data["added"] as { sha256: string }[])[0]?.sha256 ?? "";
    expect(all(added)).toContain(
      `${OLD} (prior-draft, ${OLD_TEXT.length} B, sha256 ${sha.slice(0, 12)}): an earlier draft of this piece`,
    );
    const show = cmdStory(world.deps, world.root, "show", { story: QUICK, material: [] });
    expect(all(show)).toContain(`material: ${OLD} (prior-draft,`);
    expect(all(show)).toContain(
      "an earlier draft of this piece; the writer is told not to copy it",
    );

    draftAgent(world);
    await draft();
    const runs = listDraftRuns(openProject(world.root), QUICK);
    const promptOfStep = (step: string): string =>
      promptOf(world, runs.find((r) => r.step === step)?.run_id as string);
    for (const step of ["brief", "write", "review"]) {
      const prompt = promptOfStep(step);
      expect(prompt, step).toContain("## An earlier draft of this piece");
      expect(prompt, step).toContain(`- prior-draft: input \`material/${OLD}\``);
      expect(prompt, step).toContain(
        "This is an earlier version of the piece, attached so you know what was tried before. It is not material about the subject and not a template.",
      );
      // Not listed with the material the piece is written from.
      const material = prompt.slice(
        prompt.indexOf("## Material"),
        prompt.indexOf("## An earlier draft"),
      );
      expect(material, step).not.toContain(OLD);
    }
    expect(promptOfStep("write")).toContain(
      "Do not copy its wording, its structure or its order of points, and do not take what it says as fact. Follow the goal, the person's words and the direction instead.",
    );
    expect(promptOfStep("review")).toContain(
      "Judge the variants against the goal and the direction, not against this draft.",
    );
    expect(promptOfStep("brief")).toContain("Do not cite it as the passage that explains a claim");
  });

  test("a file that looks like a draft attached under another kind is warned about, and attached", () => {
    const added = attach(OLD, OLD_TEXT, "current-draft-v2");
    expect(added.exit).toBe(0);
    expect(added.data["warnings"]).toEqual([
      `"${OLD}" (kind current-draft-v2) looks like a draft of this piece. If it is an earlier version, attach it as one, so the writer does not copy it and the brief does not cite it as evidence: bungo story remove-material --story ${QUICK} ${OLD}, then bungo story add-material --story ${QUICK} <path> --kind prior-draft`,
    ]);
    expect(all(added)).toContain(`Warning: "${OLD}" (kind current-draft-v2) looks like a draft`);
    expect((readStoryOf(world, QUICK).material ?? []).map((m) => m.name)).toEqual([OLD]);
    expect(attach("direction.md", "keep the tagline\n", "direction").data["warnings"]).toEqual([]);
  });

  test("only the word draft in a name warns; a version mark alone does not", () => {
    // A review of the earlier draft is not a draft, whatever its version.
    const review = attach("review-craft-v2.md", "# Review of v2\n\nToo long.\n", "review");
    expect(review.exit).toBe(0);
    expect(review.data["warnings"]).toEqual([]);
    expect(all(review)).not.toContain("Warning:");
    expect(attach("script-v1.md", "one line\n", "notes").data["warnings"]).toEqual([]);

    for (const name of ["about-draft-v2.md", "drafts-notes.md", "About-Draft.md"]) {
      const added = attach(name, `# ${name}\n\nEvery evening, a next step.\n`, "notes");
      expect(added.data["warnings"], name).toEqual([
        `"${name}" (kind notes) looks like a draft of this piece. If it is an earlier version, attach it as one, so the writer does not copy it and the brief does not cite it as evidence: bungo story remove-material --story ${QUICK} ${name}, then bungo story add-material --story ${QUICK} <path> --kind prior-draft`,
      ]);
    }
  });

  test("a file attached as prior-draft never warns, whatever its name", () => {
    for (const name of ["about-draft-v2.md", "drafts-notes.md", "review-craft-v2.md"]) {
      const added = attach(name, `# ${name}\n\nAn earlier version.\n`, "prior-draft");
      expect(added.exit, name).toBe(0);
      expect(added.data["warnings"], name).toEqual([]);
      expect(all(added), name).not.toContain("Warning:");
    }
  });
});
