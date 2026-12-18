/**
 * 0.6.5: no step needs a terminal. The project's default goal and the setup
 * choices that take several answers (choose, log, standard, principles) take
 * the person's words relayed by the agent they talk to, like goal, feel,
 * accept, approve, voice, keep and decide. What the person picked is named
 * with flags, each item by its text as shown (0.6.6, D-14); their own words
 * come only as --verbatim (or --edit-text words, which are theirs too). A
 * goal's answers can also come in one JSON file.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdDraft,
  cmdFeel,
  cmdGoal,
  cmdNext,
  cmdSetup,
  type CommandResult,
  type SetupOptions,
} from "../../src/host/commands.ts";
import {
  advance,
  assistAndCollect,
  principlesReview,
  draftAgent,
  makeWorld,
  QUICK,
  standardFile,
  STORY,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(() => {
  world = makeWorld();
  // Nobody sits at a terminal anywhere in this file, unless a test says so.
  world.human.interactive = false;
});
afterEach(() => world.cleanup());

const CHAT = "chat, 2026-12-03";
/** Words that would show any change: non-ASCII, several lines, quotes, spaces at both ends. */
const WORDS = '  好，就選 p1 的 a。\n p3 選 b —— 但別太 "soft"。\n\tÉté, naïve, 🙂  ';
const setupFile = (name: string): string => path.join(world.root, "story-rules", "setup", name);
const readSetup = <T>(name: string): T => JSON.parse(fs.readFileSync(setupFile(name), "utf8")) as T;
const all = (result: CommandResult): string => result.text.join("\n");
const digest = (text: string): string => createHash("sha256").update(text).digest("hex");
const worker = (): World["deps"] => ({ ...world.deps, env: { BUNGO_RUN_ID: "run-1" } });
const quickRecords = (): Record<string, unknown>[] =>
  (
    JSON.parse(
      fs.readFileSync(path.join(world.root, "story-ledger", "stories", `${QUICK}.json`), "utf8"),
    ) as { records: Record<string, unknown>[] }
  ).records;
const setup = (action: string, options: SetupOptions = {}): Promise<CommandResult> =>
  cmdSetup(world.deps, world.root, action, options);

async function failure(fn: () => unknown): Promise<BungoError> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  throw new Error("expected a bungo error");
}

async function code(fn: () => unknown): Promise<string> {
  const error = await failure(fn);
  return `${error.code}/${error.exit}`;
}

async function cli(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const exit = await main(
    [...argv, "--project", world.root],
    world.deps,
    (line) => out.push(line),
    (line) => err.push(line),
  );
  return { code: exit, out: out.join("\n"), err: err.join("\n") };
}

/** Write a file in the project for --verbatim-file, and return its name relative to the project. */
function file(name: string, content: string): string {
  fs.writeFileSync(path.join(world.root, name), content);
  return name;
}

/** Everything under the setup dir, by name and bytes, to show that nothing was written. */
function setupBytes(): Record<string, string> {
  const dir = path.join(world.root, "story-rules", "setup");
  return Object.fromEntries(
    fs.readdirSync(dir).map((name) => [name, fs.readFileSync(path.join(dir, name), "utf8")]),
  );
}

const PROJECT_GOAL = {
  channel: "頻道：週報\n（每週一）",
  language: "zh-TW",
  answers: {
    audience: "一個人做產品的人",
    desired_action: "Reply with their own example —\nor don't.",
    takeaway: "One idea to try this week ✓",
  },
} as const;

async function relayProjectGoal(): Promise<CommandResult> {
  return setup("goal", {
    relayedFrom: CHAT,
    channel: PROJECT_GOAL.channel,
    language: PROJECT_GOAL.language,
    answers: { ...PROJECT_GOAL.answers },
  });
}

