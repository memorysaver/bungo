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
import { materialRel, openProject } from "../../src/host/project.ts";
import { listDraftRuns } from "../../src/host/runs.ts";
import {
  draftAgent,
  editLayer,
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
    // The draft loop's lines only: the staged path counts rounds of its own.
    const loopOnly = (r: CommandResult): string =>
      r.text.filter((line) => !line.startsWith("  ")).join("\n");
    for (const text of [loopOnly(after), all(afterShow)]) {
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

/** The warning for a file that looks like a draft and is attached under another kind. */
const draftWarning = (name: string, kind: string): string =>
  `"${name}" (kind ${kind}) looks like a draft of this piece. If it is one, ask the person which it is, and attach it as that: --kind prior-draft for an earlier version the writer must not copy, or --kind base-draft for the version to rewrite, which the writer starts from and keeps what the person did not ask to change. Either way the brief does not cite it as evidence: bungo story remove-material --story ${QUICK} ${name}, then bungo story add-material --story ${QUICK} <path> --kind prior-draft|base-draft`;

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
    expect(added.data["warnings"]).toEqual([draftWarning(OLD, "current-draft-v2")]);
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
      expect(added.data["warnings"], name).toEqual([draftWarning(name, "notes")]);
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

describe("a base draft is the version of the piece to rewrite (D-24)", () => {
  const BASE = "about-draft-v3.md";
  const KEPT = "Every evening, close the laptop on a written next step.";
  const BASE_TEXT = `# About (v3)\n\n${KEPT}\n\nThe person approved this line.\n`;
  const OLD = "about-v1.md";
  const OLD_TEXT = "# About (v1)\n\nAn older try.\n";

  const stepPrompt = (step: string): string =>
    promptOf(
      world,
      listDraftRuns(openProject(world.root), QUICK).find((r) => r.step === step)?.run_id as string,
    );

  test("attached and shown as the base draft, with no warning", () => {
    const added = attach(BASE, BASE_TEXT, "base-draft");
    expect(added.exit).toBe(0);
    expect(added.data["warnings"]).toEqual([]);
    const sha = (added.data["added"] as { sha256: string }[])[0]?.sha256 ?? "";
    const label = `${BASE} (base-draft, ${BASE_TEXT.length} B, sha256 ${sha.slice(0, 12)}): the base draft of this piece; the writer starts from it, keeps every passage the person did not ask to change and lists what it removed or rewrote, and the brief does not cite it`;
    expect(all(added)).toContain(label);
    const show = cmdStory(world.deps, world.root, "show", { story: QUICK, material: [] });
    expect(all(show)).toContain(`material: ${label}`);
  });

  test("story add attaches a base draft the same way", () => {
    const dir = path.join(world.root, "..", "attach");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, BASE), BASE_TEXT);
    const made = cmdStory({ ...world.deps, cwd: dir }, world.root, "add", {
      story: "base-story",
      material: [BASE],
      kind: "base-draft",
    });
    expect(made.exit).toBe(0);
    expect(all(made)).not.toContain("Warning:");
    expect(all(made)).toContain(`${BASE} (base-draft,`);
    expect(readStoryOf(world, "base-story").material?.[0]?.["kind"]).toBe("base-draft");
  });

  test("the brief, the writer and the reviewer are told what it is, under its own heading", async () => {
    attach(BASE, BASE_TEXT, "base-draft");
    draftAgent(world);
    const first = await draft();
    expect(first.exit).toBe(0);
    for (const step of ["brief", "write", "review"]) {
      const prompt = stepPrompt(step);
      expect(prompt, step).toContain("## The base draft of this piece");
      expect(prompt, step).toContain(`- base-draft: input \`material/${BASE}\``);
      expect(prompt, step).toContain(
        "The person chose this version of the piece as the base: it is to be rewritten, not replaced.",
      );
      expect(prompt, step).not.toContain("## An earlier draft of this piece");
      const material = prompt.slice(
        prompt.indexOf("## Material"),
        prompt.indexOf("## The base draft"),
      );
      expect(material, step).not.toContain(BASE);
    }
    expect(stepPrompt("write")).toContain(
      "Start from it and revise it. Keep every passage the person did not ask to change as it is written;",
    );
    expect(stepPrompt("write")).toContain("give every variant `changes_from_base`");
    expect(stepPrompt("write")).toContain('"changes_from_base":[{"passage"');
    expect(stepPrompt("review")).toContain(
      "Every variant is a revision of this draft. Compare each one with it, passage by passage.",
    );
    expect(stepPrompt("review")).toContain('"base_draft":[{"variant"');
    expect(stepPrompt("review")).toContain(
      "The writer listed no change to the base draft in any variant.",
    );
    expect(stepPrompt("brief")).toContain(
      "Do not cite it as the passage that explains a claim: the host turns a claim whose passage is in it into a gap.",
    );
    // The writer's list reaches the person with the round, in the writer's words.
    const round = all(first);
    expect(round).toContain("The writer says this variant kept every passage of the base draft.");
    expect(round).toContain("What each variant kept and dropped of the base draft:");
  });

  test("the reviewer is told which listed passages are not in the base draft", async () => {
    attach(BASE, BASE_TEXT, "base-draft");
    draftAgent(world, {
      baseChanges: (i) =>
        i === 0
          ? [
              { passage: KEPT, change: "rewritten", why: "the goal asks for a warmer opening" },
              { passage: "A line nobody wrote.", change: "removed", why: "too long" },
            ]
          : [],
    });
    const result = await draft();
    expect(result.exit).toBe(0);
    const review = stepPrompt("review");
    expect(review).toContain(
      "The writer listed 2 change(s) to the base draft. The host looked each passage up in its own copy of the base draft; 1 of them are not in it as written:",
    );
    expect(review).toContain('- v1: "A line nobody wrote." (removed): not in the base draft');
    expect(all(result)).toContain(`  - rewritten: "${KEPT}" — the goal asks for a warmer opening`);
  });

  test("a writer that leaves out changes_from_base is rejected; so is a review with no base_draft notes", async () => {
    attach(BASE, BASE_TEXT, "base-draft");
    draftAgent(world, { noBaseChanges: true });
    expect(await code(() => draft())).toBe("draft_step_rejected/1");
    const write = listDraftRuns(openProject(world.root), QUICK).find((r) => r.step === "write");
    expect(write?.problems).toContain(
      "variants[0] needs changes_from_base: a list of the passages of the base draft it removed or substantially rewrote, each with why (an empty list when it kept them all)",
    );
    draftAgent(world, { baseDraftNote: null });
    expect(await code(() => draft())).toBe("draft_step_rejected/1");
    const review = listDraftRuns(openProject(world.root), QUICK).find((r) => r.step === "review");
    expect(review?.problems).toContain(
      "base_draft must be a list: one note per variant on how it treated the base draft",
    );
  });

  test("a story with only a base draft: the brief is told nothing about the subject is attached", async () => {
    const dir = path.join(world.root, "..", "attach");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, BASE), BASE_TEXT);
    cmdStory({ ...world.deps, cwd: dir }, world.root, "add", {
      story: "base-story",
      topic: "One habit",
      material: [BASE],
      kind: "base-draft",
    });
    draftAgent(world);
    expect((await cmdDraft(world.deps, world.root, "base-story", { dryRun: false })).exit).toBe(0);
    const brief = promptOf(
      world,
      listDraftRuns(openProject(world.root), "base-story").find((r) => r.step === "brief")
        ?.run_id as string,
    );
    expect(brief).toContain(
      "None about the subject is attached: only the base draft below, which is the piece's own text and explains nothing.",
    );
    expect(brief).not.toContain("None is attached: the piece will be written from the topic");
  });

  test("without a base draft nothing of it is asked for", async () => {
    draftAgent(world);
    expect((await draft()).exit).toBe(0);
    expect(stepPrompt("write")).not.toContain("changes_from_base");
    expect(stepPrompt("review")).not.toContain("base_draft");
  });

  test("a second base draft is refused, exit 2, and nothing is written", async () => {
    attach(BASE, BASE_TEXT, "base-draft");
    const before = readStoryOf(world, QUICK);
    expect(await code(() => attach("about-v4.md", "# v4\n\nAnother.\n", "base-draft"))).toBe(
      "base_draft_twice/2",
    );
    let message = "";
    try {
      attach("about-v4.md", "# v4\n\nAnother.\n", "base-draft");
    } catch (error) {
      message = (error as Error).message;
    }
    {
      expect(message).toContain(
        `Story ${QUICK} can have one base-draft, and this would give it 2: "${BASE}", "about-v4.md". Nothing was attached.`,
      );
      expect(message).toContain(`bungo story remove-material --story ${QUICK} <name>`);
    }
    expect(readStoryOf(world, QUICK)).toEqual(before);
    const copies = fs.readdirSync(path.join(world.root, ...materialRel(QUICK).split("/")));
    expect(copies.some((f) => f.endsWith("about-v4.md"))).toBe(false);
    // Two at once are refused the same way.
    const dir = path.join(world.root, "..", "attach");
    fs.writeFileSync(path.join(dir, "a.md"), "a\n");
    fs.writeFileSync(path.join(dir, "b.md"), "b\n");
    expect(
      await code(() =>
        cmdStory({ ...world.deps, cwd: dir }, world.root, "add", {
          story: "base-story",
          material: ["a.md", "b.md"],
          kind: "base-draft",
        }),
      ),
    ).toBe("base_draft_twice/2");
    expect(fs.existsSync(path.join(world.root, "story-ledger", "stories", "base-story.json"))).toBe(
      false,
    );
  });

  test("attaching the same base draft again changes nothing", () => {
    attach(BASE, BASE_TEXT, "base-draft");
    const again = attach(BASE, BASE_TEXT, "base-draft");
    expect(again.exit).toBe(0);
    expect(again.data["added"]).toEqual([]);
  });

  for (const [first, second] of [
    ["prior-draft", "base-draft"],
    ["base-draft", "prior-draft"],
  ] as const) {
    test(`a ${second} next to a ${first} is refused, and the error says they mean opposite things`, () => {
      attach(
        first === "base-draft" ? BASE : OLD,
        first === "base-draft" ? BASE_TEXT : OLD_TEXT,
        first,
      );
      const before = readStoryOf(world, QUICK);
      let message = "";
      try {
        attach(
          second === "base-draft" ? BASE : OLD,
          second === "base-draft" ? BASE_TEXT : OLD_TEXT,
          second,
        );
      } catch (error) {
        expect(error).toBeInstanceOf(BungoError);
        expect((error as BungoError).code).toBe("draft_kinds_mixed");
        expect((error as BungoError).exit).toBe(2);
        message = (error as Error).message;
      }
      expect(message).toContain(
        `Story ${QUICK} cannot have a base-draft ("${BASE}") and a prior-draft ("${OLD}") at once. Nothing was attached.`,
      );
      expect(message).toContain(
        "They mean opposite things. A base-draft is the version of the piece to rewrite: the writer starts from it and keeps every passage the person did not ask to change. A prior-draft is an earlier version the writer must not copy.",
      );
      expect(message).toContain(`bungo story remove-material --story ${QUICK} <name>`);
      expect(readStoryOf(world, QUICK)).toEqual(before);
    });
  }

  test("the same bytes attached again under the other draft kind are refused, not silently skipped", async () => {
    attach(BASE, BASE_TEXT, "prior-draft");
    expect(await code(() => attach(BASE, BASE_TEXT, "base-draft"))).toBe("draft_kinds_mixed/2");
  });

  test("a layer that names a base draft next to a prior draft stops the round, exit 2", async () => {
    attach(OLD, OLD_TEXT, "prior-draft");
    const rel = "base-draft-from-layer.md";
    fs.writeFileSync(path.join(world.root, rel), BASE_TEXT);
    editLayer(world, `story/${QUICK}.json`, (layer) => {
      layer["material"] = [
        ...((layer["material"] as unknown[]) ?? []),
        { path: rel, kind: "base-draft" },
      ];
    });
    draftAgent(world);
    expect(await code(() => draft())).toBe("draft_kinds_mixed/2");
  });

  test("a file attached as base-draft never warns, whatever its name", () => {
    for (const [i, name] of ["about-draft-v2.md", "草稿.md"].entries()) {
      if (i > 0)
        cmdStory(world.deps, world.root, "remove-material", {
          story: QUICK,
          material: ["about-draft-v2.md"],
        });
      const added = attach(name, `# ${name}\n\nThe version to rewrite.\n`, "base-draft");
      expect(added.exit, name).toBe(0);
      expect(added.data["warnings"], name).toEqual([]);
    }
  });
});
