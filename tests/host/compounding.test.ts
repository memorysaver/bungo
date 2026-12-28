import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import { scopedSentences } from "../../src/core/setup.ts";
import {
  cmdDraft,
  cmdFeel,
  cmdLock,
  cmdSetup,
  type CommandResult,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { loadAnyRun, type SetupRunFile } from "../../src/host/runs.ts";
import {
  assistAndCollect,
  draftAgent,
  editShared,
  makeWorld,
  principlesReview,
  QUICK,
  recordSetupGoal,
  standardFile,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
});
afterEach(() => world.cleanup());

const VOICE = "house/voice-demo";
const FLOOR = "house/fact-floor";
const setupFile = (name: string): string => path.join(world.root, "story-rules", "setup", name);
const readSetup = <T>(name: string): T => JSON.parse(fs.readFileSync(setupFile(name), "utf8")) as T;
const skillFile = (name: string): string =>
  path.join(world.root, "story-rules", "skills", name, "SKILL.md");
const all = (result: CommandResult): string => result.text.join("\n");
const setupRun = (runId: string): SetupRunFile =>
  loadAnyRun(openProject(world.root), runId) as SetupRunFile;
const packetFile = (run: SetupRunFile, rel: string): string =>
  fs.readFileSync(path.join(run.run_dir, "packet", ...rel.split("/")), "utf8");

