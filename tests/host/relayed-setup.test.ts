/**
 * 0.6.5: no step needs a terminal. The project's default goal and the setup
 * choices that take several answers (choose, log, standard, principles) take
 * the person's words relayed by the agent they talk to, like goal, feel,
 * accept, approve, voice, keep and decide. What the person picked is named
 * with flags; their own words come only as --verbatim (or --edit text, which
 * is theirs too). A goal's answers can also come in one JSON file.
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
    expect(all(before)).toContain("Draft loop: no goal on record yet");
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
    expect(all(cmdNext(world.deps, world.root, QUICK))).not.toContain("no goal on record");
  });

  test("an answer not given keeps what the project has; without a goal on record it is refused", async () => {
    const partial = { relayedFrom: CHAT, language: "en" };
    expect(await code(() => setup("goal", partial))).toBe("goal_incomplete/2");
    const incomplete = await failure(() => setup("goal", partial));
    expect(incomplete.message).toContain(
      'No answer for "Which channel is this project for?" (--channel)',
    );
    expect(incomplete.message).toContain("bungo setup goal --relayed-from");
    expect(fs.existsSync(setupFile("goal.json"))).toBe(false);

    await relayProjectGoal();
    const changed = await setup("goal", { relayedFrom: "call", answers: { takeaway: "新的重點" } });
    expect(changed.data["kept_previous"]).toEqual([
      "channel",
      "language",
      "audience",
      "desired_action",
    ]);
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
    for (const flag of ["--pick", "--keep", "--story"]) {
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
  test("without a terminal or a relay it shows the pairs and the relayed form, and records nothing", async () => {
    await reviewedSamples();
    const before = setupBytes();
    const refused = await failure(() => setup("choose"));
    expect(`${refused.code}/${refused.exit}`).toBe("needs_person/3");
    expect(refused.message).toContain(
      'bungo setup choose --relayed-from "<where they said it>" --pick <pair id>=<a|b>... --verbatim "<their exact words>"',
    );
    expect(refused.message).toContain("p1: A new video is out\n  a) New video. Go watch.");
    expect(refused.message).toContain("never a summary");
    expect((refused.details as { pairs: unknown[] }).pairs).toHaveLength(3);
    expect(setupBytes()).toEqual(before);
  });

  test("the lines named are recorded with the person's reply byte for byte; a pair not named is set aside", async () => {
    const { samples, review } = await reviewedSamples();
    const result = await setup("choose", {
      relayedFrom: CHAT,
      pick: ["p1=a", "p3=B,p2=neither"],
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
        confirmation: WORDS,
        source,
      }),
      expect.objectContaining({
        direction: "soft and tentative",
        origin: expect.objectContaining({ pair: "p3", chosen: "b" }),
        confirmation: WORDS,
        source,
      }),
    ]);
    expect(all(result)).toContain(`2 choice(s) in the voice log, relayed from "${CHAT}"`);
    // The set is used up.
    expect(
      await code(() => setup("choose", { relayedFrom: CHAT, pick: ["none"], verbatim: "x" })),
    ).toBe("samples_missing/3");
  });

  test("--pick none sets the lines aside and records no entry", async () => {
    await reviewedSamples();
    const result = await setup("choose", {
      relayedFrom: CHAT,
      pick: ["none"],
      verbatim: "都不像我們。",
    });
    expect(result.exit).toBe(0);
    expect(fs.existsSync(setupFile("voice-log.json"))).toBe(false);
    expect(all(result)).toContain("no line picked; these sample lines are set aside");
    expect(await code(() => setup("choose"))).toBe("samples_missing/3");
  });

  test("a relay that does not name a choice, names it badly, or has no words is refused", async () => {
    await reviewedSamples();
    const before = setupBytes();
    const relay = { relayedFrom: CHAT, verbatim: "a for the first" };
    const refused = await failure(() => setup("choose", relay));
    expect(`${refused.code}/${refused.exit}`).toBe("decision_required/2");
    expect(refused.message).toContain("Nothing is chosen for them");
    expect(refused.message).toContain("p2: The tool is free");
    expect(await code(() => setup("choose", { ...relay, pick: ["p9=a"] }))).toBe("unknown_pair/2");
    expect(await code(() => setup("choose", { ...relay, pick: ["p1=c"] }))).toBe(
      "choice_unclear/2",
    );
    expect(await code(() => setup("choose", { ...relay, pick: ["p1"] }))).toBe("invalid_pick/2");
    expect(await code(() => setup("choose", { ...relay, pick: ["none", "p1=a"] }))).toBe(
      "invalid_pick/2",
    );
    expect(await code(() => setup("choose", { ...relay, pick: ["p1=a", "p1=b"] }))).toBe(
      "invalid_pick/2",
    );
    expect(await code(() => setup("choose", { relayedFrom: CHAT, pick: ["p1=a"] }))).toBe(
      "relay_needs_verbatim/2",
    );
    expect(
      await code(() => setup("choose", { relayedFrom: CHAT, pick: ["p1=a"], verbatim: " \n " })),
    ).toBe("relay_needs_verbatim/2");
    expect(await code(() => setup("choose", { pick: ["p1=a"], verbatim: "a" }))).toBe(
      "relay_needs_source/2",
    );
    // A choice with no words of the person's behind it.
    expect(await code(() => setup("choose", { pick: ["p1=a"] }))).toBe("relay_needs_source/2");
    expect(
      await code(() => cmdSetup(worker(), world.root, "choose", { ...relay, pick: ["p1=a"] })),
    ).toBe("host_only/3");
    expect(setupBytes()).toEqual(before);
  });
});

describe("bungo setup log, relayed", () => {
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

  test("without a terminal or a relay it shows the numbered entries and the relayed form", async () => {
    world.human.interactive = true;
    await proposed();
    const refused = await failure(() => setup("log"));
    expect(`${refused.code}/${refused.exit}`).toBe("needs_person/3");
    expect(refused.message).toContain("1) You said (");
    expect(refused.message).toContain("3) You said (");
    expect(refused.message).toContain("Proposed direction: formal");
    expect(refused.message).toContain(
      'bungo setup log --relayed-from "<where they said it>" --keep',
    );
    expect(fs.existsSync(setupFile("voice-log.json"))).toBe(false);
  });

  test("the entries kept are filed, an edited one under the person's own direction; one not named is not", async () => {
    world.human.interactive = true;
    const { runId, ref } = await proposed();
    const result = await setup("log", {
      relayedFrom: CHAT,
      keep: ["1"],
      edit: ["2=直接說 yes\n不繞圈"],
      verbatim: WORDS,
    });
    expect(result.exit).toBe(0);
    const log = readSetup<{ entries: Record<string, unknown>[] }>("voice-log.json");
    expect(log.entries).toEqual([
      expect.objectContaining({
        kind: "feedback",
        direction: "brief approvals",
        words: "Yes, go ahead with this.",
        origin: { run_id: runId, ref },
        agent_note: "They answer in one line.",
        confirmation: WORDS,
        source: expect.objectContaining({
          kind: "relayed",
          said_at: CHAT,
          words_sha256: digest(WORDS),
        }),
      }),
      expect.objectContaining({ direction: "直接說 yes\n不繞圈", confirmation: WORDS }),
    ]);
    expect(all(result)).toContain(`2 voice-log entries, relayed from "${CHAT}"`);
  });

  test("--no-entries files none; a bad selection is refused and records nothing", async () => {
    world.human.interactive = true;
    await proposed();
    const relay = { relayedFrom: CHAT, verbatim: "不要" };
    expect(await code(() => setup("log", relay))).toBe("decision_required/2");
    expect(await code(() => setup("log", { ...relay, keep: ["4"] }))).toBe("unknown_entry/2");
    expect(await code(() => setup("log", { ...relay, keep: ["first"] }))).toBe("unknown_entry/2");
    expect(await code(() => setup("log", { ...relay, edit: ["2"] }))).toBe("invalid_edit/2");
    expect(await code(() => setup("log", { ...relay, keep: ["1"], noEntries: true }))).toBe(
      "invalid_selection/2",
    );
    expect(await code(() => setup("log", { keep: ["all"], verbatim: "all" }))).toBe(
      "relay_needs_source/2",
    );
    expect(await code(() => setup("log", { relayedFrom: CHAT, keep: ["all"] }))).toBe(
      "relay_needs_verbatim/2",
    );
    expect(await code(() => cmdSetup(worker(), world.root, "log", { ...relay, keep: ["1"] }))).toBe(
      "host_only/3",
    );
    expect(fs.existsSync(setupFile("voice-log.json"))).toBe(false);
    const none = await setup("log", { ...relay, noEntries: true });
    expect(none.exit).toBe(0);
    expect(fs.existsSync(setupFile("voice-log.json"))).toBe(false);
    expect(await code(() => setup("log"))).toBe("no_proposals/3");
  });

  test("--keep all files every entry", async () => {
    world.human.interactive = true;
    await proposed();
    await setup("log", { relayedFrom: CHAT, keep: ["all"], verbatim: "全部都對" });
    const log = readSetup<{ entries: { direction: string }[] }>("voice-log.json");
    expect(log.entries.map((e) => e.direction)).toEqual(["brief approvals", "plain yes", "formal"]);
  });
});

describe("bungo setup standard, relayed", () => {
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

  async function reviewedProposal(): Promise<{ proposal: string; review: string }> {
    fs.rmSync(standardFile(world));
    await relayProjectGoal();
    const proposal = await assistAndCollect(world, "standard", "standard-proposal.json", () => ({
      schema: "bungo-standard-proposal/v1",
      candidates: CANDIDATES,
    }));
    const review = await assistAndCollect(world, "standard-review", "review.json", passingReview);
    expect(review.collected.exit).toBe(0);
    return { proposal: proposal.runId, review: review.runId };
  }

  test("without a terminal or a relay it shows the candidates, numbered and with ids, and the relayed form", async () => {
    await reviewedProposal();
    const refused = await failure(() => setup("standard"));
    expect(`${refused.code}/${refused.exit}`).toBe("needs_person/3");
    expect(refused.message).toContain("1) Craft and reach   (recommended)   [id craft-and-reach]");
    expect(refused.message).toContain("2) Reach first   [id reach-first]");
    expect(refused.message).toContain("--pick <number|id|none>");
    expect(fs.existsSync(standardFile(world))).toBe(false);
  });

  test("the standard named is written with the person's reply and their own pass criterion; bars not named stay", async () => {
    const { proposal, review } = await reviewedProposal();
    const criterion = "標題比抓到的標題中位數更清楚。\nNo clickbait.";
    const result = await setup("standard", {
      relayedFrom: CHAT,
      pick: ["1"],
      edit: [`reach=${criterion}`],
      verbatim: WORDS,
    });
    expect(result.exit).toBe(0);
    const saved = JSON.parse(fs.readFileSync(standardFile(world), "utf8")) as Record<
      string,
      unknown
    >;
    expect(saved).toMatchObject({
      title: "Craft and reach",
      bars: [CRAFT, { ...REACH, pass: criterion }],
      origin: { run_id: proposal, candidate: "craft-and-reach", review_run_id: review },
      tweaks: [{ bar: "reach", change: "pass_rewritten", verbatim: criterion }],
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

  test("by id, with a bar dropped; --pick none records nothing", async () => {
    await reviewedProposal();
    await setup("standard", {
      relayedFrom: CHAT,
      pick: ["craft-and-reach"],
      drop: ["reach"],
      verbatim: "只要 craft。",
    });
    const saved = JSON.parse(fs.readFileSync(standardFile(world), "utf8")) as Record<
      string,
      unknown
    >;
    expect(saved).toMatchObject({
      bars: [CRAFT],
      tweaks: [{ bar: "reach", change: "dropped", verbatim: "只要 craft。" }],
    });

    fs.rmSync(standardFile(world));
    await assistAndCollect(world, "standard", "standard-proposal.json", () => ({
      schema: "bungo-standard-proposal/v1",
      candidates: CANDIDATES,
    }));
    await assistAndCollect(world, "standard-review", "review.json", passingReview);
    const none = await setup("standard", { relayedFrom: CHAT, pick: ["none"], verbatim: "都不要" });
    expect(none.exit).toBe(0);
    expect(none.data["recorded"]).toBeNull();
    expect(all(none)).toContain("the person chose none of the proposed standards");
    expect(fs.existsSync(standardFile(world))).toBe(false);
  });

  test("a bad pick, an unknown bar, a bar both dropped and edited, or no bar left is refused", async () => {
    await reviewedProposal();
    const relay = { relayedFrom: CHAT, verbatim: "the first" };
    expect(await code(() => setup("standard", relay))).toBe("decision_required/2");
    expect(await code(() => setup("standard", { ...relay, drop: ["reach"] }))).toBe(
      "decision_required/2",
    );
    expect(await code(() => setup("standard", { ...relay, pick: ["3"] }))).toBe("choice_unclear/2");
    expect(await code(() => setup("standard", { ...relay, pick: ["1", "2"] }))).toBe(
      "invalid_pick/2",
    );
    expect(await code(() => setup("standard", { ...relay, pick: ["1 because"] }))).toBe(
      "invalid_pick/2",
    );
    expect(await code(() => setup("standard", { ...relay, pick: ["none"], drop: ["reach"] }))).toBe(
      "invalid_pick/2",
    );
    expect(await code(() => setup("standard", { ...relay, pick: ["1"], drop: ["speed"] }))).toBe(
      "unknown_bar/2",
    );
    expect(
      await code(() =>
        setup("standard", { ...relay, pick: ["1"], drop: ["reach"], edit: ["reach=x"] }),
      ),
    ).toBe("invalid_edit/2");
    expect(await code(() => setup("standard", { ...relay, pick: ["1"], edit: ["reach="] }))).toBe(
      "invalid_edit/2",
    );
    expect(await code(() => setup("standard", { ...relay, pick: ["2"], drop: ["reach"] }))).toBe(
      "standard_empty/3",
    );
    expect(await code(() => setup("standard", { pick: ["1"], verbatim: "1" }))).toBe(
      "relay_needs_source/2",
    );
    expect(await code(() => setup("standard", { relayedFrom: CHAT, pick: ["1"] }))).toBe(
      "relay_needs_verbatim/2",
    );
    expect(
      await code(() => cmdSetup(worker(), world.root, "standard", { ...relay, pick: ["1"] })),
    ).toBe("host_only/3");
    expect(fs.existsSync(standardFile(world))).toBe(false);
  });
});

describe("bungo setup principles, relayed", () => {
  const FLOOR = "house/fact-floor";
  const EDITS = [
    {
      id: "e1",
      skill: FLOOR,
      change: "add",
      text: "Say a thing once. A hedge is a second, weaker way of saying it.",
      note: "two reactions ask for fewer hedges",
    },
    {
      id: "e2",
      skill: FLOOR,
      change: "replace",
      find: "remove it.",
      text: "cut it.",
      note: "plainer",
    },
  ];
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
    await assistAndCollect(world, "principles-review", "review.json", (run) => ({
      schema: "bungo-review/v1",
      verdict: "pass",
      reviewed: run.review_targets.map(({ role, attempt_id, tree_sha256 }) => ({
        role,
        attempt_id,
        tree_sha256,
      })),
      findings: [],
      cards: [],
    }));
    world.human.interactive = false;
  }

  test("without a terminal or a relay it shows the numbered edits and the relayed form", async () => {
    await reviewedEdits();
    const refused = await failure(() => setup("principles"));
    expect(`${refused.code}/${refused.exit}`).toBe("needs_person/3");
    expect(refused.message).toContain("1) e1: add in house/fact-floor");
    expect(refused.message).toContain("2) e2: replace in house/fact-floor");
    expect(refused.message).toContain('"It sounds like an ad."');
    expect(refused.message).toContain("bungo setup principles --relayed-from");
    expect(fs.existsSync(setupFile("principles-updates.json"))).toBe(false);
  });

  test("the edits kept are made and recorded with the person's reply; one not named is not made", async () => {
    await reviewedEdits();
    const before = fs.readFileSync(skillFile(), "utf8");
    const result = await setup("principles", { relayedFrom: CHAT, keep: ["1"], verbatim: WORDS });
    expect(result.exit).toBe(0);
    expect(fs.readFileSync(skillFile(), "utf8")).toBe(
      `${before.trimEnd()}\n\nSay a thing once. A hedge is a second, weaker way of saying it.\n`,
    );
    const updates = readSetup<{
      updates: { edits: { id: string; confirmed: boolean; answer: string }[]; source: unknown }[];
    }>("principles-updates.json");
    expect(updates.updates[0]?.source).toEqual({
      kind: "relayed",
      channel: "relay",
      said_at: CHAT,
      words_sha256: digest(WORDS),
      recorded_by: "bungo-host",
    });
    expect(updates.updates[0]?.edits.map((e) => [e.id, e.confirmed, e.answer])).toEqual([
      ["e1", true, WORDS],
      ["e2", false, WORDS],
    ]);
    expect(all(result)).toContain(`1 principle edit(s) the person confirmed (e1)`);
    expect(all(result)).toContain(`relayed from "${CHAT}"`);
    // The count of reactions starts over, as after a typed confirmation.
    const status = (await setup("status")).data["principles_update"] as { reactions: number };
    expect(status.reactions).toBe(0);
  });

  test("--no-entries makes none; a bad selection is refused", async () => {
    await reviewedEdits();
    const before = fs.readFileSync(skillFile(), "utf8");
    const relay = { relayedFrom: CHAT, verbatim: "先不要" };
    expect(await code(() => setup("principles", relay))).toBe("decision_required/2");
    expect(await code(() => setup("principles", { ...relay, keep: ["3"] }))).toBe(
      "unknown_entry/2",
    );
    expect(
      await code(() => setup("principles", { ...relay, keep: ["all"], noEntries: true })),
    ).toBe("invalid_selection/2");
    expect(await code(() => setup("principles", { keep: ["1"] }))).toBe("relay_needs_source/2");
    expect(await code(() => setup("principles", { relayedFrom: CHAT, keep: ["1"] }))).toBe(
      "relay_needs_verbatim/2",
    );
    expect(
      await code(() => cmdSetup(worker(), world.root, "principles", { ...relay, keep: ["1"] })),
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

describe("every refusal on a relayed path names the relayed form, ready to fill in", () => {
  test("missing place, missing or empty words, no terminal: each message holds the template", async () => {
    const cases: [string, SetupOptions, string][] = [
      ["choose", { pick: ["p1=a"], verbatim: "a" }, "relay_needs_source"],
      ["choose", { relayedFrom: CHAT, pick: ["p1=a"] }, "relay_needs_verbatim"],
      ["choose", { relayedFrom: CHAT, pick: ["p1=a"], verbatim: "  " }, "relay_needs_verbatim"],
      ["log", { keep: ["1"], verbatim: "y" }, "relay_needs_source"],
      ["log", { relayedFrom: CHAT, keep: ["1"] }, "relay_needs_verbatim"],
      ["standard", { pick: ["1"], verbatim: "1" }, "relay_needs_source"],
      ["standard", { relayedFrom: CHAT, pick: ["1"], verbatim: "" }, "relay_needs_verbatim"],
      ["principles", { keep: ["1"], verbatim: "y" }, "relay_needs_source"],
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
      ["choose", "--drop"],
      ["choose", "--no-entries"],
      ["log", "--drop"],
      ["standard", "--no-entries"],
      ["principles", "--pick"],
      ["status", "--relayed-from"],
      ["lint", "--pick"],
    ] as const) {
      const argv = flag === "--no-entries" ? ["setup", action, flag] : ["setup", action, flag, "1"];
      const refused = await cli(argv);
      expect(refused.code, `${action} ${flag}`).toBe(2);
      expect(refused.err, `${action} ${flag}`).toContain(
        `bungo setup ${action} does not take ${flag}`,
      );
    }
    // feel and accept do not take the setup goal's flags.
    expect((await cli(["accept", "--story", QUICK, "--channel", "x"])).code).toBe(2);
    expect((await cli(["feel", "--story", QUICK, "--pick", "p1=a"])).code).toBe(2);
  });

  test("setup choose at the command line: the comma form and the words arrive unchanged", async () => {
    await reviewedSamples();
    const result = await cli([
      "setup",
      "choose",
      "--relayed-from",
      CHAT,
      "--pick",
      "p1=a,p2=b",
      "--verbatim",
      WORDS,
      "--json",
    ]);
    expect(result.code).toBe(0);
    const out = JSON.parse(result.out) as { recorded: { confirmation: string }[]; source: unknown };
    expect(out.recorded.map((e) => e.confirmation)).toEqual([WORDS, WORDS]);
    expect(out.source).toMatchObject({ kind: "relayed", said_at: CHAT });
  });
});