describe("bungo setup goal, relayed: the project's default goal without a terminal", () => {
  test("every answer is stored byte for byte with a relayed source, and the goal counts for a draft", async () => {
    // Before: no goal, and next says how to relay one.
    const before = cmdNext(world.deps, world.root, QUICK);
    expect(all(before)).toContain("Draft loop: no round yet, and one cannot be written yet.");
    expect(all(before)).toContain(
      `bungo goal --story ${QUICK} --relayed-from "<where they said it>" --audience`,
    );
    expect(all(before)).toContain(
      'bungo setup goal --relayed-from "<where they said it>" --channel',
    );
    expect((before.data["draft"] as Record<string, unknown>)["goal"]).toBeNull();

    const result = await relayProjectGoal();
    expect(result.exit).toBe(0);
    expect(world.human.asked).toEqual([]);
    const goal = readSetup<Record<string, unknown>>("goal.json");
    expect(goal).toMatchObject({
      schema: "bungo-setup-goal/v1",
      project: { channel: PROJECT_GOAL.channel, language: PROJECT_GOAL.language },
      answers: PROJECT_GOAL.answers,
      source: { kind: "relayed", channel: "relay", said_at: CHAT, recorded_by: "bungo-host" },
    });
    expect(goal["kept_previous"]).toBeUndefined();
    expect((goal["source"] as { words_sha256: string }).words_sha256).toBe(
      digest(
        JSON.stringify([
          ["channel", PROJECT_GOAL.channel],
          ["language", PROJECT_GOAL.language],
          ["audience", PROJECT_GOAL.answers.audience],
          ["desired_action", PROJECT_GOAL.answers.desired_action],
          ["takeaway", PROJECT_GOAL.answers.takeaway],
        ]),
      ),
    );
    expect(all(result)).toContain(`the project's default goal, relayed from "${CHAT}"`);
    // Shown as relayed wherever it is shown.
    expect(all(await setup("status"))).toMatch(
      /default goal: confirmed [\s\S]*\), relayed from "chat, 2026-12-03"/,
    );
    // A piece without its own goal is written for it.
    expect(
      (cmdNext(world.deps, world.root, QUICK).data["draft"] as Record<string, unknown>)["goal"],
    ).toBe("project-default");
    expect(all(cmdNext(world.deps, world.root, QUICK))).not.toContain("cannot be written yet");
  });

  test("an answer not given keeps what the project has; without a goal on record it is refused", async () => {
    const partial = { relayedFrom: CHAT, language: "en" };
    expect(await code(() => setup("goal", partial))).toBe("goal_incomplete/2");
    const incomplete = await failure(() => setup("goal", partial));
    expect(incomplete.message).toContain(
      'no answer for "Which channel is this project for?" (--channel)',
    );
    expect(incomplete.message).toContain("bungo setup goal --relayed-from");
    expect(fs.existsSync(setupFile("goal.json"))).toBe(false);
    // What was given waits beside the goal, and is no goal (D-102).
    expect(readSetup<Record<string, unknown>>("goal-partial.json")).toMatchObject({
      answers: { language: "en" },
      missing: ["channel", "audience", "desired_action", "takeaway"],
    });
    expect(fs.existsSync(setupFile("goal-partial.json"))).toBe(true);

    await relayProjectGoal();
    const changed = await setup("goal", { relayedFrom: "call", answers: { takeaway: "新的重點" } });
    expect(changed.data["kept_previous"]).toEqual([
      "channel",
      "language",
      "audience",
      "desired_action",
    ]);
    expect(fs.existsSync(setupFile("goal-partial.json"))).toBe(false);
    const goal = readSetup<Record<string, unknown>>("goal.json");
    expect(goal).toMatchObject({
      project: { channel: PROJECT_GOAL.channel, language: PROJECT_GOAL.language },
      answers: { ...PROJECT_GOAL.answers, takeaway: "新的重點" },
      kept_previous: ["channel", "language", "audience", "desired_action"],
      source: { kind: "relayed", said_at: "call" },
    });
    // The digest covers only what was said this time.
    expect((goal["source"] as { words_sha256: string }).words_sha256).toBe(
      digest(JSON.stringify([["takeaway", "新的重點"]])),
    );
  });

  test("the five answers can come in one JSON file, which must hold all five", async () => {
    const answers = {
      channel: PROJECT_GOAL.channel,
      language: PROJECT_GOAL.language,
      audience: PROJECT_GOAL.answers.audience,
      "desired-action": PROJECT_GOAL.answers.desired_action,
      takeaway: PROJECT_GOAL.answers.takeaway,
    };
    const { takeaway: _left, ...four } = answers;
    expect(
      await code(() =>
        setup("goal", { relayedFrom: CHAT, verbatimFile: file("four.json", JSON.stringify(four)) }),
      ),
    ).toBe("answers_file_invalid/2");
    const missing = await failure(() =>
      setup("goal", { relayedFrom: CHAT, verbatimFile: "four.json" }),
    );
    expect(missing.message).toContain('has no answer for "takeaway"');
    expect(fs.existsSync(setupFile("goal.json"))).toBe(false);

    const result = await setup("goal", {
      relayedFrom: CHAT,
      verbatimFile: file("goal.json", JSON.stringify(answers, null, 2)),
    });
    expect(result.exit).toBe(0);
    expect(readSetup<Record<string, unknown>>("goal.json")).toMatchObject({
      project: { channel: PROJECT_GOAL.channel, language: PROJECT_GOAL.language },
      answers: PROJECT_GOAL.answers,
      source: { kind: "relayed", said_at: CHAT },
    });
  });

  test("the relay is refused without its place, without words, as one --verbatim, or from a run's shell; without either nothing is recorded", async () => {
    const before = setupBytes();
    expect(await code(() => setup("goal", { channel: "x", language: "en" }))).toBe(
      "relay_needs_source/2",
    );
    expect(await code(() => setup("goal", { relayedFrom: CHAT }))).toBe("relay_needs_verbatim/2");
    expect(
      await code(() =>
        setup("goal", { relayedFrom: CHAT, channel: "  ", answers: { audience: "" } }),
      ),
    ).toBe("relay_needs_verbatim/2");
    const one = await failure(() => setup("goal", { relayedFrom: CHAT, verbatim: "all of it" }));
    expect(one.code).toBe("goal_takes_answers");
    expect(one.message).toContain("--channel: Which channel is this project for?");
    expect(one.message).toContain("--verbatim-file <file>");
    expect(
      await code(() =>
        setup("goal", {
          relayedFrom: CHAT,
          channel: "x",
          verbatimFile: file("g.json", "{}"),
        }),
      ),
    ).toBe("relay_one_verbatim/2");
    expect(
      await code(() =>
        cmdSetup(worker(), world.root, "goal", {
          relayedFrom: CHAT,
          channel: PROJECT_GOAL.channel,
          language: "en",
          answers: { ...PROJECT_GOAL.answers },
        }),
      ),
    ).toBe("host_only/3");
    const nobody = await failure(() => setup("goal"));
    expect(`${nobody.code}/${nobody.exit}`).toBe("needs_person/3");
    expect(nobody.message).toContain(
      'bungo setup goal --relayed-from "<where they said it>" --channel "<their exact words>" --language "<their exact words>" --audience "<their exact words>" --desired-action "<their exact words>" --takeaway "<their exact words>"',
    );
    expect(nobody.message).toContain("word for word");
    expect(setupBytes()).toEqual(before);
  });

  test("at the command line: the flags are setup goal's own, and the words arrive unchanged", async () => {
    const result = await cli([
      "setup",
      "goal",
      "--relayed-from",
      CHAT,
      "--channel",
      PROJECT_GOAL.channel,
      "--language",
      PROJECT_GOAL.language,
      "--audience",
      PROJECT_GOAL.answers.audience,
      "--desired-action",
      PROJECT_GOAL.answers.desired_action,
      "--takeaway",
      WORDS,
    ]);
    expect(result.code).toBe(0);
    expect(readSetup<{ answers: { takeaway: string } }>("goal.json").answers.takeaway).toBe(WORDS);
    for (const flag of ["--pick-text", "--keep-text", "--story"]) {
      const refused = await cli(["setup", "goal", "--relayed-from", CHAT, flag, "1"]);
      expect(refused.code, flag).toBe(2);
      expect(refused.err).toContain(`bungo setup goal does not take ${flag}`);
    }
    // goal --story does not take the project's channel.
    const refused = await cli(["goal", "--story", QUICK, "--relayed-from", CHAT, "--channel", "x"]);
    expect(refused.code).toBe(2);
  });
});