async function code(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

const reviewOf = (run: SetupRunFile, verdict: "pass" | "fail", target = "e1"): unknown => ({
  schema: "bungo-review/v1",
  verdict,
  reviewed: run.review_targets.map(({ role, attempt_id, tree_sha256 }) => ({
    role,
    attempt_id,
    tree_sha256,
  })),
  findings: verdict === "fail" ? [{ target, problem: "it says more than the person said" }] : [],
  cards: [],
});

describe("voice check: an explicit scope, stable identities, and decisions that survive a rerun", () => {
  const voiceText = (): string => fs.readFileSync(skillFile("voice-demo"), "utf8");
  const sentenceId = (text: string): string =>
    scopedSentences([voiceText()]).find((s) => s.text === text)?.id as string;
  const check = (flags: unknown[]) =>
    assistAndCollect(
      world,
      "voice-check",
      "voice-check.json",
      (run) => ({ schema: "bungo-voice-check/v1", voice: run.context.voice, flags }),
      { skill: VOICE },
    );
  const flag = (extra: Record<string, unknown>): Record<string, unknown> => ({
    voice_sentence_id: sentenceId("Short sentences."),
    other_skill: FLOOR,
    other_sentence: "Otherwise narrow the sentence or remove it.",
    problem: "A narrowed factual sentence is often a long one.",
    recommendation: "Let the fact floor win for factual sentences.",
    ...extra,
  });

  test("the packet says exactly what is compared: every voice sentence, by id, against every listed skill", async () => {
    const { runId } = await check([]);
    const run = setupRun(runId);
    const packet = JSON.parse(packetFile(run, "work-packet.json")) as {
      scope: Record<string, unknown>;
      inputs: { name: string }[];
    };
    expect(packet.scope).toEqual({
      input: "voice-check-scope",
      sentences: 6,
      // Six skills, and the eight technique principles the sample project registers.
      skills: 14,
      known: 0,
    });
    const scope = JSON.parse(packetFile(run, "inputs/voice-check-scope.json")) as {
      sentences: { id: string; text: string }[];
      skills: { id: string }[];
    };
    expect(scope.sentences.map((s) => s.text)).toEqual([
      "Voice",
      "We talk like one person explaining something to a friend across a table.",
      "Short sentences.",
      "Plain words.",
      'We say "you", not "users".',
      "We would rather sound a little too direct than a little too polished.",
    ]);
    expect(scope.skills.map((s) => s.id)).toEqual(run.context.checked?.map((s) => s.id));
    const prompt = packetFile(run, "prompt.md");
    expect(prompt).toContain("## Scope of this check");
    expect(prompt).toContain("6 voice sentence(s), each with an id, against 14 skill(s)");
    expect(prompt).toContain("Name a voice sentence by its id");
    expect(prompt).toContain("a difference in emphasis is not one");
  });

  test("a rerun that raises the same pair under other wording raises nothing new, and the decision is kept", async () => {
    const first = await check([flag({})]);
    expect(first.collected.data).toMatchObject({ unresolved: 1, raised: 1 });
    const record = readSetup<{ flags: { id: string; other_sentence: string }[] }>(
      "voice-check.json",
    );
    const id = record.flags[0]?.id as string;
    world.human.answers.push("Both stay. Facts follow the floor.", "y");
    await cmdSetup(world.deps, world.root, "decide", { flag: id.slice(0, 12) });

    // The second run is told what is on record, and quotes a shorter span of the same sentence.
    const second = await check([
      flag({
        voice_sentence_id: undefined,
        voice_sentence: "Short sentences.",
        other_sentence: "narrow the sentence or remove it",
        problem: "Said differently this time.",
      }),
    ]);
    const scope = JSON.parse(
      packetFile(setupRun(second.runId), "inputs/voice-check-scope.json"),
    ) as { known: Record<string, unknown>[] };
    expect(scope.known).toEqual([
      {
        voice_sentence: "Short sentences.",
        other_skill: FLOOR,
        other_sentence: "Otherwise narrow the sentence or remove it.",
        state: "decided",
      },
    ]);
    expect(packetFile(setupRun(second.runId), "prompt.md")).toContain(
      "1 pair(s) are already on record there",
    );
    expect(second.collected.data).toMatchObject({ unresolved: 0, raised: 0 });
    const after = readSetup<{ flags: { id: string }[] }>("voice-check.json");
    expect(after.flags.map((f) => f.id)).toEqual([id]);
    expect(
      readSetup<{ decisions: unknown[] }>("voice-check-decisions.json").decisions,
    ).toHaveLength(1);
    const status = await cmdSetup(world.deps, world.root, "status", {});
    expect(status.data["contradictions_unresolved"]).toBe(0);

    // A pair that really is new is one new flag, next to the decided one.
    const third = await check([flag({}), flag({ voice_sentence_id: sentenceId("Plain words.") })]);
    expect(third.collected.data).toMatchObject({ unresolved: 1, raised: 1 });
    expect(readSetup<{ flags: unknown[] }>("voice-check.json").flags).toHaveLength(2);
  });

  test("an undecided contradiction, or a check that was never run, warns in draft and does not stop it", async () => {
    world.human.answers.push("Yes, that is how we talk.", "y");
    await cmdSetup(world.deps, world.root, "voice", { skill: VOICE });
    draftAgent(world);
    const never = await cmdDraft(world.deps, world.root, QUICK, { dryRun: true });
    expect(all(never)).toContain('Warning: The voice "house/voice-demo" has never been compared');
    await check([flag({})]);
    world.progress.length = 0;
    const result = await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    expect(result.exit).toBe(0);
    expect(world.progress.join("\n")).toContain(
      "Warning: 1 contradiction(s) between the voice and other skills are undecided",
    );
  });
});

describe("a standard proposal is given the genre, the principles and what earlier reviews found", () => {
  const CANDIDATES = [
    {
      id: "craft-only",
      recommended: true,
      title: "Craft",
      reason: "This audience stays for the writing.",
      bars: [
        {
          id: "craft",
          kind: "craft",
          description: "The writing, against judged work of its kind.",
          pass: "A reader stops at the first line.",
        },
      ],
    },
    {
      id: "plain",
      title: "Plain",
      reason: "It should read like talk.",
      bars: [
        {
          id: "plain",
          kind: "other",
          description: "Whether it reads like someone talking.",
          pass: "Nothing in it would sound odd said aloud.",
        },
      ],
    },
  ];
  const propose = () =>
    assistAndCollect(world, "standard", "standard-proposal.json", () => ({
      schema: "bungo-standard-proposal/v1",
      candidates: CANDIDATES,
    }));

  beforeEach(() => fs.rmSync(standardFile(world)));

  test("the first proposal carries the genre and the principle skills; the second also carries the first one's findings", async () => {
    const first = await propose();
    const run = setupRun(first.runId);
    const packet = JSON.parse(packetFile(run, "work-packet.json")) as Record<string, unknown>;
    expect(packet["genre"]).toMatchObject({ id: "explainer", kind: "non-fiction" });
    expect(
      (packet["skills"] as { id: string; axis: string }[]).map((s) => `${s.axis}:${s.id}`),
    ).toEqual(["principles:house/fact-floor", "principles:house/reader-first"]);
    expect(packet["earlier"]).toBeUndefined();
    const prompt = packetFile(run, "prompt.md");
    expect(prompt).toContain("## Genre");
    expect(prompt).toContain("`explainer` (kind: non-fiction)");
    expect(prompt).toContain("[principles] `house/fact-floor`");
    expect(
      fs.existsSync(path.join(run.run_dir, "packet", "skills", "house", "fact-floor", "SKILL.md")),
    ).toBe(true);

    // The reviewer is given the same genre and principles, and fails the proposal.
    const review = await assistAndCollect(world, "standard-review", "review.json", (r) =>
      reviewOf(r, "fail", "craft-only"),
    );
    const reviewPacket = JSON.parse(
      packetFile(setupRun(review.runId), "work-packet.json"),
    ) as Record<string, unknown>;
    expect(reviewPacket["genre"]).toMatchObject({ id: "explainer" });
    expect(all(review.collected)).toContain(
      "bungo setup assist standard (a new proposal; it is given these findings)",
    );

    const second = await propose();
    const secondRun = setupRun(second.runId);
    const secondPacket = JSON.parse(packetFile(secondRun, "work-packet.json")) as Record<
      string,
      unknown
    >;
    expect(secondPacket["earlier"]).toEqual({ input: "earlier-proposals", failed: 1 });
    const earlier = JSON.parse(packetFile(secondRun, "inputs/earlier-proposals.json")) as {
      proposals: {
        run_id: string;
        round: number;
        proposal: { candidates: { id: string }[] };
        findings: unknown[];
      }[];
    };
    expect(earlier.proposals).toHaveLength(1);
    expect(earlier.proposals[0]).toMatchObject({
      run_id: first.runId,
      round: 1,
      findings: [{ target: "craft-only", problem: "it says more than the person said" }],
    });
    expect(earlier.proposals[0]?.proposal.candidates.map((c) => c.id)).toEqual([
      "craft-only",
      "plain",
    ]);
    const secondPrompt = packetFile(secondRun, "prompt.md");
    expect(secondPrompt).toContain("## Earlier proposals that did not pass review");
    expect(secondPrompt).toContain("Do not hand in the same thing again: answer every finding");
  });
});

describe("compounding: every reaction is kept, and enough of them make a principles update due", () => {
  const draft = (): Promise<CommandResult> =>
    cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
  const feel = (words: string, direction = ""): Promise<CommandResult> => {
    world.human.answers.push(words, direction, "y");
    return cmdFeel(world.deps, world.root, QUICK);
  };
  const status = async (): Promise<Record<string, unknown>> =>
    (await cmdSetup(world.deps, world.root, "status", {})).data["principles_update"] as Record<
      string,
      unknown
    >;
  const twoReactions = async (): Promise<void> => {
    draftAgent(world);
    await draft();
    await feel("It sounds like an ad. Nobody talks like this.", "3");
    await draft();
    await feel("Better. Still too many hedges.");
  };
  const EDITS = [
    {
      id: "e1",
      skill: FLOOR,
      change: "add",
      text: "Say a thing once. A hedge is a second, weaker way of saying it.",
      because: [] as string[],
      conflicts: [] as unknown[],
      scope: "project",
      note: "two reactions ask for fewer hedges",
    },
    {
      id: "e2",
      skill: FLOOR,
      change: "replace",
      find: "remove it.",
      text: "cut it.",
      because: [] as string[],
      conflicts: [] as unknown[],
      scope: "project",
      note: "plainer",
    },
  ];
  const proposePrinciples = () =>
    assistAndCollect(world, "principles", "principles-proposal.json", (run) => ({
      schema: "bungo-principles-proposal/v1",
      edits: EDITS.map((e) => ({ ...e, because: run.context.entries ?? [] })),
    }));

  test("without a threshold bungo only reports the count; with the project's threshold it says when an update is due", async () => {
    draftAgent(world);
    const round = await draft();
    expect(all(round)).toContain(
      'Voice log: 0 reaction(s) since the last principles update. The project sets no threshold ("compounding": {"reactions_before_update": <n>} in a rules layer), so bungo only reports the count.',
    );
    const first = await feel("It sounds like an ad. Nobody talks like this.", "3");
    expect(all(first)).toContain(
      "Voice log: 1 reaction(s) since the last principles update. The project sets no threshold",
    );
    expect(await status()).toEqual({ reactions: 1, threshold: null, due: false });

    editShared(world, (layer) => {
      layer["compounding"] = { reactions_before_update: 2 };
    });
    expect(await status()).toEqual({ reactions: 1, threshold: 2, due: false });
    const second = await draft();
    expect(all(second)).toContain(
      "Voice log: 1 reaction(s) since the last principles update; one is due at 2.",
    );
    const reacted = await feel("Better. Still too many hedges.");
    expect(all(reacted)).toContain(
      "2 reaction(s) since the last principles update, which reaches the project's threshold (2). A principles update is due: bungo setup converge",
    );
    expect(await status()).toEqual({ reactions: 2, threshold: 2, due: true });
    const text = all(await cmdSetup(world.deps, world.root, "status", {}));
    expect(text).toContain(
      "principles update: due: 2 reaction(s) since the last one reach the project's threshold (2)",
    );
    // Every reaction is in the voice log, exactly as typed.
    const log = readSetup<{ entries: { kind: string; words: string }[] }>("voice-log.json");
    expect(log.entries.map((e) => e.words)).toEqual([
      "It sounds like an ad. Nobody talks like this.",
      "Better. Still too many hedges.",
    ]);
  });

  test("an agent proposes principle edits from the reactions; they are a candidate until reviewed and confirmed by the person", async () => {
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "principles" })),
    ).toBe("no_reactions/3");
    await twoReactions();
    const proposal = await proposePrinciples();
    expect(proposal.collected.exit).toBe(0);
    expect(all(proposal.collected)).toContain(
      "not shown to anyone until an independent review passes",
    );
    const run = setupRun(proposal.runId);
    expect(run.role).toBe("writer");
    expect(run.skills.map((s) => `${s.axis}:${s.id}`)).toEqual([
      "principles:house/audience-builds",
      "principles:house/fact-floor",
      "principles:house/flaw-after-proof",
      "principles:house/name-test",
      "principles:house/proof-first",
      "principles:house/reader-first",
      "principles:house/shared-language",
      "principles:house/show-the-work",
      "principles:house/stakes-title",
      "principles:house/three-frames",
    ]);
    const handed = JSON.parse(packetFile(run, "inputs/voice-log.json")) as {
      entries: { id: string; words: string; direction: string; story: string; round: number }[];
    };
    expect(handed.entries.map((e) => [e.words, e.direction, e.story, e.round])).toEqual([
      ["It sounds like an ad. Nobody talks like this.", "plainer close", QUICK, 1],
      ["Better. Still too many hedges.", "no direction chosen", QUICK, 2],
    ]);
    expect(packetFile(run, "prompt.md")).toContain("propose nothing their words do not support");
    // Nothing reached the rules dir, and the person is not shown unreviewed edits.
    expect(fs.existsSync(setupFile("principles-updates.json"))).toBe(false);
    expect(await code(() => cmdSetup(world.deps, world.root, "principles", {}))).toBe(
      "principles_not_reviewed/3",
    );
    // Without a terminal it is refused for the same reason: nothing reviewed is shown, relayed or not.
    world.human.interactive = false;
    expect(await code(() => cmdSetup(world.deps, world.root, "principles", {}))).toBe(
      "principles_not_reviewed/3",
    );
    world.human.interactive = true;

    const review = await assistAndCollect(world, "principles-review", "review.json", (r) =>
      principlesReview(r),
    );
    const reviewRun = setupRun(review.runId);
    expect(reviewRun.role).toBe("reviewer");
    expect(reviewRun.role).not.toBe(run.role);
    expect(all(review.collected)).toContain("the person decides: bungo setup principles");

    // The person takes the first edit and leaves the second.
    const before = fs.readFileSync(skillFile("fact-floor"), "utf8");
    world.human.said.length = 0;
    world.human.answers.push("y", "n", "y");
    const confirmed = await cmdSetup(world.deps, world.root, "principles", {});
    const said = world.human.said.join("\n");
    expect(said).toContain("it rests on what you said:");
    expect(said).toContain('"It sounds like an ad. Nobody talks like this."');
    expect(said).toContain("new:  Say a thing once.");
    expect(all(confirmed)).toContain("Recorded: 1 principle edit(s) you confirmed");
    expect(all(confirmed)).toContain(
      "Recorded: e1 written into story-rules/skills/fact-floor/SKILL.md",
    );
    // The host locks what it wrote from the person's own keep (D-107).
    expect(all(confirmed)).toContain("the skills lock holds the new text of house/fact-floor");
    expect(fs.readFileSync(skillFile("fact-floor"), "utf8")).toBe(
      `${before.trimEnd()}\n\nSay a thing once. A hedge is a second, weaker way of saying it.\n`,
    );
    const updates = readSetup<{
      updates: {
        edits: { id: string; confirmed: boolean; applied: boolean; answer: string }[];
        source: unknown;
      }[];
    }>("principles-updates.json");
    expect(updates.updates).toHaveLength(1);
    expect(updates.updates[0]?.source).toEqual({
      kind: "human",
      channel: "tty",
      recorded_by: "bungo-host",
    });
    expect(updates.updates[0]?.edits.map((e) => [e.id, e.confirmed, e.applied, e.answer])).toEqual([
      ["e1", true, true, "y"],
      ["e2", false, false, "n"],
    ]);
    // The count starts over, and the next round is written with the edit: the host locked it (D-107).
    expect(await status()).toMatchObject({ reactions: 0, due: false });
    expect(updates.updates[0]).toMatchObject({ entries: run.context.entries });
    expect(cmdLock(world.deps, world.root, { check: true }).exit).toBe(0);
    expect((await cmdDraft(world.deps, world.root, QUICK, { dryRun: true })).exit).toBe(0);
  });

  test("a reaction typed while a proposal is under way was not part of it, and counts towards the next update", async () => {
    await twoReactions();
    await proposePrinciples();
    // Round three is written and reacted to before the person confirms the edits.
    await draft();
    await feel("Now it is too dry.");
    expect(await status()).toMatchObject({ reactions: 3 });
    await assistAndCollect(world, "principles-review", "review.json", (r) => principlesReview(r));
    world.human.answers.push("n", "n", "y");
    await cmdSetup(world.deps, world.root, "principles", {});
    expect(await status()).toMatchObject({ reactions: 1, due: false });
    // The next proposal is made from exactly that one.
    const next = await proposePrinciples();
    const handed = JSON.parse(packetFile(setupRun(next.runId), "inputs/voice-log.json")) as {
      entries: { words: string }[];
    };
    expect(handed.entries.map((e) => e.words)).toEqual(["Now it is too dry."]);
  });

  test("edits that failed review are never shown, and the next proposal is given the findings", async () => {
    await twoReactions();
    const first = await proposePrinciples();
    await assistAndCollect(world, "principles-review", "review.json", (r) =>
      principlesReview(r, ["e1", "e2"]),
    );
    expect(await code(() => cmdSetup(world.deps, world.root, "principles", {}))).toBe(
      "principles_review_failed/1",
    );
    const second = await proposePrinciples();
    const packet = JSON.parse(packetFile(setupRun(second.runId), "work-packet.json")) as Record<
      string,
      unknown
    >;
    expect(packet["earlier"]).toEqual({ input: "earlier-proposals", failed: 1 });
    const earlier = JSON.parse(
      packetFile(setupRun(second.runId), "inputs/earlier-proposals.json"),
    ) as { proposals: { run_id: string }[] };
    expect(earlier.proposals.map((p) => p.run_id)).toEqual([first.runId]);
  });

  test("an edit that quotes a passage that is not there, or rests on words nobody said, is rejected at collect", async () => {
    await twoReactions();
    const bad = await assistAndCollect(world, "principles", "principles-proposal.json", () => ({
      schema: "bungo-principles-proposal/v1",
      edits: [{ ...EDITS[1], find: "a passage that is not in the skill", because: ["vl-made-up"] }],
    }));
    expect(bad.collected.exit).toBe(1);
    expect(all(bad.collected)).toContain("must appear exactly once");
    expect(all(bad.collected)).toContain("must name voice-log entries from the input");
  });
});
