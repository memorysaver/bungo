/**
 * D-59: principle convergence offered after the steps that add the person's
 * words, conflicts declared and discussed before any keep or drop, a verdict
 * per edit, and the principles audit. Every word a person says here is
 * invented for the test.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdAccept,
  cmdDirection,
  cmdDraft,
  cmdFeel,
  cmdLock,
  cmdNext,
  cmdSetup,
  type CommandResult,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { loadAnyRun, type SetupRunFile, stateFile } from "../../src/host/runs.ts";
import {
  assistAndCollect,
  draftAgent,
  editShared,
  makeWorld,
  principlesReview,
  QUICK,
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

const FLOOR = "house/fact-floor";
const READER = "house/reader-first";
const CHAT = "chat";
const all = (result: CommandResult): string => result.text.join("\n");
const setupFile = (name: string): string => path.join(world.root, "story-rules", "setup", name);
const readSetup = <T>(name: string): T => JSON.parse(fs.readFileSync(setupFile(name), "utf8")) as T;
const floorFile = (): string =>
  path.join(world.root, "story-rules", "skills", "fact-floor", "SKILL.md");
const setupRun = (runId: string): SetupRunFile =>
  loadAnyRun(openProject(world.root), runId) as SetupRunFile;
const packetJson = <T>(runId: string, rel: string): T =>
  JSON.parse(
    fs.readFileSync(path.join(setupRun(runId).run_dir, "packet", ...rel.split("/")), "utf8"),
  ) as T;

async function code(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

async function failure(fn: () => unknown): Promise<BungoError> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  throw new Error("expected a BungoError");
}

const draft = (): Promise<CommandResult> =>
  cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
const feel = (words: string): Promise<CommandResult> => {
  world.human.answers.push(words, "", "y");
  return cmdFeel(world.deps, world.root, QUICK);
};
const direction = (
  words: string,
  extra: { houseRule?: boolean; story?: string } = {},
): Promise<CommandResult> =>
  cmdDirection(world.deps, world.root, extra.story ?? QUICK, {
    decidedBy: "person",
    relayedFrom: CHAT,
    verbatim: words,
    ...(extra.houseRule === true ? { houseRule: true } : {}),
  });
const next = (story = QUICK): CommandResult => cmdNext(world.deps, world.root, story);
const status = (): Promise<CommandResult> => cmdSetup(world.deps, world.root, "status", {});
const propose = (edits: (run: SetupRunFile) => unknown[]) =>
  assistAndCollect(world, "principles", "principles-proposal.json", (run) => ({
    schema: "bungo-principles-proposal/v1",
    edits: edits(run),
  }));
const review = (fail: readonly string[] = []) =>
  assistAndCollect(world, "principles-review", "review.json", (run) => principlesReview(run, fail));
const add = (id: string, text: string, because: string[], extra: Record<string, unknown> = {}) => ({
  id,
  skill: FLOOR,
  change: "add",
  text,
  because,
  conflicts: [],
  scope: "project",
  note: "what the person said",
  ...extra,
});
const directionRefs = (run: SetupRunFile): string[] =>
  (run.context.entries ?? []).filter((e) => e.startsWith("direction/"));
const reactionIds = (run: SetupRunFile): string[] =>
  (run.context.entries ?? []).filter((e) => !e.startsWith("direction/"));

describe("the offer: after feel and the person's direction, named by next and setup status", () => {
  test("feel offers convergence; a draft round does not; the project can switch the offer off and keep the count", async () => {
    draftAgent(world);
    const round = await draft();
    expect(all(round)).not.toContain("Principle convergence pending");
    const reacted = await feel("Too many hedges in the middle.");
    expect(all(reacted)).toContain(
      "Principle convergence pending: 1 piece of the person's words on record that no principles update has answered (1 reaction).",
    );
    expect(all(reacted)).toContain(
      "bungo does it by itself when the person accepts the piece. To have it now: bungo setup converge",
    );
    const shown = next();
    expect(all(shown)).toContain("Principle convergence pending");
    expect(shown.data["principles_convergence"]).toMatchObject({
      pending: { total: 1, reactions: [expect.any(String)] },
      stage: { kind: "none" },
      between_pieces: false,
    });

    editShared(world, (layer) => {
      layer["compounding"] = { offer_on_iterate: false };
    });
    await draft();
    const quiet = await feel("Still a hedge in the close.");
    expect(all(quiet)).not.toContain("Principle convergence pending");
    expect(all(quiet)).toContain("Voice log: 2 reaction(s) since the last principles update.");
    expect(all(next())).not.toContain("Principle convergence pending");
    expect(next().data["principles_convergence"]).toEqual({ offer_on_iterate: false });
    const report = await status();
    expect(all(report)).toContain(
      "principle convergence: 2 of the person's words pending (no principles update answered them); the offer after feel and direction is switched off",
    );
    expect(report.data["principles_convergence"]).toMatchObject({
      pending: { total: 2 },
      offer_on_iterate: false,
    });
  });

  test("the person's direction is an input of the principles task; an agent's is not", async () => {
    await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "helper-agent",
      text: "Use shorter paragraphs.",
    });
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "principles" })),
    ).toBe("no_reactions/3");
    const given = await direction("Say each fact once, never twice.");
    expect(all(given)).toContain(
      "Principle convergence pending: 1 piece of the person's words on record that no principles update has answered (1 direction).",
    );
    const material = (readStoryOf(world, QUICK).material ?? []).at(-1) as { name: string };
    const ref = `direction/${QUICK}/${material.name}`;

    const proposal = await propose((run) => [add("e1", "Say a fact once.", directionRefs(run))]);
    expect(proposal.collected.exit).toBe(0);
    const run = setupRun(proposal.runId);
    expect(run.context.entries).toEqual([ref]);
    const handed = packetJson<{
      directions: { ref: string; words: string; house_rule: boolean }[];
    }>(proposal.runId, "inputs/person-directions.json");
    expect(handed.directions).toEqual([
      expect.objectContaining({
        ref,
        words: "Say each fact once, never twice.",
        house_rule: false,
      }),
    ]);
    // The agent's direction is not handed in, and the composing layers are.
    expect(JSON.stringify(handed)).not.toContain("shorter paragraphs");
    const scope = packetJson<{
      skills: { id: string; composed_by: { layer: string; scope: string }[] }[];
    }>(proposal.runId, "inputs/principles-scope.json");
    expect(scope.skills.find((s) => s.id === FLOOR)?.composed_by).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ layer: "shared", scope: "project" }),
        expect.objectContaining({ layer: "shared", scope: "genre", genre: "explainer" }),
      ]),
    );
    expect(fs.readFileSync(path.join(run.run_dir, "packet", "prompt.md"), "utf8")).toContain(
      "person-directions",
    );

    const reviewed = await review();
    expect(
      fs.existsSync(
        path.join(setupRun(reviewed.runId).run_dir, "packet", "inputs", "person-directions.json"),
      ),
    ).toBe(true);
    const kept = await cmdSetup(world.deps, world.root, "principles", {
      relayedFrom: CHAT,
      keepText: [`add to ${FLOOR}: Say a fact once.`],
      verbatim: "Yes, that one.",
    });
    expect(kept.exit).toBe(0);
    const updates = readSetup<{ updates: { entries: string[] }[] }>("principles-updates.json");
    expect(updates.updates[0]?.entries).toEqual([ref]);
    expect(all(next())).not.toContain("Principle convergence pending");
  });

  test("a reviewed proposal is offered between pieces; inside a piece only the house-rule mark brings it forward", async () => {
    expect(
      await code(() =>
        cmdDirection(world.deps, world.root, QUICK, {
          decidedBy: "helper-agent",
          text: "Change the rule.",
          houseRule: true,
        }),
      ),
    ).toBe("house_rule_person_only/2");
    draftAgent(world);
    await draft();
    await feel("Too formal for this channel.");
    await propose((run) => [add("e1", "Write as people talk.", reactionIds(run))]);
    await review();
    // Inside the piece: announced, not offered.
    expect(all(next())).toContain(
      "A reviewed proposal is drafted. It is offered between pieces (after this piece is accepted, or on a story with no round yet)",
    );
    // On a story with no round yet it is offered.
    expect(all(next("demo-story"))).toContain(
      "A reviewed proposal waits for the person to keep or drop each edit: bungo setup principles",
    );
    // The person's direction without the mark keeps the boundary.
    const plain = await direction("Use plain words everywhere, not only here.");
    expect(all(plain)).toContain("It is offered between pieces");
    // Given again with the mark, the mark is added to the same direction. The
    // drafted proposal was not made from it, so it does not lift the boundary.
    const marked = await direction("Use plain words everywhere, not only here.", {
      houseRule: true,
    });
    expect(marked.data["house_rule_marked"]).toBe(true);
    expect(all(marked)).toContain("the house-rule mark on the person's direction");
    expect(all(marked)).toContain("It is offered between pieces");
    expect(all(marked)).not.toContain("asked, in a direction marked as a house rule");
    expect(all(marked)).toContain(
      "is not in the drafted proposal, or was marked after it was drafted",
    );
    expect(all(marked)).toContain("A new proposal takes it: bungo setup assist principles");
    const material = (readStoryOf(world, QUICK).material ?? []).filter(
      (m) => m.kind === "direction",
    );
    expect(material).toHaveLength(1);
    expect((material[0]?.["house_rule"] as { source: unknown } | undefined)?.source).toMatchObject({
      kind: "relayed",
      said_at: CHAT,
    });
    // A proposal made from the marked direction is offered inside this piece.
    await propose((run) => [add("e2", "Use plain words.", run.context.entries ?? [])]);
    await review();
    const inside = all(next());
    expect(inside).toContain("waits for the person to keep or drop each edit");
    expect(inside).toContain("asked, in a direction marked as a house rule");
    const again = await direction("Use plain words everywhere, not only here.", {
      houseRule: true,
    });
    expect(all(again)).toContain("Nothing new");
    expect(all(again)).toContain("marked as a house rule");
  });

  test("accept makes no second proposal while one waits; once the piece is accepted, next offers it (D-107)", async () => {
    draftAgent(world);
    await draft();
    await feel("Too formal.");
    await propose((run) => [add("e1", "Write as people talk.", reactionIds(run))]);
    await review();
    expect(all(next())).toContain("A reviewed proposal is drafted. It is offered between pieces");
    const accepted = await cmdAccept(world.deps, world.root, QUICK, {
      variant: "v1",
      relayedFrom: CHAT,
      verbatim: "The first one.",
    });
    expect(all(accepted)).toContain(
      "A principles proposal from before still waits for the person's answer (bungo setup principles), so no new one was made.",
    );
    expect(accepted.data["principles_convergence"]).toMatchObject({ state: "waiting" });
    const after = next();
    expect(all(after)).toContain(
      "A reviewed proposal waits for the person to keep or drop each edit: bungo setup principles",
    );
    expect(after.data["principles_convergence"]).toMatchObject({
      between_pieces: true,
      stage: { kind: "ready" },
    });
  });

  test("a house-rule direction on one story lifts the boundary for no other story", async () => {
    draftAgent(world);
    await draft();
    await feel("Too formal.");
    await direction("Plain words in every piece, as a rule.", {
      houseRule: true,
      story: "demo-story",
    });
    await propose((run) => [add("e1", "Use plain words.", run.context.entries ?? [])]);
    await review();
    // quick-story is inside a piece: the mark given for demo-story does not bring the list forward here.
    const here = all(next());
    expect(here).toContain("A reviewed proposal is drafted. It is offered between pieces");
    expect(here).not.toContain("asked, in a direction marked as a house rule");
    expect(next().data["principles_convergence"]).toMatchObject({
      house_rule: { in_proposal: [], not_in_proposal: [] },
    });
  });

  test("marking a direction an update already answered makes it pending again", async () => {
    await direction("Say each fact once.");
    await propose((run) => [add("e1", "Say a fact once.", directionRefs(run))]);
    await review();
    await cmdSetup(world.deps, world.root, "principles", {
      relayedFrom: CHAT,
      keepText: [`add to ${FLOOR}: Say a fact once.`],
      verbatim: "Yes.",
    });
    expect(all(next())).not.toContain("Principle convergence pending");
    const marked = await direction("Say each fact once.", { houseRule: true });
    expect(all(marked)).toContain("(1 direction)");
    expect(all(marked)).toContain("Next for it: bungo setup converge");
    cmdLock(world.deps, world.root, { check: false });
    const again = await propose((run) => [
      add("e2", "Say a fact once, as a house rule.", directionRefs(run)),
    ]);
    expect(again.collected.exit).toBe(0);
    expect(directionRefs(setupRun(again.runId))).toHaveLength(1);
  });
});

describe("conflicts and scope are declared, looked up, and checked before review", () => {
  beforeEach(async () => {
    await direction("Never hedge a fact.");
  });

  test("an edit without its declarations, or quoting a passage that is not there, is rejected at collect", async () => {
    const bare = await propose((run) => [
      {
        id: "e1",
        skill: FLOOR,
        change: "add",
        text: "No hedges.",
        because: directionRefs(run),
        note: "n",
      },
    ]);
    expect(bare.collected.exit).toBe(1);
    expect(all(bare.collected)).toContain("conflicts must be a list");
    expect(all(bare.collected)).toContain(
      "scope must be one of project, brand, genre, series, story",
    );
    const missing = await propose((run) => [
      add("e1", "No hedges.", directionRefs(run), {
        conflicts: [{ skill: FLOOR, quote: "a passage nobody wrote", kind: "duplicates" }],
      }),
    ]);
    expect(missing.collected.exit).toBe(1);
    expect(all(missing.collected)).toContain('is not in "house/fact-floor" word for word');
  });

  test("an edit that changes what a passage asks has to change the passage, itself or through a linked edit", async () => {
    const unlinked = await propose((run) => [
      add("e1", "Keep every fact as wide as it is said.", directionRefs(run), {
        conflicts: [{ skill: FLOOR, quote: "narrow the sentence", kind: "contradicts" }],
      }),
    ]);
    expect(unlinked.collected.exit).toBe(1);
    expect(all(unlinked.collected)).toContain("has to change it");
    const linked = await propose((run) => [
      add("e1", "Cut a fact you cannot source.", directionRefs(run), {
        conflicts: [
          { skill: FLOOR, quote: "narrow the sentence", kind: "contradicts", edit: "e2" },
        ],
      }),
      {
        ...add("e2", "", directionRefs(run)),
        change: "remove",
        text: undefined,
        find: "Otherwise narrow the sentence or",
      },
    ]);
    expect(linked.collected.exit).toBe(0);
  });
});

describe("a verdict per edit: one edit is held back on its own", () => {
  test("the edits that pass are offered, the failed one is shown with its findings, and the words only it rests on stay pending", async () => {
    draftAgent(world);
    await draft();
    await feel("Too many hedges.");
    await direction("Name the source in the sentence.");
    const proposal = await propose((run) => [
      add("e1", "Say a thing once.", reactionIds(run)),
      add("e2", "Every fact names its source inline.", directionRefs(run)),
    ]);
    // A review without per-edit verdicts is rejected.
    const flat = await assistAndCollect(world, "principles-review", "review.json", (run) => {
      const { edits: _drop, ...rest } = principlesReview(run) as Record<string, unknown>;
      return rest;
    });
    expect(flat.collected.exit).toBe(1);
    expect(all(flat.collected)).toContain("edits must be a list");
    const reviewed = await review(["e2"]);
    expect(reviewed.collected.exit).toBe(0);
    expect(all(reviewed.collected)).toContain("passed 1 of 2: e1");
    expect(all(reviewed.collected)).toContain("Held back, not shown to the person (e2)");

    world.human.said.length = 0;
    world.human.answers.push("y", "y");
    const kept = await cmdSetup(world.deps, world.root, "principles", {});
    const said = world.human.said.join("\n");
    expect(said).toContain("e1: add in house/fact-floor");
    expect(said).not.toContain("e2: add in");
    expect(said).toContain("held back by the review, not offered: e2");
    expect(all(kept)).toContain("they stay pending, and the next proposal is given those edits");
    const update = readSetup<{
      updates: { entries: string[]; held_back: { id: string }[]; edits: { id: string }[] }[];
    }>("principles-updates.json").updates[0];
    expect(update?.edits.map((e) => e.id)).toEqual(["e1"]);
    expect(update?.held_back.map((h) => h.id)).toEqual(["e2"]);
    const handed = setupRun(proposal.runId).context.entries ?? [];
    expect(update?.entries).toEqual(handed.filter((e) => !e.startsWith("direction/")));
    // The direction only e2 rested on is still pending, and e2 goes to the next proposal.
    expect(all(next())).toContain("(1 direction)");
    cmdLock(world.deps, world.root, { check: false });
    const second = await propose((run) => [add("e3", "Name the source.", directionRefs(run))]);
    const earlier = packetJson<{
      proposals: { proposal: { edits: { id: string }[] }; findings: { target: string }[] }[];
    }>(second.runId, "inputs/earlier-proposals.json");
    expect(earlier.proposals.at(-1)?.proposal.edits.map((e) => e.id)).toEqual(["e2"]);
    expect(earlier.proposals.at(-1)?.findings.map((f) => f.target)).toEqual(["e2"]);
  });

  test("linked edits share the review's outcome: when one fails, neither is offered", async () => {
    await direction("Facts are cut, not narrowed.");
    await propose((run) => [
      add("e1", "Cut a fact you cannot source.", directionRefs(run), {
        conflicts: [
          { skill: FLOOR, quote: "narrow the sentence", kind: "contradicts", edit: "e2" },
        ],
      }),
      {
        ...add("e2", "", directionRefs(run)),
        change: "remove",
        text: undefined,
        find: "Otherwise narrow the sentence or",
      },
      add("e3", "Say a thing once.", directionRefs(run)),
    ]);
    const reviewed = await review(["e2"]);
    expect(all(reviewed.collected)).toContain("passed 1 of 3: e3");
    // The conflict of an edit that failed with its link is not copied: nobody is asked about it.
    expect(fs.existsSync(setupFile("principle-conflicts.json"))).toBe(false);
    world.human.interactive = false;
    const listed = await failure(() => cmdSetup(world.deps, world.root, "principles", {}));
    expect((listed.details as { items: { id: string }[] }).items.map((i) => i.id)).toEqual(["e3"]);
    expect((listed.details as { held_back: string[] }).held_back).toEqual(["e1", "e2"]);
  });
});

describe("a declared conflict goes to the person first; a duplicate is settled without discussion", () => {
  const E1 = `replace in ${FLOOR}: Otherwise narrow the sentence or -> Otherwise cut the sentence or`;
  const E2 = `add to ${FLOOR}: A fact needs a source.`;
  async function conflicted(): Promise<string> {
    await direction("Cut an unsourced fact, do not soften it.");
    await propose((run) => [
      {
        ...add("e1", "Otherwise cut the sentence or", directionRefs(run), {
          conflicts: [{ skill: FLOOR, quote: "narrow the sentence", kind: "narrows" }],
        }),
        change: "replace",
        find: "Otherwise narrow the sentence or",
      },
      add("e2", "A fact needs a source.", directionRefs(run), {
        conflicts: [
          { skill: FLOOR, quote: "A factual sentence is acceptable", kind: "duplicates" },
        ],
      }),
    ]);
    const reviewed = await review();
    expect(all(reviewed.collected)).toContain(
      "1 declared conflict(s) with principles on record go to the person first",
    );
    expect(all(reviewed.collected)).toContain("1 declared duplicate(s) of a passage on record");
    const flags = readSetup<{ flags: { id: string; kind: string; discuss: boolean }[] }>(
      "principle-conflicts.json",
    ).flags;
    expect(flags.map((f) => [f.kind, f.discuss])).toEqual([
      ["narrows", true],
      ["duplicates", false],
    ]);
    return (flags[0] as { id: string }).id;
  }

  test("the keep/drop list waits for the person's decision, recorded in its own file; then the same proposal resumes", async () => {
    const id = await conflicted();
    const held = await failure(() => cmdSetup(world.deps, world.root, "principles", {}));
    expect(`${held.code}/${held.exit}`).toBe("conflicts_undecided/3");
    expect(held.message).toContain('on record, house/fact-floor:\n        "narrow the sentence"');
    expect(held.message).toContain("the new requirement: replace in house/fact-floor");
    expect(held.message).toContain('"Cut an unsourced fact, do not soften it."');
    expect(held.message).not.toContain("A factual sentence is acceptable");
    expect(all(await status())).toContain("principle conflicts: 1 declared by reviewed edits");
    expect(all(next())).toContain("declares 1 conflict with principles on record");

    const decided = await cmdSetup(world.deps, world.root, "decide", {
      flag: id.slice(0, 12),
      relayedFrom: CHAT,
      verbatim: "Cutting wins over narrowing.",
    });
    expect(decided.exit).toBe(0);
    expect(all(decided)).toContain("the same proposal resumes");
    expect(
      readSetup<{ decisions: { flag_id: string; verbatim: string }[] }>(
        "principle-conflict-decisions.json",
      ).decisions,
    ).toEqual([expect.objectContaining({ flag_id: id, verbatim: "Cutting wins over narrowing." })]);
    // Not voice-log material: the voice check's decisions file is untouched.
    expect(fs.existsSync(setupFile("voice-check-decisions.json"))).toBe(false);
    expect(
      await code(() =>
        cmdSetup(world.deps, world.root, "decide", {
          flag: id.slice(0, 12),
          relayedFrom: CHAT,
          verbatim: "Again.",
        }),
      ),
    ).toBe("flag_decided/2");
    const revised = await cmdSetup(world.deps, world.root, "decide", {
      flag: id.slice(0, 12),
      supersede: true,
      relayedFrom: CHAT,
      verbatim: "Cut it, always.",
    });
    expect(revised.data["supersedes"]).toEqual(expect.any(String));

    world.human.interactive = false;
    const listing = await failure(() => cmdSetup(world.deps, world.root, "principles", {}));
    expect(listing.message).toContain(
      'the person decided (relayed from "chat"): "Cut it, always."',
    );
    expect(listing.message).toContain("(noted; settled without discussion)");
    expect(listing.message).toContain("can only be kept or dropped, not reworded");
    expect(
      await code(() =>
        cmdSetup(world.deps, world.root, "principles", {
          relayedFrom: CHAT,
          editText: [`${E1}=Otherwise drop it or`],
          verbatim: "Like this.",
        }),
      ),
    ).toBe("edit_locked/2");
    const kept = await cmdSetup(world.deps, world.root, "principles", {
      relayedFrom: CHAT,
      keepText: [E1, E2],
      verbatim: "Both.",
    });
    expect(kept.exit).toBe(0);
    const text = fs.readFileSync(floorFile(), "utf8");
    expect(text).toContain("Otherwise cut the sentence or");
    expect(text).not.toContain("narrow the sentence");
    expect(text).toContain("A fact needs a source.");
  });
});

describe("rewording an edit in setup principles", () => {
  test("the person's wording replaces the proposed text, is kept as theirs, and is what the host writes", async () => {
    await direction("One idea per paragraph.");
    await propose((run) => [
      add("e1", "Give each paragraph one idea.", directionRefs(run)),
      add("e2", "Keep paragraphs short.", directionRefs(run)),
    ]);
    await review();
    const reworded = await cmdSetup(world.deps, world.root, "principles", {
      relayedFrom: CHAT,
      editText: [`add to ${FLOOR}: Give each paragraph one idea.=One paragraph, one idea.`],
      verbatim: "Put it my way: one paragraph, one idea.",
    });
    expect(all(reworded)).toContain("e1 in their wording");
    expect(fs.readFileSync(floorFile(), "utf8")).toContain("One paragraph, one idea.");
    expect(fs.readFileSync(floorFile(), "utf8")).not.toContain("Keep paragraphs short.");
    const edit = readSetup<{
      updates: {
        edits: {
          id: string;
          text: string;
          proposed_text: string;
          edited: boolean;
          confirmed: boolean;
        }[];
      }[];
    }>("principles-updates.json").updates[0]?.edits[0];
    expect(edit).toMatchObject({
      id: "e1",
      text: "One paragraph, one idea.",
      proposed_text: "Give each paragraph one idea.",
      edited: true,
      confirmed: true,
    });
  });

  test("at a terminal [e] takes the person's own wording", async () => {
    await direction("Short sentences in the close.");
    await propose((run) => [add("e1", "End with short sentences.", directionRefs(run))]);
    await review();
    world.human.answers.push("e", "Close short.", "y");
    await cmdSetup(world.deps, world.root, "principles", {});
    expect(fs.readFileSync(floorFile(), "utf8")).toContain("Close short.");
  });
});

describe("the principles audit: one verdict per section, findings decided by the person", () => {
  type Scope = {
    sections: { id: string; skill: string; heading: string; text: string }[];
    basis: unknown[];
  };
  const audit = (verdicts: (scope: Scope) => unknown[]) =>
    assistAndCollect(world, "principles-audit", "principles-audit.json", (run) => {
      const scope = JSON.parse(
        fs.readFileSync(
          path.join(run.run_dir, "packet", "inputs", "principles-audit-scope.json"),
          "utf8",
        ),
      ) as Scope;
      return { schema: "bungo-principles-audit/v1", verdicts: verdicts(scope) };
    });
  const coherent = (s: Scope["sections"][number]) => ({
    section_id: s.id,
    verdict: "coherent",
    quote:
      s.text
        .split("\n")
        .find((l) => l.trim() !== "")
        ?.trim() ?? "",
    note: "holds",
  });
  const findings = (scope: Scope) => {
    const floor = scope.sections.find((s) => s.skill === FLOOR) as Scope["sections"][number];
    const reader = scope.sections.find((s) => s.skill === READER) as Scope["sections"][number];
    return scope.sections.map((s) =>
      s.id === floor.id
        ? {
            section_id: s.id,
            verdict: "scope_too_wide",
            quote: "A factual sentence is acceptable",
            note: "written for one series",
          }
        : s.id === reader.id
          ? {
              section_id: s.id,
              verdict: "no_person_words",
              quote: coherent(s).quote,
              note: "no words of the person's behind it",
            }
          : coherent(s),
    );
  };

  test("an audit that misses a section or misquotes one is rejected; a whole one records its findings and writes nothing else", async () => {
    const before = fs.readFileSync(floorFile(), "utf8");
    const short = await audit((scope) => scope.sections.slice(1).map(coherent));
    expect(short.collected.exit).toBe(1);
    expect(all(short.collected)).toContain("has no verdict");
    const misquoted = await audit((scope) =>
      scope.sections.map((s, i) =>
        i === 0 ? { ...coherent(s), quote: "words not in it" } : coherent(s),
      ),
    );
    expect(misquoted.collected.exit).toBe(1);
    expect(all(misquoted.collected)).toContain("word for word");

    const run = await audit(findings);
    expect(run.collected.exit).toBe(0);
    expect(setupRun(run.runId).role).toBe("reviewer");
    const prompt = fs.readFileSync(
      path.join(setupRun(run.runId).run_dir, "packet", "prompt.md"),
      "utf8",
    );
    expect(prompt).toContain("## Scope of this audit");
    expect(prompt).not.toContain("voice sentence");
    expect(prompt).toContain("do not settle it: the person decides");
    const record = readSetup<{ findings: { id: string; verdict: string; layers?: string[] }[] }>(
      "principles-audit.json",
    );
    expect(record.findings.map((f) => f.verdict)).toEqual(["scope_too_wide", "no_person_words"]);
    expect(record.findings[0]?.layers).toEqual(expect.arrayContaining(["shared"]));
    expect(fs.readFileSync(floorFile(), "utf8")).toBe(before);
    const report = all(await status());
    expect(report).toContain("principles audit: last run");
    expect(report).toContain("2 finding(s), 2 undecided; principles unchanged since");
    const offered = all(next());
    expect(offered).toContain("rest on no words of the person's on record. Each stays as it is");
    expect(offered).toContain("raised 1 finding the person has not decided");
  });

  test("a decision on a finding is an input of the next proposal; agreeing with a principle records its basis; neither is raised again", async () => {
    await audit(findings);
    const [scopeFinding, basisFinding] = readSetup<{ findings: { id: string }[] }>(
      "principles-audit.json",
    ).findings as { id: string }[];
    const scopeId = (scopeFinding as { id: string }).id.slice(0, 12);
    const basisId = (basisFinding as { id: string }).id.slice(0, 12);
    expect(
      await code(() =>
        cmdSetup(world.deps, world.root, "decide", {
          flag: scopeId,
          agree: true,
          relayedFrom: CHAT,
          verbatim: "Fine.",
        }),
      ),
    ).toBe("agree_not_basis/2");
    const decided = await cmdSetup(world.deps, world.root, "decide", {
      flag: scopeId,
      relayedFrom: CHAT,
      verbatim: "That rule is for the short series only.",
    });
    expect(all(decided)).toContain("It is pending for the next principles proposal");
    const agreed = await cmdSetup(world.deps, world.root, "decide", {
      flag: basisId,
      agree: true,
      relayedFrom: CHAT,
      verbatim: "Yes, keep it, I stand by it.",
    });
    expect(agreed.data["agrees"]).toBe(true);
    const decisions = readSetup<{ decisions: { agrees?: boolean }[] }>(
      "principles-audit-decisions.json",
    ).decisions;
    expect(decisions.map((d) => d.agrees === true)).toEqual([false, true]);

    // The decision on the scope finding starts a proposal with no reaction on record.
    const proposal = await propose((run) => {
      const refs = (run.context.entries ?? []).filter((e) => e.startsWith("audit/"));
      return [add("e1", "This holds for the short series.", refs, { scope: "series" })];
    });
    expect(proposal.collected.exit).toBe(0);
    const handed = packetJson<{ decisions: { words: string }[] }>(
      proposal.runId,
      "inputs/audit-decisions.json",
    );
    expect(handed.decisions.map((d) => d.words)).toEqual([
      "That rule is for the short series only.",
    ]);

    // A second audit with the same verdicts raises nothing new, and is shown the person's basis.
    const second = await audit(findings);
    expect(all(second.collected)).toContain(
      "0 not decided yet (2 the person decided before are not raised again)",
    );
    const basis = packetJson<{ basis: { skill: string; agreed: { words: string }[] }[] }>(
      second.runId,
      "inputs/principles-audit-scope.json",
    ).basis;
    expect(basis.find((b) => b.skill === READER)?.agreed.map((a) => a.words)).toEqual([
      "Yes, keep it, I stand by it.",
    ]);
    expect(
      await code(() =>
        cmdSetup(world.deps, world.root, "decide", {
          flag: basisId,
          relayedFrom: CHAT,
          verbatim: "Again.",
        }),
      ),
    ).toBe("flag_decided/2");
    expect(all(next())).not.toContain("rest on no words of the person's");
  });

  test("at a terminal the person agrees with a principle that rests on no words of theirs, and can revise a decision later", async () => {
    await audit(findings);
    const [scopeFinding, basisFinding] = readSetup<{ findings: { id: string }[] }>(
      "principles-audit.json",
    ).findings as { id: string }[];
    world.human.answers.push("y", "It is how I write; keep it.", "y");
    const agreed = await cmdSetup(world.deps, world.root, "decide", {
      flag: (basisFinding as { id: string }).id.slice(0, 12),
    });
    expect(agreed.data["agrees"]).toBe(true);
    expect(world.human.asked.join("\n")).toContain("Do you agree with it as it stands?");
    expect(
      readSetup<{ decisions: { agrees?: boolean; verbatim: string; source: { kind: string } }[] }>(
        "principles-audit-decisions.json",
      ).decisions[0],
    ).toMatchObject({
      agrees: true,
      verbatim: "It is how I write; keep it.",
      source: { kind: "human" },
    });

    const scopeId = (scopeFinding as { id: string }).id.slice(0, 12);
    const first = await cmdSetup(world.deps, world.root, "decide", {
      flag: scopeId,
      relayedFrom: CHAT,
      verbatim: "Narrow it to the short series.",
    });
    const revised = await cmdSetup(world.deps, world.root, "decide", {
      flag: scopeId,
      supersede: true,
      relayedFrom: CHAT,
      verbatim: "Leave it for the whole project after all.",
    });
    expect(revised.data["supersedes"]).toBe(first.data["decision"]);
    expect(all(revised)).toContain("stays on record as superseded");
    // Only the current decision is an input of the next proposal.
    const proposal = await propose((run) => [
      add(
        "e1",
        "It holds for the whole project.",
        (run.context.entries ?? []).filter((e) => e.startsWith("audit/")),
      ),
    ]);
    const handed = packetJson<{ decisions: { words: string }[] }>(
      proposal.runId,
      "inputs/audit-decisions.json",
    );
    expect(handed.decisions.map((d) => d.words)).toEqual([
      "Leave it for the whole project after all.",
    ]);
  });

  test("the audit is given every word of the person's on record, and a conflict or scope verdict comes before no_person_words", async () => {
    await direction("Keep facts narrow to their source.");
    const run = await audit(findings);
    const scope = packetJson<{ person_words: { ref: string; kind: string; words: string }[] }>(
      run.runId,
      "inputs/principles-audit-scope.json",
    );
    expect(scope.person_words).toEqual([
      expect.objectContaining({ kind: "direction", words: "Keep facts narrow to their source." }),
    ]);
    const prompt = fs.readFileSync(
      path.join(setupRun(run.runId).run_dir, "packet", "prompt.md"),
      "utf8",
    );
    expect(prompt).toContain(
      "give the first that fits in this order: contradicts, duplicates, scope_too_wide, scope_too_narrow, stale, no_person_words",
    );
  });

  test("status says the principles changed since the audit as soon as a file changes, before bungo lock", async () => {
    await audit(findings);
    expect(all(await status())).toContain("principles unchanged since");
    fs.appendFileSync(floorFile(), "\nA line added after the audit.\n");
    expect(all(await status())).toContain("principles CHANGED since");
  });
});

describe("review fixes: the conflict gate, the decision, stale and changed proposals (D-59)", () => {
  const NARROW = "Otherwise narrow the sentence or";
  const narrowing = (run: SetupRunFile, text = "Otherwise cut the sentence or") => ({
    ...add("e1", text, run.context.entries ?? [], {
      conflicts: [{ skill: FLOOR, quote: "narrow the sentence", kind: "narrows" }],
    }),
    change: "replace",
    find: NARROW,
  });

  test("the gate reads the reviewed proposal, not only the copy in the setup dir", async () => {
    await direction("Cut an unsourced fact.");
    await propose((run) => [narrowing(run)]);
    await review();
    // The copy of the conflicts is lost (a crash after the review was held, or a revert).
    fs.rmSync(setupFile("principle-conflicts.json"));
    const held = await failure(() => cmdSetup(world.deps, world.root, "principles", {}));
    expect(`${held.code}/${held.exit}`).toBe("conflicts_undecided/3");
    expect(all(await status())).toContain("principle conflicts: 1 declared by reviewed edits");
    expect(all(next())).toContain("declares 1 conflict with principles on record");
    const id = ((held.details as { conflicts: { id: string }[] }).conflicts[0] as { id: string })
      .id;
    const decided = await cmdSetup(world.deps, world.root, "decide", {
      flag: id.slice(0, 12),
      relayedFrom: CHAT,
      verbatim: "Cut it.",
    });
    expect(all(decided)).toContain("the same proposal resumes");
  });

  test("an edit that declares one passage twice is rejected; a duplicate and a change of one passage never pass as a duplicate", async () => {
    await direction("Cut an unsourced fact.");
    const twice = await propose((run) => [
      {
        ...narrowing(run),
        conflicts: [
          { skill: FLOOR, quote: "narrow the sentence", kind: "duplicates" },
          { skill: FLOOR, quote: "narrow the sentence", kind: "narrows" },
        ],
      },
    ]);
    expect(twice.collected.exit).toBe(1);
    expect(all(twice.collected)).toContain("the edit declares this passage already");
  });

  test("the person is shown the old passage, the passage it replaces and the new text in full", async () => {
    await direction("Cut an unsourced fact, and say why.");
    const long = `Otherwise cut the sentence or ${"say plainly where the claim stops and why the source does not reach further, ".repeat(5)}end.`;
    await propose((run) => [narrowing(run, long)]);
    await review();
    const held = await failure(() => cmdSetup(world.deps, world.root, "principles", {}));
    expect(held.message).toContain(
      '        this passage:\n          "Otherwise narrow the sentence or"',
    );
    expect(held.message).toContain(`        with:\n          "${long}"`);
    expect(held.message).toContain('"Cut an unsourced fact, and say why."');
    expect(held.message).not.toContain("…");
  });

  test("decide refuses a declared duplicate, and answers for the proposal waiting now", async () => {
    await direction("A fact needs a source; cut what has none.");
    await propose((run) => [
      add("e1", "A fact needs a source.", run.context.entries ?? [], {
        conflicts: [
          { skill: FLOOR, quote: "A factual sentence is acceptable", kind: "duplicates" },
        ],
      }),
    ]);
    await review();
    const duplicate = readSetup<{ flags: { id: string }[] }>("principle-conflicts.json")
      .flags[0] as { id: string };
    const refused = await failure(() =>
      cmdSetup(world.deps, world.root, "decide", {
        flag: duplicate.id.slice(0, 12),
        relayedFrom: CHAT,
        verbatim: "Fine.",
      }),
    );
    expect(`${refused.code}/${refused.exit}`).toBe("flag_not_found/2");
    expect(refused.message).toContain("declared duplicate");
    expect(fs.existsSync(setupFile("principle-conflict-decisions.json"))).toBe(false);

    // A first proposal raises one conflict; a newer one raises the same and another.
    await propose((run) => [narrowing(run)]);
    await review();
    await propose((run) => [
      narrowing(run),
      {
        ...add(
          "e2",
          "Keep a fact only at the width its source supports.",
          run.context.entries ?? [],
          {
            conflicts: [{ skill: FLOOR, quote: "remove it", kind: "widens" }],
          },
        ),
        change: "replace",
        find: "remove it.",
      },
    ]);
    await review();
    const open = (await failure(() => cmdSetup(world.deps, world.root, "principles", {})))
      .details as { conflicts: { id: string; edit_id: string }[] };
    const shared = open.conflicts.find((c) => c.edit_id === "e1") as { id: string };
    const decided = await cmdSetup(world.deps, world.root, "decide", {
      flag: shared.id.slice(0, 12),
      relayedFrom: CHAT,
      verbatim: "Cutting wins.",
    });
    expect(all(decided)).toContain("1 more conflict(s) of the proposal wait for the person");
    expect(all(decided)).not.toContain("the same proposal resumes");
  });

  test("a proposal made against principles that changed since is not offered; a new one is", async () => {
    await direction("Cut an unsourced fact.");
    await propose((run) => [narrowing(run)]);
    await review();
    fs.appendFileSync(floorFile(), "\nA new line the person wrote by hand.\n");
    cmdLock(world.deps, world.root, { check: false });
    const shown = all(next());
    expect(shown).toContain(
      "made against principle skills, or words of the person's, that changed since",
    );
    expect(shown).toContain("bungo setup converge (a new proposal)");
    expect(shown).not.toContain("declares 1 conflict");
    expect(all(await status())).toContain(
      "proposed principle edits were made against principle skills or words of the person's that changed since",
    );
    expect(next().data["principles_convergence"]).toMatchObject({ stage: { kind: "stale" } });
    // The dead proposal's conflict is not raised in status, and deciding it points to a new proposal.
    const report = await status();
    expect(all(report)).not.toContain("principle conflicts:");
    expect(report.data["principles_convergence"]).toMatchObject({ conflicts_undecided: [] });
    const flag = readSetup<{ flags: { id: string }[] }>("principle-conflicts.json").flags[0] as {
      id: string;
    };
    const decided = await cmdSetup(world.deps, world.root, "decide", {
      flag: flag.id.slice(0, 12),
      relayedFrom: CHAT,
      verbatim: "Cut it.",
    });
    expect(all(decided)).toContain("bungo setup converge (a new proposal)");
    expect(all(decided)).not.toContain("the same proposal resumes");
  });

  test("a proposal whose direction was changed since is refused by its review and by setup principles", async () => {
    await direction("Name the source inline.");
    await propose((run) => [add("e1", "Every fact names its source inline.", directionRefs(run))]);
    const material = (readStoryOf(world, QUICK).material ?? []).at(-1) as { path: string };
    const file = path.join(world.root, ...material.path.split("/"));
    const words = fs.readFileSync(file, "utf8");
    fs.writeFileSync(file, "Other words.\n");
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "principles-review" })),
    ).toBe("principles_inputs_changed/4");
    expect(next().data["principles_convergence"]).toMatchObject({ stage: { kind: "stale" } });
    // The same words again: the proposal is whole, and is reviewed.
    fs.writeFileSync(file, words);
    expect((await review()).collected.exit).toBe(0);
    fs.writeFileSync(file, "Other words.\n");
    const refused = await failure(() => cmdSetup(world.deps, world.root, "principles", {}));
    expect(`${refused.code}/${refused.exit}`).toBe("principles_inputs_changed/4");
    expect(refused.message).toContain(`direction/${QUICK}/`);
  });

  test("the reviewer is not asked to declare conflicts with the voice, which it is not given", async () => {
    await direction("Short sentences.");
    await propose((run) => [add("e1", "Keep sentences short.", directionRefs(run))]);
    const reviewed = await review();
    const prompt = fs.readFileSync(
      path.join(setupRun(reviewed.runId).run_dir, "packet", "prompt.md"),
      "utf8",
    );
    expect(prompt).toContain("declares every real conflict with a principle on record (");
    expect(prompt).not.toContain("principle on record or the voice");
  });
});

describe("review fixes: older proposals, linked hold-backs, decisions at a terminal (D-59)", () => {
  test("a held proposal from before declarations resumes, and its new review still gives a verdict per edit", async () => {
    await direction("One idea per paragraph.");
    const old = await propose((run) => {
      // As dispatched before D-59: no declarations were asked for.
      const file = stateFile(openProject(world.root), run.run_id);
      const state = JSON.parse(fs.readFileSync(file, "utf8")) as SetupRunFile;
      delete state.context.declarations;
      fs.writeFileSync(file, JSON.stringify(state, null, 2));
      return directionRefs(run).length > 0
        ? [
            {
              id: "e1",
              skill: FLOOR,
              change: "add",
              text: "One idea per paragraph.",
              because: directionRefs(run),
              note: "n",
            },
            {
              id: "e2",
              skill: FLOOR,
              change: "add",
              text: "Short paragraphs.",
              because: directionRefs(run),
              note: "n",
            },
          ]
        : [];
    });
    expect(old.collected.exit).toBe(0);
    // A review that leaves an edit out is rejected: e2 never passes on e1's strength.
    const partial = await assistAndCollect(world, "principles-review", "review.json", (run) => {
      expect(run.context.edit_ids).toEqual(["e1", "e2"]);
      const doc = principlesReview(run) as { edits: unknown[] };
      return { ...doc, edits: doc.edits.slice(0, 1) };
    });
    expect(partial.collected.exit).toBe(1);
    expect(all(partial.collected)).toContain('edit "e2" has no verdict');
    await review(["e2"]);
    const kept = await cmdSetup(world.deps, world.root, "principles", {
      relayedFrom: CHAT,
      keepText: [`add to ${FLOOR}: One idea per paragraph.`],
      verbatim: "Yes.",
    });
    expect(kept.exit).toBe(0);
    expect(fs.readFileSync(floorFile(), "utf8")).toContain("One idea per paragraph.");
    expect(fs.readFileSync(floorFile(), "utf8")).not.toContain("Short paragraphs.");
  });

  const linked = (run: SetupRunFile) => [
    add("e1", "Cut a fact you cannot source.", directionRefs(run), {
      conflicts: [{ skill: FLOOR, quote: "narrow the sentence", kind: "contradicts", edit: "e2" }],
    }),
    {
      ...add("e2", "", directionRefs(run)),
      change: "remove",
      text: undefined,
      find: "Otherwise narrow the sentence or",
    },
    add("e3", "Say a thing once.", directionRefs(run)),
  ];

  test("an edit held back only because its linked edit failed says so, to the person and to the next proposal", async () => {
    await direction("Facts are cut, not narrowed.");
    await propose(linked);
    const reviewed = await review(["e2"]);
    expect(all(reviewed.collected)).toContain(
      "  - e1: held back with e2, which failed: they are linked by a declared conflict",
    );
    world.human.interactive = false;
    const listed = await failure(() => cmdSetup(world.deps, world.root, "principles", {}));
    expect(listed.message).toContain(
      "held back by the review, not offered: e1 (add to house/fact-floor: Cut a fact you cannot source.): held back with e2, which failed",
    );
    await cmdSetup(world.deps, world.root, "principles", {
      relayedFrom: CHAT,
      keepText: [`add to ${FLOOR}: Say a thing once.`],
      verbatim: "That one.",
    });
    const update = readSetup<{ updates: { held_back: { id: string; findings: string[] }[] }[] }>(
      "principles-updates.json",
    ).updates[0];
    expect(update?.held_back.find((h) => h.id === "e1")?.findings[0]).toContain(
      "held back with e2, which failed",
    );
    cmdLock(world.deps, world.root, { check: false });
    await direction("And say it once.");
    const second = await propose((run) => [add("e4", "Say it once.", directionRefs(run))]);
    const earlier = packetJson<{
      proposals: { findings: { target: string; problem: string }[] }[];
    }>(second.runId, "inputs/earlier-proposals.json");
    expect(earlier.proposals.at(-1)?.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          target: "e1",
          problem: expect.stringContaining("held back with e2"),
        }),
      ]),
    );
  });

  test("linked edits are named together or not at all", async () => {
    await direction("Facts are cut, not narrowed.");
    await propose(linked);
    await review();
    const id = (
      readSetup<{ flags: { id: string }[] }>("principle-conflicts.json").flags[0] as {
        id: string;
      }
    ).id;
    await cmdSetup(world.deps, world.root, "decide", {
      flag: id.slice(0, 12),
      relayedFrom: CHAT,
      verbatim: "Cutting wins.",
    });
    expect(
      await code(() =>
        cmdSetup(world.deps, world.root, "principles", {
          relayedFrom: CHAT,
          keepText: [`add to ${FLOOR}: Cut a fact you cannot source.`],
          verbatim: "Only the first.",
        }),
      ),
    ).toBe("linked_edits_split/2");
  });
});

describe("review 2 fixes: answered proposals, a mark while a proposal waits, linked conflicts (D-59)", () => {
  test("once a newer proposal is kept, an older one is neither offered again nor reported stale", async () => {
    await direction("Say each fact once.");
    // P1 fails its review.
    await propose((run) => [add("e1", "Say a fact once or twice.", directionRefs(run))]);
    await review(["e1"]);
    // P2 passes and the person keeps it; the skill changes and is locked.
    await propose((run) => [add("e2", "Say a fact once.", directionRefs(run))]);
    await review();
    await cmdSetup(world.deps, world.root, "principles", {
      relayedFrom: CHAT,
      keepText: [`add to ${FLOOR}: Say a fact once.`],
      verbatim: "Yes.",
    });
    cmdLock(world.deps, world.root, { check: false });
    const shown = next();
    expect(all(shown)).not.toContain("Principle convergence");
    expect(all(shown)).not.toContain("bungo setup assist principles");
    expect(shown.data["principles_convergence"]).toMatchObject({
      pending: { total: 0 },
      stage: { kind: "none" },
    });
    expect(all(await status())).not.toContain("proposed principle edits");
  });

  test("a proposal answered with no edit kept closes an older reviewed one too", async () => {
    await direction("Say each fact once.");
    await propose((run) => [add("e1", "Say a fact once.", directionRefs(run))]);
    await review();
    await propose((run) => [add("e2", "A fact is said once.", directionRefs(run))]);
    await review();
    await cmdSetup(world.deps, world.root, "principles", {
      relayedFrom: CHAT,
      noEntries: true,
      verbatim: "Neither, leave it.",
    });
    expect(await code(() => cmdSetup(world.deps, world.root, "principles", {}))).toBe(
      "principles_missing/3",
    );
    expect(next().data["principles_convergence"]).toMatchObject({ stage: { kind: "none" } });
  });

  test("a stale proposal with nothing of the person's pending names no command, in next, status or decide", async () => {
    await direction("Cut an unsourced fact.");
    await propose((run) => [
      {
        ...add("e1", "Otherwise cut the sentence or", directionRefs(run), {
          conflicts: [{ skill: FLOOR, quote: "narrow the sentence", kind: "narrows" }],
        }),
        change: "replace",
        find: "Otherwise narrow the sentence or",
      },
    ]);
    await review();
    const material = (readStoryOf(world, QUICK).material ?? []).at(-1) as { path: string };
    fs.writeFileSync(path.join(world.root, ...material.path.split("/")), "Other words.\n");
    const shown = next();
    expect(shown.data["principles_convergence"]).toMatchObject({
      pending: { total: 0 },
      stage: { kind: "stale" },
    });
    expect(all(shown)).not.toContain("Principle convergence");
    expect(all(shown)).not.toContain("bungo setup assist principles");
    const report = await status();
    expect(all(report)).not.toContain("bungo setup converge (a new proposal)");
    expect(all(report)).toContain("nothing to propose until they say more");
    expect(JSON.stringify(report.data["waiting"])).not.toContain("bungo setup assist principles ");
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "principles" })),
    ).toBe("no_reactions/3");
    const flag = readSetup<{ flags: { id: string }[] }>("principle-conflicts.json").flags[0] as {
      id: string;
    };
    const decided = await cmdSetup(world.deps, world.root, "decide", {
      flag: flag.id.slice(0, 12),
      relayedFrom: CHAT,
      verbatim: "Cut it.",
    });
    expect(all(decided)).not.toContain("bungo setup converge (a new proposal)");
    expect(all(decided)).toContain("nothing to propose until they say more");
  });

  test("a house-rule mark added while a proposal drafted before it waits is still pending after that proposal is kept", async () => {
    await direction("Plain words, please.");
    await propose((run) => [add("e1", "Use plain words.", directionRefs(run))]);
    await review();
    const marked = await direction("Plain words, please.", { houseRule: true });
    expect(all(marked)).toContain("A new proposal takes it: bungo setup assist principles");
    await cmdSetup(world.deps, world.root, "principles", {
      relayedFrom: CHAT,
      keepText: [`add to ${FLOOR}: Use plain words.`],
      verbatim: "Yes, that one.",
    });
    const update = readSetup<{ updates: { proposed_at?: string; recorded_at: string }[] }>(
      "principles-updates.json",
    ).updates[0];
    expect(update?.proposed_at).toEqual(expect.any(String));
    expect((update?.proposed_at ?? "") < (update?.recorded_at ?? "")).toBe(true);
    const after = next();
    expect(after.data["principles_convergence"]).toMatchObject({
      pending: {
        directions: [expect.stringMatching(/^direction\//)],
        house_rule: [expect.any(String)],
      },
    });
    expect(all(after)).toContain("(1 direction)");
  });

  test("a conflict changed through a linked edit shows that edit's passage, new text and own words in full, after the new edit's words", async () => {
    await direction("Facts are cut, not narrowed.");
    const first = (readStoryOf(world, QUICK).material ?? []).at(-1) as { name: string };
    await direction("Say plainly where a claim stops.");
    const second = (readStoryOf(world, QUICK).material ?? []).at(-1) as { name: string };
    await propose(() => [
      add("e1", "Cut a fact you cannot source.", [`direction/${QUICK}/${first.name}`], {
        conflicts: [
          { skill: FLOOR, quote: "narrow the sentence", kind: "contradicts", edit: "e2" },
        ],
      }),
      {
        ...add("e2", "Otherwise cut the sentence or", [`direction/${QUICK}/${second.name}`]),
        change: "replace",
        find: "Otherwise narrow the sentence or",
      },
    ]);
    await review();
    const held = await failure(() => cmdSetup(world.deps, world.root, "principles", {}));
    expect(`${held.code}/${held.exit}`).toBe("conflicts_undecided/3");
    expect(held.message).toContain(
      '      the person\'s words behind it:\n        "Facts are cut, not narrowed."\n      the linked edit e2, kept or dropped together with it: replace in house/fact-floor\n        this passage:\n          "Otherwise narrow the sentence or"\n        with:\n          "Otherwise cut the sentence or"\n      the person\'s words behind the linked edit:\n        "Say plainly where a claim stops."',
    );
  });

  test("a decided conflict is asked again when only its linked edit changes", async () => {
    await direction("Facts are cut, not narrowed.");
    const linkedPair = (text: string) => (run: SetupRunFile) => [
      add("e1", "Cut a fact you cannot source.", directionRefs(run), {
        conflicts: [
          { skill: FLOOR, quote: "narrow the sentence", kind: "contradicts", edit: "e2" },
        ],
      }),
      {
        ...add("e2", text, directionRefs(run)),
        change: "replace",
        find: "Otherwise narrow the sentence or",
      },
    ];
    await propose(linkedPair("Otherwise cut the sentence or"));
    await review();
    const first = (
      (await failure(() => cmdSetup(world.deps, world.root, "principles", {}))).details as {
        conflicts: { id: string }[];
      }
    ).conflicts[0] as { id: string };
    await cmdSetup(world.deps, world.root, "decide", {
      flag: first.id.slice(0, 12),
      relayedFrom: CHAT,
      verbatim: "Cut it.",
    });
    // Same e1, a different e2: what the person would keep is different, so they are asked again.
    await propose(linkedPair("Otherwise drop the sentence or"));
    await review();
    const again = await failure(() => cmdSetup(world.deps, world.root, "principles", {}));
    expect(`${again.code}/${again.exit}`).toBe("conflicts_undecided/3");
    expect(again.message).toContain('"Otherwise drop the sentence or"');
  });
});