describe("bungo goal --verbatim-file: a piece's three answers in one file", () => {
  const ANSWERS = {
    audience: "只做一個人的產品的人\n（不是團隊）",
    "desired-action": WORDS,
    takeaway: 'One idea — "try it" — this week.',
  };

  test("each answer is stored as it is in the file, and the digest is the one the flags give", async () => {
    const viaFile = await cmdGoal(world.deps, world.root, QUICK, "copy", {
      relayedFrom: CHAT,
      verbatimFile: file("answers.json", JSON.stringify(ANSWERS)),
    });
    expect(viaFile.exit).toBe(0);
    const record = quickRecords().at(-1) as {
      answers: Record<string, string>;
      source: Record<string, string>;
    };
    expect(record.answers).toEqual({
      audience: ANSWERS.audience,
      desired_action: ANSWERS["desired-action"],
      takeaway: ANSWERS.takeaway,
    });
    expect(record.source).toMatchObject({ kind: "relayed", said_at: CHAT });
    expect(record.source["words_sha256"]).toBe(
      digest(
        JSON.stringify([
          ["audience", ANSWERS.audience],
          ["desired_action", ANSWERS["desired-action"]],
          ["takeaway", ANSWERS.takeaway],
        ]),
      ),
    );
    expect(all(viaFile)).toContain(`relayed from "${CHAT}"`);
  });

  test("a file without one of the three, with another key, or that is not JSON is refused; so are a file and flags together", async () => {
    const goal = (options: Parameters<typeof cmdGoal>[4]): Promise<CommandResult> =>
      cmdGoal(world.deps, world.root, QUICK, "copy", options);
    const { takeaway: _t, ...two } = ANSWERS;
    for (const [name, content, says] of [
      ["two.json", JSON.stringify(two), 'has no answer for "takeaway"'],
      ["empty.json", JSON.stringify({ ...ANSWERS, audience: " " }), 'has no answer for "audience"'],
      ["under.json", JSON.stringify({ ...two, desired_action: "x" }), '"desired_action"'],
      ["text.md", "## audience\nsomeone", "is not JSON"],
      ["list.json", "[]", "does not hold a JSON object"],
    ] as const) {
      const refused = await failure(() =>
        goal({ relayedFrom: CHAT, verbatimFile: file(name, content) }),
      );
      expect(`${refused.code}/${refused.exit}`, name).toBe("answers_file_invalid/2");
      expect(refused.message, name).toContain(says);
      expect(refused.message, name).toContain('"desired-action": "<their exact words>"');
    }
    expect(
      await code(() =>
        goal({
          relayedFrom: CHAT,
          verbatimFile: file("ok.json", JSON.stringify(ANSWERS)),
          answers: { audience: "x" },
        }),
      ),
    ).toBe("relay_one_verbatim/2");
    expect(await code(() => goal({ verbatimFile: "ok.json" }))).toBe("relay_needs_source/2");
    expect(await code(() => goal({ relayedFrom: CHAT, verbatimFile: "missing.json" }))).toBe(
      "relay_missing/2",
    );
    expect(
      await code(() =>
        cmdGoal(worker(), world.root, QUICK, "copy", {
          relayedFrom: CHAT,
          verbatimFile: "ok.json",
        }),
      ),
    ).toBe("host_only/3");
    // --verbatim stays refused, with the template and the file form.
    const one = await failure(() => goal({ relayedFrom: CHAT, verbatim: "all of it" }));
    expect(one.code).toBe("goal_takes_answers");
    expect(one.message).toContain(`bungo goal --story ${QUICK} --relayed-from`);
    expect(one.message).toContain("--verbatim-file <file>");
    expect(one.message).toContain("--kind direction");
    expect(quickRecords().some((r) => r["type"] === "goal")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// The setup choices that take several answers
// ---------------------------------------------------------------------------

const PAIRS = [
  {
    id: "p1",
    says: "A new video is out",
    a: { text: "New video. Go watch.", trait: "short and blunt" },
    b: { text: "We have just published a new video for you.", trait: "polite and full" },
  },
  {
    id: "p2",
    says: "The tool is free",
    a: { text: "It costs nothing.", trait: "short and blunt" },
    b: { text: "You will be glad to hear there is no charge.", trait: "warm and roundabout" },
  },
  {
    id: "p3",
    says: "Try it this week",
    a: { text: "Try it. This week.", trait: "short and blunt" },
    b: { text: "Perhaps you could find a moment to try it.", trait: "soft and tentative" },
  },
];

const passingReview = (run: {
  review_targets: { role: string; attempt_id: string; tree_sha256: string }[];
}): unknown => ({
  schema: "bungo-review/v1",
  verdict: "pass",
  reviewed: run.review_targets.map(({ role, attempt_id, tree_sha256 }) => ({
    role,
    attempt_id,
    tree_sha256,
  })),
  findings: [],
  cards: [],
});

async function reviewedSamples(): Promise<{ samples: string; review: string }> {
  await relayProjectGoal();
  const samples = await assistAndCollect(world, "samples", "samples.json", () => ({
    schema: "bungo-voice-samples/v1",
    pairs: PAIRS,
  }));
  const review = await assistAndCollect(world, "samples-review", "review.json", passingReview);
  expect(review.collected.exit).toBe(0);
  return { samples: samples.runId, review: review.runId };
}

describe("bungo setup choose, relayed", () => {
  test("without a terminal or a relay it lists every line, numbered and in full, with the relayed form, and records nothing", async () => {
    await reviewedSamples();
    const before = setupBytes();
    const refused = await failure(() => setup("choose"));
    expect(`${refused.code}/${refused.exit}`).toBe("needs_person/3");
    expect(refused.message).toContain(
      'bungo setup choose --relayed-from "<where they said it>" --pick-text "<the line\'s text>"... --verbatim "<their exact words>"',
    );
    expect(refused.message).toContain(
      "p1: A new video is out\n  1) New video. Go watch.\n     · sounds: short and blunt\n  2) We have just published a new video for you.",
    );
    expect(refused.message).toContain("  6) Perhaps you could find a moment to try it.");
    expect(refused.message).toContain("A number or an id is not taken.");
    expect(refused.message).toContain("never a summary");
    const details = refused.details as { pairs: unknown[]; items: Record<string, string>[] };
    expect(details.pairs).toHaveLength(3);
    expect(details.items).toHaveLength(6);
    expect(details.items[5]).toEqual({
      number: "6",
      text: "Perhaps you could find a moment to try it.",
      pair: "p3",
      side: "b",
      trait: "soft and tentative",
    });
    expect(setupBytes()).toEqual(before);
  });

  test("the lines named by their text are recorded with the person's reply byte for byte; a pair not named is set aside", async () => {
    const { samples, review } = await reviewedSamples();
    const result = await setup("choose", {
      relayedFrom: CHAT,
      // Spacing and line breaks may differ from the listing; nothing else.
      pickText: ["New video. Go watch.", "  Perhaps you could\n\tfind a moment to try it. "],
      verbatim: WORDS,
    });
    expect(result.exit).toBe(0);
    expect(world.human.asked).toEqual([]);
    const source = {
      kind: "relayed",
      channel: "relay",
      said_at: CHAT,
      words_sha256: digest(WORDS),
      recorded_by: "bungo-host",
    };
    const log = readSetup<{ entries: Record<string, unknown>[] }>("voice-log.json");
    expect(log.entries).toEqual([
      expect.objectContaining({
        kind: "choice",
        direction: "short and blunt",
        words: "New video. Go watch.",
        origin: { run_id: samples, pair: "p1", chosen: "a", review_run_id: review },
        picked: { text: "New video. Go watch.", matched_by: "content" },
        confirmation: WORDS,
        source,
      }),
      expect.objectContaining({
        direction: "soft and tentative",
        words: "Perhaps you could find a moment to try it.",
        origin: expect.objectContaining({ pair: "p3", chosen: "b" }),
        picked: { text: "Perhaps you could find a moment to try it.", matched_by: "content" },
        confirmation: WORDS,
        source,
      }),
    ]);
    expect(all(result)).toContain(`2 choice(s) in the voice log, relayed from "${CHAT}"`);
    // The set is used up.
    expect(
      await code(() => setup("choose", { relayedFrom: CHAT, pickNone: true, verbatim: "x" })),
    ).toBe("samples_missing/3");
  });

  test("--pick-none sets the lines aside and records no entry", async () => {
    await reviewedSamples();
    const result = await setup("choose", {
      relayedFrom: CHAT,
      pickNone: true,
      verbatim: "都不像我們。",
    });
    expect(result.exit).toBe(0);
    expect(fs.existsSync(setupFile("voice-log.json"))).toBe(false);
    expect(all(result)).toContain("no line picked; these sample lines are set aside");
    expect(await code(() => setup("choose"))).toBe("samples_missing/3");
  });

  test("a relay that names no line, names one by number, id or a part of it, names both lines of a pair, or has no words is refused", async () => {
    await reviewedSamples();
    const before = setupBytes();
    const relay = { relayedFrom: CHAT, verbatim: "a for the first" };
    const refused = await failure(() => setup("choose", relay));
    expect(`${refused.code}/${refused.exit}`).toBe("decision_required/2");
    expect(refused.message).toContain("Nothing is chosen for them");
    expect(refused.message).toContain("p2: The tool is free\n  3) It costs nothing.");
    // A number, the 0.6.5 form, a part of the text, another case: none is the content shown.
    for (const text of ["1", "p1=a", "New video.", "new video. go watch."]) {
      const mismatch = await failure(() => setup("choose", { ...relay, pickText: [text] }));
      expect(`${mismatch.code}/${mismatch.exit}`, text).toBe("pick_mismatch/2");
      expect(mismatch.message, text).toContain("  1) New video. Go watch.");
      expect(mismatch.message, text).toContain("bungo setup choose --relayed-from");
      expect((mismatch.details as { items: unknown[] }).items, text).toHaveLength(6);
    }
    expect(await code(() => setup("choose", { ...relay, pickText: [" \n "] }))).toBe(
      "pick_needs_text/2",
    );
    expect(
      await code(() =>
        setup("choose", {
          ...relay,
          pickText: ["New video. Go watch.", "We have just published a new video for you."],
        }),
      ),
    ).toBe("invalid_pick/2");
    expect(
      await code(() =>
        setup("choose", { ...relay, pickNone: true, pickText: ["New video. Go watch."] }),
      ),
    ).toBe("invalid_pick/2");
    const named = { pickText: ["New video. Go watch."] };
    expect(await code(() => setup("choose", { relayedFrom: CHAT, ...named }))).toBe(
      "relay_needs_verbatim/2",
    );
    expect(
      await code(() => setup("choose", { relayedFrom: CHAT, ...named, verbatim: " \n " })),
    ).toBe("relay_needs_verbatim/2");
    expect(await code(() => setup("choose", { ...named, verbatim: "a" }))).toBe(
      "relay_needs_source/2",
    );
    // A choice with no words of the person's behind it.
    expect(await code(() => setup("choose", named))).toBe("relay_needs_source/2");
    expect(await code(() => cmdSetup(worker(), world.root, "choose", { ...relay, ...named }))).toBe(
      "host_only/3",
    );
    expect(setupBytes()).toEqual(before);
  });
});

describe("bungo setup log, relayed", () => {
  const SAID = "Yes, go ahead with this.";
  async function proposed(): Promise<{ runId: string; ref: string }> {
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "outline");
    let ref = "";
    const { runId, collected } = await assistAndCollect(
      world,
      "voice-log",
      "voice-log.json",
      (run) => {
        ref = (run.context.refs ?? [])[0] as string;
        return {
          schema: "bungo-voice-log-proposal/v1",
          entries: [
            { source_ref: ref, direction: "brief approvals", note: "They answer in one line." },
            { source_ref: ref, direction: "plain yes", note: "No hedging." },
            { source_ref: ref, direction: "formal", note: "A guess." },
          ],
        };
      },
    );
    expect(collected.exit).toBe(0);
    world.human.interactive = false;
    return { runId, ref };
  }

  test("without a terminal or a relay it lists the entries, numbered and in full, and the relayed form", async () => {
    world.human.interactive = true;
    const { ref } = await proposed();
    const refused = await failure(() => setup("log"));
    expect(`${refused.code}/${refused.exit}`).toBe("needs_person/3");
    expect(refused.message).toContain(
      'Each entry reads "<proposed direction>: <the words you said>".',
    );
    expect(refused.message).toContain(
      `1) brief approvals: ${SAID}\n   · the proposed direction, then words you said (${ref}`,
    );
    expect(refused.message).toContain(`3) formal: ${SAID}`);
    expect(refused.message).toContain(
      'bungo setup log --relayed-from "<where they said it>" [--keep-text "<the entry\'s text>"]...',
    );
    expect((refused.details as { items: unknown[] }).items).toEqual([
      { number: "1", text: `brief approvals: ${SAID}`, source_ref: ref },
      { number: "2", text: `plain yes: ${SAID}`, source_ref: ref },
      { number: "3", text: `formal: ${SAID}`, source_ref: ref },
    ]);
    expect(fs.existsSync(setupFile("voice-log.json"))).toBe(false);
  });

  test("the entries named are filed, an edited one under the person's own direction; one not named is not", async () => {
    world.human.interactive = true;
    const { runId, ref } = await proposed();
    const result = await setup("log", {
      relayedFrom: CHAT,
      keepText: [`brief approvals: ${SAID}`],
      // Their words may hold "=" too: the entry's text is found before it.
      editText: [`plain yes:\n${SAID}=直接說 yes\n不繞圈 = 好`],
      verbatim: WORDS,
    });
    expect(result.exit).toBe(0);
    const log = readSetup<{ entries: Record<string, unknown>[] }>("voice-log.json");
    expect(log.entries).toEqual([
      expect.objectContaining({
        kind: "feedback",
        direction: "brief approvals",
        words: SAID,
        origin: { run_id: runId, ref },
        agent_note: "They answer in one line.",
        picked: { text: `brief approvals: ${SAID}`, matched_by: "content" },
        confirmation: WORDS,
        source: expect.objectContaining({
          kind: "relayed",
          said_at: CHAT,
          words_sha256: digest(WORDS),
        }),
      }),
      expect.objectContaining({
        direction: "直接說 yes\n不繞圈 = 好",
        picked: { text: `plain yes: ${SAID}`, matched_by: "content" },
        confirmation: WORDS,
      }),
    ]);
    expect(all(result)).toContain(`2 voice-log entries, relayed from "${CHAT}"`);
  });

  test("--no-entries files none; a selection that names no entry, or badly, is refused and records nothing", async () => {
    world.human.interactive = true;
    await proposed();
    const relay = { relayedFrom: CHAT, verbatim: "不要" };
    const keep = { keepText: [`formal: ${SAID}`] };
    expect(await code(() => setup("log", relay))).toBe("decision_required/2");
    // The direction alone, or a number, is not the entry's text.
    for (const text of ["formal", "3", "all"])
      expect(await code(() => setup("log", { ...relay, keepText: [text] })), text).toBe(
        "pick_mismatch/2",
      );
    expect(await code(() => setup("log", { ...relay, editText: [`formal: ${SAID}`] }))).toBe(
      "invalid_edit/2",
    );
    expect(await code(() => setup("log", { ...relay, editText: ["formal=x"] }))).toBe(
      "pick_mismatch/2",
    );
    expect(await code(() => setup("log", { ...relay, editText: ["=x"] }))).toBe(
      "pick_needs_text/2",
    );
    expect(
      await code(() =>
        setup("log", { ...relay, editText: [`formal: ${SAID}=a`, `formal: ${SAID}=b`] }),
      ),
    ).toBe("invalid_edit/2");
    expect(await code(() => setup("log", { ...relay, ...keep, noEntries: true }))).toBe(
      "invalid_selection/2",
    );
    expect(await code(() => setup("log", { ...keep, verbatim: "all" }))).toBe(
      "relay_needs_source/2",
    );
    expect(await code(() => setup("log", { relayedFrom: CHAT, ...keep }))).toBe(
      "relay_needs_verbatim/2",
    );
    expect(await code(() => cmdSetup(worker(), world.root, "log", { ...relay, ...keep }))).toBe(
      "host_only/3",
    );
    expect(fs.existsSync(setupFile("voice-log.json"))).toBe(false);
    const none = await setup("log", { ...relay, noEntries: true });
    expect(none.exit).toBe(0);
    expect(fs.existsSync(setupFile("voice-log.json"))).toBe(false);
    expect(await code(() => setup("log"))).toBe("no_proposals/3");
  });

  test("every entry is filed when every entry is named", async () => {
    world.human.interactive = true;
    await proposed();
    await setup("log", {
      relayedFrom: CHAT,
      keepText: ["brief approvals", "plain yes", "formal"].map((d) => `${d}: ${SAID}`),
      verbatim: "全部都對",
    });
    const log = readSetup<{ entries: { direction: string }[] }>("voice-log.json");
    expect(log.entries.map((e) => e.direction)).toEqual(["brief approvals", "plain yes", "formal"]);
  });
});

const CRAFT = {
  id: "craft",
  kind: "craft",
  description: "The writing, against the level of shortlisted award work for short copy.",
  pass: "A reader stops at the first line and can repeat the point.",
};
const REACH = {
  id: "reach",
  kind: "performance",
  description: "The title, against same-topic videos that did well.",
  pass: "The title is as specific as the best-performing fetched titles.",
  evidence_source: "Titles and view counts of same-topic videos, fetched with a data tool.",
};
const CANDIDATES = [
  {
    id: "reach-first",
    title: "Reach first",
    reason: "A new channel has to be found before it is judged on craft.",
    bars: [REACH],
  },
  {
    id: "craft-and-reach",
    recommended: true,
    title: "Craft and reach",
    reason: "This audience finds pieces by search and stays for the writing.",
    bars: [CRAFT, REACH],
  },
];

async function proposeStandard(candidates: unknown = CANDIDATES): Promise<{
  proposal: string;
  review: string;
}> {
  const proposal = await assistAndCollect(world, "standard", "standard-proposal.json", () => ({
    schema: "bungo-standard-proposal/v1",
    candidates,
  }));
  const review = await assistAndCollect(world, "standard-review", "review.json", passingReview);
  expect(review.collected.exit).toBe(0);
  return { proposal: proposal.runId, review: review.runId };
}

async function reviewedProposal(): Promise<{ proposal: string; review: string }> {
  fs.rmSync(standardFile(world));
  await relayProjectGoal();
  return proposeStandard();
}

const savedStandard = (): Record<string, unknown> =>
  JSON.parse(fs.readFileSync(standardFile(world), "utf8")) as Record<string, unknown>;

describe("bungo setup standard, relayed", () => {
  test("without a terminal or a relay it lists each standard and each of its bars, numbered and in full", async () => {
    await reviewedProposal();
    const refused = await failure(() => setup("standard"));
    expect(`${refused.code}/${refused.exit}`).toBe("needs_person/3");
    expect(refused.message).toContain(
      "1) Craft and reach\n   · recommended by the agent\n   · why: This audience finds pieces by search and stays for the writing.\n   · its bars, each named by its text:\n   1.1) The writing, against the level of shortlisted award work for short copy.\n        · kind: craft",
    );
    expect(refused.message).toContain(
      "2) Reach first\n   · why: A new channel has to be found before it is judged on craft.",
    );
    expect(refused.message).toContain('--pick-text "<the standard\'s title>"');
    expect((refused.details as { items: unknown[] }).items).toEqual([
      {
        number: "1",
        text: "Craft and reach",
        id: "craft-and-reach",
        recommended: true,
        bars: [
          { number: "1.1", text: CRAFT.description, id: "craft" },
          { number: "1.2", text: REACH.description, id: "reach" },
        ],
      },
      {
        number: "2",
        text: "Reach first",
        id: "reach-first",
        recommended: false,
        bars: [{ number: "2.1", text: REACH.description, id: "reach" }],
      },
    ]);
    expect(fs.existsSync(standardFile(world))).toBe(false);
  });

  test("the standard named by its title is written with each bar as the person decided, their reply, and what was matched", async () => {
    const { proposal, review } = await reviewedProposal();
    const criterion = "標題比抓到的標題中位數更清楚。\nNo clickbait.";
    const result = await setup("standard", {
      relayedFrom: CHAT,
      pickText: ["Craft and reach"],
      keepText: [CRAFT.description],
      editText: [`${REACH.description}=${criterion}`],
      verbatim: WORDS,
    });
    expect(result.exit).toBe(0);
    expect(savedStandard()).toMatchObject({
      title: "Craft and reach",
      bars: [CRAFT, { ...REACH, pass: criterion }],
      origin: { run_id: proposal, candidate: "craft-and-reach", review_run_id: review },
      tweaks: [{ bar: "reach", change: "pass_rewritten", verbatim: criterion }],
      picked: {
        text: "Craft and reach",
        matched_by: "content",
        bars: [
          { bar: "craft", text: CRAFT.description, change: "kept" },
          { bar: "reach", text: REACH.description, change: "pass_rewritten" },
        ],
      },
      confirmation: WORDS,
      source: { kind: "relayed", said_at: CHAT, words_sha256: digest(WORDS) },
    });
    expect(all(result)).toContain(`relayed from "${CHAT}"`);
    // It counts as chosen by a person, and is shown as relayed.
    const status = await setup("status");
    expect(all(status)).toMatch(/chosen by a person .*relayed from "chat, 2026-12-03"/);
    expect(
      (cmdNext(world.deps, world.root, STORY).data["warnings"] as string[] | undefined)?.join() ??
        "",
    ).not.toContain("carries no record of a person choosing it");
  });

  test("a bar dropped by its text; --pick-none records nothing", async () => {
    await reviewedProposal();
    await setup("standard", {
      relayedFrom: CHAT,
      pickText: ["Craft and reach"],
      keepText: [CRAFT.description],
      dropText: [REACH.description],
      verbatim: "只要 craft。",
    });
    expect(savedStandard()).toMatchObject({
      bars: [CRAFT],
      tweaks: [{ bar: "reach", change: "dropped", verbatim: "只要 craft。" }],
    });

    fs.rmSync(standardFile(world));
    await proposeStandard();
    const none = await setup("standard", { relayedFrom: CHAT, pickNone: true, verbatim: "都不要" });
    expect(none.exit).toBe(0);
    expect(none.data["recorded"]).toBeNull();
    expect(all(none)).toContain("the person chose none of the proposed standards");
    expect(fs.existsSync(standardFile(world))).toBe(false);
  });

  test("a number or an id, two standards, a bar not named, named twice or not of this standard, or no bar left is refused", async () => {
    await reviewedProposal();
    const relay = { relayedFrom: CHAT, verbatim: "the first" };
    const craft = { pickText: ["Craft and reach"] };
    const bars = { keepText: [CRAFT.description], dropText: [REACH.description] };
    expect(await code(() => setup("standard", relay))).toBe("decision_required/2");
    expect(await code(() => setup("standard", { ...relay, dropText: [REACH.description] }))).toBe(
      "decision_required/2",
    );
    for (const text of ["1", "craft-and-reach", "craft and reach"])
      expect(
        await code(() => setup("standard", { ...relay, pickText: [text], ...bars })),
        text,
      ).toBe("pick_mismatch/2");
    expect(
      await code(() =>
        setup("standard", { ...relay, pickText: ["Craft and reach", "Reach first"], ...bars }),
      ),
    ).toBe("invalid_pick/2");
    expect(
      await code(() =>
        setup("standard", { ...relay, pickNone: true, dropText: [REACH.description] }),
      ),
    ).toBe("invalid_pick/2");
    // Every bar of the standard is named once.
    const unnamed = await failure(() =>
      setup("standard", { ...relay, ...craft, keepText: [CRAFT.description] }),
    );
    expect(`${unnamed.code}/${unnamed.exit}`).toBe("bar_not_named/2");
    expect(unnamed.message).toContain("bar 1.2");
    expect(unnamed.message).toContain(`1.2) ${REACH.description}`);
    expect(
      await code(() =>
        setup("standard", {
          ...relay,
          ...craft,
          ...bars,
          editText: [`${REACH.description}=x`],
        }),
      ),
    ).toBe("invalid_pick/2");
    expect(
      await code(() =>
        setup("standard", {
          ...relay,
          ...craft,
          keepText: [CRAFT.description],
          editText: [`${REACH.description}=`],
        }),
      ),
    ).toBe("invalid_edit/2");
    // A bar of another standard is not a bar of this one.
    expect(
      await code(() =>
        setup("standard", { ...relay, pickText: ["Reach first"], keepText: [CRAFT.description] }),
      ),
    ).toBe("pick_mismatch/2");
    expect(
      await code(() =>
        setup("standard", { ...relay, pickText: ["Reach first"], dropText: [REACH.description] }),
      ),
    ).toBe("standard_empty/3");
    expect(await code(() => setup("standard", { ...craft, ...bars, verbatim: "1" }))).toBe(
      "relay_needs_source/2",
    );
    expect(await code(() => setup("standard", { relayedFrom: CHAT, ...craft, ...bars }))).toBe(
      "relay_needs_verbatim/2",
    );
    expect(
      await code(() => cmdSetup(worker(), world.root, "standard", { ...relay, ...craft, ...bars })),
    ).toBe("host_only/3");
    expect(fs.existsSync(standardFile(world))).toBe(false);
  });
});

describe("bungo setup principles, relayed", () => {
  const FLOOR = "house/fact-floor";
  const ADD = "Say a thing once. A hedge is a second, weaker way of saying it.";
  const EDITS = [
    {
      id: "e1",
      skill: FLOOR,
      change: "add",
      text: ADD,
      conflicts: [],
      scope: "project",
      note: "two reactions ask for fewer hedges",
    },
    {
      id: "e2",
      skill: FLOOR,
      change: "replace",
      find: "remove it.",
      text: "cut it.",
      conflicts: [],
      scope: "project",
      note: "plainer",
    },
  ];
  const E1 = `add to ${FLOOR}: ${ADD}`;
  const E2 = `replace in ${FLOOR}: remove it. -> cut it.`;
  const skillFile = (): string =>
    path.join(world.root, "story-rules", "skills", "fact-floor", "SKILL.md");

  async function reviewedEdits(): Promise<void> {
    world.human.interactive = true;
    await relayProjectGoal();
    draftAgent(world);
    for (const words of ["It sounds like an ad.", "Still too many hedges."]) {
      await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
      world.human.answers.push(words, "", "y");
      await cmdFeel(world.deps, world.root, QUICK);
    }
    await assistAndCollect(world, "principles", "principles-proposal.json", (run) => ({
      schema: "bungo-principles-proposal/v1",
      edits: EDITS.map((e) => ({ ...e, because: run.context.entries ?? [] })),
    }));
    await assistAndCollect(world, "principles-review", "review.json", (run) =>
      principlesReview(run),
    );
    world.human.interactive = false;
  }

  test("without a terminal or a relay it lists the edits, numbered and in full, and the relayed form", async () => {
    await reviewedEdits();
    const refused = await failure(() => setup("principles"));
    expect(`${refused.code}/${refused.exit}`).toBe("needs_person/3");
    expect(refused.message).toContain(`1) ${E1}\n   · id: e1`);
    expect(refused.message).toContain(`2) ${E2}\n   · id: e2`);
    expect(refused.message).toContain('"It sounds like an ad."');
    expect(refused.message).toContain("bungo setup principles --relayed-from");
    expect((refused.details as { items: unknown[] }).items).toEqual([
      { number: "1", text: E1, id: "e1" },
      { number: "2", text: E2, id: "e2" },
    ]);
    expect(fs.existsSync(setupFile("principles-updates.json"))).toBe(false);
  });

  test("the edits named by their text are made and recorded with the person's reply; one not named is not made", async () => {
    await reviewedEdits();
    const before = fs.readFileSync(skillFile(), "utf8");
    const result = await setup("principles", {
      relayedFrom: CHAT,
      keepText: [E1],
      verbatim: WORDS,
    });
    expect(result.exit).toBe(0);
    expect(fs.readFileSync(skillFile(), "utf8")).toBe(`${before.trimEnd()}\n\n${ADD}\n`);
    const updates = readSetup<{
      updates: {
        edits: { id: string; confirmed: boolean; answer: string; picked?: unknown }[];
        source: unknown;
      }[];
    }>("principles-updates.json");
    expect(updates.updates[0]?.source).toEqual({
      kind: "relayed",
      channel: "relay",
      said_at: CHAT,
      words_sha256: digest(WORDS),
      recorded_by: "bungo-host",
    });
    expect(updates.updates[0]?.edits.map((e) => [e.id, e.confirmed, e.answer, e.picked])).toEqual([
      ["e1", true, WORDS, { text: E1, matched_by: "content" }],
      ["e2", false, WORDS, undefined],
    ]);
    expect(all(result)).toContain(`1 principle edit(s) the person confirmed (e1)`);
    expect(all(result)).toContain(`relayed from "${CHAT}"`);
    // The count of reactions starts over, as after a typed confirmation.
    const status = (await setup("status")).data["principles_update"] as { reactions: number };
    expect(status.reactions).toBe(0);
  });

  test("--no-entries makes none; a selection that names no edit is refused", async () => {
    await reviewedEdits();
    const before = fs.readFileSync(skillFile(), "utf8");
    const relay = { relayedFrom: CHAT, verbatim: "先不要" };
    expect(await code(() => setup("principles", relay))).toBe("decision_required/2");
    for (const text of ["1", "e1", ADD])
      expect(await code(() => setup("principles", { ...relay, keepText: [text] })), text).toBe(
        "pick_mismatch/2",
      );
    // An edit's text with no wording after "=" rewords nothing (D-59 builds --edit-text here).
    expect(await code(() => setup("principles", { ...relay, editText: [`${E1}=`] }))).toBe(
      "invalid_edit/2",
    );
    expect(
      await code(() => setup("principles", { ...relay, keepText: [E1], noEntries: true })),
    ).toBe("invalid_selection/2");
    expect(await code(() => setup("principles", { keepText: [E1] }))).toBe("relay_needs_source/2");
    expect(await code(() => setup("principles", { relayedFrom: CHAT, keepText: [E1] }))).toBe(
      "relay_needs_verbatim/2",
    );
    expect(
      await code(() => cmdSetup(worker(), world.root, "principles", { ...relay, keepText: [E1] })),
    ).toBe("host_only/3");
    expect(fs.existsSync(setupFile("principles-updates.json"))).toBe(false);
    const none = await setup("principles", { ...relay, noEntries: true });
    expect(none.exit).toBe(0);
    expect(fs.readFileSync(skillFile(), "utf8")).toBe(before);
    const updates = readSetup<{ updates: { edits: { confirmed: boolean }[] }[] }>(
      "principles-updates.json",
    );
    expect(updates.updates[0]?.edits.map((e) => e.confirmed)).toEqual([false, false]);
  });
});

describe("D-14: a relayed pick is bound to the content the person was shown", () => {
  /** Lines with non-ASCII text over several lines, and two that read the same apart from spacing. */
  const TRICKY = [
    {
      id: "q1",
      says: "Slow down",
      a: { text: "慢慢來，\n  別急 —— «naïve» 🙂", trait: "gentle" },
      b: { text: "Hurry up.", trait: "blunt" },
    },
    {
      id: "q2",
      says: "Try it",
      a: { text: "Try it.\nThis week.", trait: "short" },
      b: { text: "Maybe give it a go sometime.", trait: "loose" },
    },
    {
      id: "q3",
      says: "Try it, again",
      a: { text: "Try it.   This\tweek.", trait: "short again" },
      b: { text: "Do give it a try.", trait: "polite" },
    },
  ];

  async function tricky(pairs: unknown = TRICKY): Promise<void> {
    await assistAndCollect(world, "samples", "samples.json", () => ({
      schema: "bungo-voice-samples/v1",
      pairs,
    }));
    await assistAndCollect(world, "samples-review", "review.json", passingReview);
  }

  test("a match: the text may be spaced and broken differently, and what is stored is the item as shown, byte for byte", async () => {
    await relayProjectGoal();
    await tricky();
    const shown = await failure(() => setup("choose"));
    // The listing prints the whole line, its later lines indented under the first.
    expect(shown.message).toContain(
      "  1) 慢慢來，\n       別急 —— «naïve» 🙂\n     · sounds: gentle",
    );
    const result = await setup("choose", {
      relayedFrom: CHAT,
      pickText: ["慢慢來， 別急 —— «naïve» 🙂"],
      verbatim: WORDS,
    });
    expect(result.exit).toBe(0);
    const entry = readSetup<{ entries: Record<string, unknown>[] }>("voice-log.json").entries[0];
    expect(entry?.["words"]).toBe("慢慢來，\n  別急 —— «naïve» 🙂");
    expect(entry?.["picked"]).toEqual({
      text: "慢慢來，\n  別急 —— «naïve» 🙂",
      matched_by: "content",
    });
    expect(entry?.["confirmation"]).toBe(WORDS);
  });

  test("ambiguity: two lines that read the same apart from spacing are not told apart, and both are listed", async () => {
    await relayProjectGoal();
    await tricky();
    const before = setupBytes();
    const refused = await failure(() =>
      setup("choose", { relayedFrom: CHAT, pickText: ["Try it. This week."], verbatim: "this" }),
    );
    expect(`${refused.code}/${refused.exit}`).toBe("pick_ambiguous/2");
    expect(refused.message).toContain("is the text of 2 sample lines (3, 5)");
    expect(refused.message).toContain("  3) Try it.\n     This week.");
    expect(refused.message).toContain("  5) Try it.   This\tweek.");
    expect(setupBytes()).toEqual(before);
    // A line that is not one of the two is still picked.
    expect(
      (await setup("choose", { relayedFrom: CHAT, pickText: ["Hurry up."], verbatim: "this" }))
        .exit,
    ).toBe(0);
  });

  test("a stale proposal: a line of the set the person saw is refused once another set is the latest, and the new lines are listed", async () => {
    await reviewedSamples();
    const seen = await failure(() => setup("choose"));
    expect(seen.message).toContain("  6) Perhaps you could find a moment to try it.");
    // A new set is proposed and reviewed before the person's answer is relayed.
    await tricky();
    const before = setupBytes();
    const refused = await failure(() =>
      setup("choose", {
        relayedFrom: CHAT,
        pickText: ["Perhaps you could find a moment to try it."],
        verbatim: "the soft one",
      }),
    );
    expect(`${refused.code}/${refused.exit}`).toBe("pick_mismatch/2");
    expect(refused.message).toContain("the proposal has changed since");
    expect(refused.message).toContain("  2) Hurry up.");
    expect(refused.message).not.toContain("Perhaps you could find a moment to try it.\n");
    expect(
      (refused.details as { items: { text: string }[] }).items.map((item) => item.text),
    ).toEqual(TRICKY.flatMap((pair) => [pair.a.text, pair.b.text]));
    expect(setupBytes()).toEqual(before);
  });

  test("a stale standard: the same title with a bar the person was not shown is not recorded", async () => {
    await reviewedProposal();
    const relayed = {
      relayedFrom: CHAT,
      pickText: ["Craft and reach"],
      keepText: [CRAFT.description, REACH.description],
      verbatim: "the recommended one, as it is",
    };
    // A new proposal keeps the title and adds a bar.
    const EXTRA = { id: "plain", kind: "other", description: "Plain words.", pass: "No jargon." };
    await proposeStandard([{ ...CANDIDATES[1], bars: [CRAFT, REACH, EXTRA] }, CANDIDATES[0]]);
    const refused = await failure(() => setup("standard", relayed));
    expect(`${refused.code}/${refused.exit}`).toBe("bar_not_named/2");
    expect(refused.message).toContain("1.3) Plain words.");
    expect(fs.existsSync(standardFile(world))).toBe(false);
  });

  test("--json: the listing carries each item's full text, and a refused pick the items proposed now", async () => {
    await relayProjectGoal();
    await tricky();
    const listed = await cli(["setup", "choose", "--json"]);
    expect(listed.code).toBe(3);
    const error = (
      JSON.parse(listed.out) as { error: { code: string; details: { items: { text: string }[] } } }
    ).error;
    expect(error.code).toBe("needs_person");
    expect(error.details.items[0]?.text).toBe("慢慢來，\n  別急 —— «naïve» 🙂");
    const refused = await cli([
      "setup",
      "choose",
      "--relayed-from",
      CHAT,
      "--pick-text",
      "Not shown.",
      "--verbatim",
      "x",
      "--json",
    ]);
    expect(refused.code).toBe(2);
    const mismatch = (
      JSON.parse(refused.out) as { error: { code: string; details: { items: unknown[] } } }
    ).error;
    expect(mismatch.code).toBe("pick_mismatch");
    expect(mismatch.details.items).toHaveLength(6);
  });
});

describe("every refusal on a relayed path names the relayed form, ready to fill in", () => {
  test("missing place, missing or empty words, no terminal: each message holds the template", async () => {
    const cases: [string, SetupOptions, string][] = [
      ["choose", { pickText: ["a line"], verbatim: "a" }, "relay_needs_source"],
      ["choose", { relayedFrom: CHAT, pickText: ["a line"] }, "relay_needs_verbatim"],
      ["choose", { relayedFrom: CHAT, pickNone: true, verbatim: "  " }, "relay_needs_verbatim"],
      ["log", { keepText: ["an entry"], verbatim: "y" }, "relay_needs_source"],
      ["log", { relayedFrom: CHAT, keepText: ["an entry"] }, "relay_needs_verbatim"],
      ["standard", { pickText: ["a title"], verbatim: "1" }, "relay_needs_source"],
      [
        "standard",
        { relayedFrom: CHAT, pickText: ["a title"], verbatim: "" },
        "relay_needs_verbatim",
      ],
      ["principles", { keepText: ["an edit"], verbatim: "y" }, "relay_needs_source"],
      ["principles", { relayedFrom: CHAT, noEntries: true }, "relay_needs_verbatim"],
      ["goal", { channel: "x" }, "relay_needs_source"],
      ["goal", { relayedFrom: CHAT, channel: "" }, "relay_needs_verbatim"],
    ];
    for (const [action, options, wanted] of cases) {
      const refused = await failure(() => setup(action, options));
      expect(refused.code, `${action} ${JSON.stringify(options)}`).toBe(wanted);
      expect(refused.message, action).toContain(
        `bungo setup ${action} --relayed-from "<where they said it>"`,
      );
    }
    const goal = await failure(() =>
      cmdGoal(world.deps, world.root, QUICK, "copy", { answers: { audience: "x" } }),
    );
    expect(goal.code).toBe("relay_needs_source");
    expect(goal.message).toContain(
      `bungo goal --story ${QUICK} --relayed-from "<where they said it>"`,
    );
    // And a 0.6.4 path, the same way.
    const keep = await failure(() =>
      setup("keep", { skill: "house/voice-demo", sentence: "ab", relayedFrom: CHAT }),
    );
    expect(keep.code).toBe("relay_needs_verbatim");
    expect(keep.message).toContain("bungo setup keep --sentence <sha256 prefix> --relayed-from");
  });
});

describe("relay flags at the command line", () => {
  test("each multi-answer setup step takes its own decision flags and no other", async () => {
    for (const [action, flag] of [
      ["choose", "--drop-text"],
      ["choose", "--no-entries"],
      ["log", "--drop-text"],
      ["log", "--pick-none"],
      ["standard", "--no-entries"],
      ["principles", "--pick-text"],
      ["principles", "--drop-text"],
      ["status", "--relayed-from"],
      ["lint", "--pick-text"],
    ] as const) {
      const bare = flag === "--no-entries" || flag === "--pick-none";
      const refused = await cli(bare ? ["setup", action, flag] : ["setup", action, flag, "1"]);
      expect(refused.code, `${action} ${flag}`).toBe(2);
      expect(refused.err, `${action} ${flag}`).toContain(
        `bungo setup ${action} does not take ${flag}`,
      );
    }
    // feel and accept do not take the setup goal's flags, or a setup pick.
    expect((await cli(["accept", "--story", QUICK, "--channel", "x"])).code).toBe(2);
    expect((await cli(["feel", "--story", QUICK, "--pick-text", "a line"])).code).toBe(2);
  });

  test("a pick by number or id, the 0.6.5 form, is refused with the flag that takes the text; nothing is recorded", async () => {
    await reviewedSamples();
    const before = setupBytes();
    for (const argv of [
      ["setup", "choose", "--relayed-from", CHAT, "--pick", "p1=a", "--verbatim", "a"],
      ["setup", "log", "--relayed-from", CHAT, "--keep", "1", "--verbatim", "y"],
      ["setup", "standard", "--relayed-from", CHAT, "--drop", "reach", "--verbatim", "y"],
      ["feel", "--story", QUICK, "--relayed-from", CHAT, "--edit", "1=x", "--verbatim", "y"],
    ]) {
      const refused = await cli(argv);
      const flag = argv.find((a) => ["--pick", "--keep", "--drop", "--edit"].includes(a)) as string;
      expect(refused.code, flag).toBe(2);
      expect(refused.err, flag).toContain(`${flag} named an item by its number or id until 0.6.6`);
      expect(refused.err, flag).toContain(`${flag}-text "<the item's text>"`);
      expect(refused.err, flag).toContain("Nothing was read or recorded.");
    }
    expect(setupBytes()).toEqual(before);
    expect(quickRecords().some((r) => r["type"] === "reaction")).toBe(false);
  });

  test("setup choose at the command line: each --pick-text is one item, commas and line breaks included, and the words arrive unchanged", async () => {
    await reviewedSamples();
    const result = await cli([
      "setup",
      "choose",
      "--relayed-from",
      CHAT,
      "--pick-text",
      "New video. Go watch.",
      "--pick-text",
      "You will be glad to hear\nthere is no charge.",
      "--verbatim",
      WORDS,
      "--json",
    ]);
    expect(result.code).toBe(0);
    const out = JSON.parse(result.out) as {
      recorded: { confirmation: string; picked: { text: string } }[];
      source: unknown;
    };
    expect(out.recorded.map((e) => e.confirmation)).toEqual([WORDS, WORDS]);
    expect(out.recorded.map((e) => e.picked.text)).toEqual([
      "New video. Go watch.",
      "You will be glad to hear there is no charge.",
    ]);
    expect(out.source).toMatchObject({ kind: "relayed", said_at: CHAT });
  });
});
