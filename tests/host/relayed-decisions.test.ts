/**
 * 0.6.4: decisions a person relays through the agent they talk to (approve,
 * setup keep, voice), commands that refuse flags they do not take, the
 * registered-skill check of setup lint, the goal's relay message and the
 * route messages.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { BungoError } from "../../src/core/errors.ts";
import { closestIds } from "../../src/core/suggest.ts";
import {
  cmdApprove,
  cmdDraft,
  cmdGoal,
  cmdLock,
  cmdSetup,
  type CommandResult,
} from "../../src/host/commands.ts";
import {
  advance,
  draftAgent,
  editShared,
  makeWorld,
  nextStep,
  QUICK,
  readStory,
  recordSetupGoal,
  STORY,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(() => {
  world = makeWorld();
});
afterEach(() => world.cleanup());

const CHAT = "chat, 2026-12-03";
const VOICE = "house/voice-demo";
const ledgerFile = (id: string): string =>
  path.join(world.root, "story-ledger", "stories", `${id}.json`);
const setupFile = (name: string): string => path.join(world.root, "story-rules", "setup", name);
const all = (result: CommandResult): string => result.text.join("\n");

async function failure(fn: () => unknown): Promise<BungoError | null> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  return null;
}

async function code(fn: () => unknown): Promise<string> {
  const error = await failure(fn);
  return error ? `${error.code}/${error.exit}` : "no error";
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

/** Bring the staged path to its first approval gate, then leave nobody at the terminal. */
async function atApproval(): Promise<string> {
  const step = await advance(world, (s) => s.kind === "human" && s.record === "approval");
  if (step.kind !== "human") throw new Error("expected an approval gate");
  world.human.interactive = false;
  world.human.asked.length = 0;
  return step.gate;
}

describe("bungo approve, relayed by the agent the person talks to", () => {
  test("the approval is the person's, marked as relayed, and bound to the stage's seal like a typed one", async () => {
    const gate = await atApproval();
    const before = fs.readFileSync(ledgerFile(STORY), "utf8");
    const relayedResult = await cmdApprove(world.deps, world.root, STORY, gate, {
      relayedFrom: CHAT,
      verbatim: "GO, this is the right topic.",
    });
    expect(relayedResult.exit).toBe(0);
    expect(world.human.asked).toEqual([]);
    const relayed = readStory(world).records.at(-1) as {
      bound_sha256: string;
      source: Record<string, unknown>;
    };
    expect(relayed).toMatchObject({
      type: "approval",
      gate,
      verbatim: "GO, this is the right topic.",
      source: { kind: "relayed", channel: "relay", said_at: CHAT, recorded_by: "bungo-host" },
    });
    expect(relayed.source["words_sha256"]).toMatch(/^[0-9a-f]{64}$/);
    expect(all(relayedResult)).toContain(`relayed from "${CHAT}"`);
    // It passes the gate, exactly as a typed approval does. The outline is
    // next, and it is not written before the goal (D-29): that comes first.
    expect(nextStep(world)).toMatchObject({ kind: "human", stage: "copy", record: "goal" });

    // The same state approved at a terminal is bound to the same seal.
    fs.writeFileSync(ledgerFile(STORY), before);
    world.human.interactive = true;
    world.human.answers.push("GO, this is the right topic.", "yes");
    await cmdApprove(world.deps, world.root, STORY, gate);
    const typed = readStory(world).records.at(-1) as { bound_sha256: string };
    expect(typed.bound_sha256).toBe(relayed.bound_sha256);

    // An approval bound to anything else is not one: the gate is pending again.
    const story = readStory(world);
    (story.records.at(-1) as Record<string, unknown>)["bound_sha256"] = "0".repeat(64);
    (story.records.at(-1) as Record<string, unknown>)["source"] = relayed.source;
    fs.writeFileSync(ledgerFile(STORY), JSON.stringify(story, null, 2));
    expect(nextStep(world)).toMatchObject({ kind: "human", record: "approval", gate });
  });

  test("with nobody at a terminal and no relay it is refused, and the refusal names the relayed form", async () => {
    const gate = await atApproval();
    const before = fs.readFileSync(ledgerFile(STORY), "utf8");
    const refused = await failure(() => cmdApprove(world.deps, world.root, STORY, gate));
    expect(`${refused?.code}/${refused?.exit}`).toBe("needs_person/3");
    expect(refused?.message).toContain(
      `bungo approve --story ${STORY} --gate ${gate} --relayed-from "<where they said it>" --verbatim "<their exact words>"`,
    );
    expect(refused?.message).toContain("word for word");
    // The words and the place are both required; a run's shell can relay nothing.
    expect(
      await code(() => cmdApprove(world.deps, world.root, STORY, gate, { relayedFrom: CHAT })),
    ).toBe("relay_needs_verbatim/2");
    expect(
      await code(() => cmdApprove(world.deps, world.root, STORY, gate, { verbatim: "go" })),
    ).toBe("relay_needs_source/2");
    const worker = { ...world.deps, env: { BUNGO_RUN_ID: "run-1" } };
    expect(
      await code(() =>
        cmdApprove(worker, world.root, STORY, gate, { relayedFrom: CHAT, verbatim: "go" }),
      ),
    ).toBe("host_only/3");
    // A gate that is not pending is refused relayed too.
    expect(
      await code(() =>
        cmdApprove(world.deps, world.root, STORY, "publish-approved", {
          relayedFrom: CHAT,
          verbatim: "go",
        }),
      ),
    ).toBe("not_next/3");
    expect(fs.readFileSync(ledgerFile(STORY), "utf8")).toBe(before);
    // Refused before the first draft round, the message offers no staged
    // command and the details say the staged path is not offered (D-29).
    const wrongGate = await failure(() =>
      cmdApprove(world.deps, world.root, STORY, "publish-approved", {
        relayedFrom: CHAT,
        verbatim: "go",
      }),
    );
    expect(wrongGate?.message).toContain(
      `Staged path, once there is a draft round: a person answers ${gate}`,
    );
    expect(wrongGate?.message).not.toContain("Next:");
    expect(wrongGate?.message).not.toContain("Run:");
    expect(wrongGate?.details).toMatchObject({
      staged_path: { offered: false, command: `bungo approve --story ${STORY} --gate ${gate}` },
    });
    const wrongDetails = (wrongGate?.details ?? {}) as Record<string, unknown>;
    expect("command" in (wrongDetails["next_action"] as object)).toBe(false);
    // Before the first draft round `bungo next` names the gate and offers no
    // staged command (D-29); the refusal above names the relayed form.
    const next = await cli(["next", "--story", STORY]);
    expect(next.out).toContain(
      `Staged path, once there is a draft round: a person answers ${gate}`,
    );
    expect(next.out).not.toContain(`bungo approve --story ${STORY}`);
  });

  test("on the command line, with no terminal", async () => {
    const gate = await atApproval();
    const words = path.join(world.home, "words.txt");
    fs.writeFileSync(words, "Go ahead with this topic.\n");
    const result = await cli([
      "approve",
      "--story",
      STORY,
      "--gate",
      gate,
      "--relayed-from",
      "chat",
      "--verbatim-file",
      words,
      "--json",
    ]);
    expect(result.code).toBe(0);
    expect(JSON.parse(result.out)).toMatchObject({
      ok: true,
      approval: { gate, verbatim: "Go ahead with this topic.", source: { kind: "relayed" } },
    });
  });
});

describe("setup decisions relayed: this sentence stays, the voice", () => {
  const flagged = async (): Promise<string> => {
    fs.appendFileSync(
      path.join(world.root, "story-rules", "skills", "voice-demo", "SKILL.md"),
      "\nTitles and cover text put the search words first.\n",
    );
    cmdLock(world.deps, world.root, { check: false });
    const lint = await cmdSetup(world.deps, world.root, "lint", { skill: VOICE });
    expect(lint.exit).toBe(1);
    world.human.interactive = false;
    return (lint.data["flags"] as { sentence_sha256: string }[])[0]?.sentence_sha256.slice(
      0,
      12,
    ) as string;
  };

  test("keep: recorded from relayed words, marked as relayed, and the flag is resolved", async () => {
    const sentence = await flagged();
    const refused = await failure(() =>
      cmdSetup(world.deps, world.root, "keep", { skill: VOICE, sentence }),
    );
    expect(refused?.code).toBe("needs_person");
    expect(refused?.message).toContain(
      'bungo setup keep --sentence <sha256 prefix> --relayed-from "<where they said it>" --verbatim "<their exact words>"',
    );
    expect(fs.existsSync(setupFile("axis-waivers.json"))).toBe(false);

    const kept = await cli([
      "setup",
      "keep",
      "--skill",
      VOICE,
      "--sentence",
      sentence,
      "--relayed-from",
      CHAT,
      "--verbatim",
      "It is how we open, not a rule.",
    ]);
    expect(kept.code).toBe(0);
    expect(kept.out).toContain(
      `Recorded: the sentence "Titles and cover text put the search words first." stays and will not be flagged again unless its wording changes, relayed from "${CHAT}": "It is how we open, not a rule."`,
    );
    expect(world.human.asked).toEqual([]);
    const waivers = JSON.parse(fs.readFileSync(setupFile("axis-waivers.json"), "utf8")) as {
      waivers: Record<string, unknown>[];
    };
    expect(waivers.waivers[0]).toMatchObject({
      skill: VOICE,
      sentence: "Titles and cover text put the search words first.",
      verbatim: "It is how we open, not a rule.",
      source: { kind: "relayed", said_at: CHAT },
    });
    const lint = await cmdSetup(world.deps, world.root, "lint", { skill: VOICE });
    expect(lint.exit).toBe(0);
    expect(all(lint)).toContain(`(stays, by decision, relayed from "${CHAT}")`);
  });

  test("voice: confirmed from relayed words; status says it was relayed", async () => {
    await recordSetupGoal(world);
    world.human.interactive = false;
    const result = await cmdSetup(world.deps, world.root, "voice", {
      skill: VOICE,
      relayedFrom: CHAT,
      verbatim: "Yes, that is how we talk.",
    });
    expect(result.exit).toBe(0);
    expect(JSON.parse(fs.readFileSync(setupFile("voice.json"), "utf8"))).toMatchObject({
      skill: VOICE,
      verbatim: "Yes, that is how we talk.",
      source: { kind: "relayed", said_at: CHAT },
    });
    const status = await cmdSetup(world.deps, world.root, "status", {});
    expect(all(status)).toContain(`voice: ${VOICE}, confirmed text is current, relayed from`);
    expect(status.data).toMatchObject({ voice_current: true });
  });

  test("a shell that belongs to a run relays nothing, and nothing is written", async () => {
    const sentence = await flagged();
    const worker = { ...world.deps, env: { BUNGO_RUN_ID: "run-1" } };
    for (const [action, options] of [
      ["voice", { skill: VOICE }],
      ["keep", { skill: VOICE, sentence }],
      ["decide", { flag: "ab" }],
    ] as const)
      expect(
        await code(() =>
          cmdSetup(worker, world.root, action, { ...options, relayedFrom: CHAT, verbatim: "ok" }),
        ),
        action,
      ).toBe("host_only/3");
    expect(fs.existsSync(setupFile("axis-waivers.json"))).toBe(false);
    expect(fs.existsSync(setupFile("voice.json"))).toBe(false);
    expect(fs.existsSync(setupFile("voice-check-decisions.json"))).toBe(false);
  });

  test("setup decide takes --supersede; no other setup action does (D-25)", async () => {
    world.human.interactive = false;
    const decide = await cli([
      "setup",
      "decide",
      "--flag",
      "zzzz",
      "--supersede",
      "--relayed-from",
      CHAT,
      "--verbatim",
      "The fact floor wins.",
    ]);
    expect(decide.code).toBe(2);
    expect(decide.err).toContain("does not name exactly one decided contradiction to revise");
    const keep = await cli(["setup", "keep", "--sentence", "ab", "--supersede"]);
    expect(keep.code).toBe(2);
    expect(keep.err).toContain("bungo setup keep does not take --supersede");
    expect(fs.existsSync(setupFile("voice-check-decisions.json"))).toBe(false);
  });

  test("the setup choices that take several answers take only their own decision flags (0.6.5 relays them, 0.6.6 by text)", async () => {
    world.human.interactive = false;
    for (const [action, flag] of [
      ["goal", "--pick-text"],
      ["choose", "--keep-text"],
      ["log", "--pick-text"],
      ["choose", "--edit-text"],
      ["principles", "--edit-text"],
      ["principles", "--drop-text"],
    ] as const) {
      const refused = await cli(["setup", action, "--relayed-from", CHAT, flag, "1"]);
      expect(refused.code, `${action} ${flag}`).toBe(2);
      expect(refused.err, action).toContain(`bungo setup ${action} does not take ${flag}`);
    }
  });
});

describe("commands refuse a flag they do not take", () => {
  test("feel --dry-run records nothing: the ledger and the voice log keep their bytes", async () => {
    await recordSetupGoal(world);
    world.human.interactive = false;
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    const voiceLog = setupFile("voice-log.json");
    const ledgerBefore = fs.readFileSync(ledgerFile(QUICK));
    const voiceLogBefore = fs.existsSync(voiceLog) ? fs.readFileSync(voiceLog) : null;
    const setupBefore = fs.readdirSync(path.join(world.root, "story-rules", "setup")).sort();
    const tried = await cli([
      "feel",
      "--story",
      QUICK,
      "--relayed-from",
      "chat",
      "--verbatim",
      "too long",
      "--dry-run",
    ]);
    expect(tried.code).toBe(2);
    expect(tried.err).toContain("bungo feel does not take --dry-run");
    expect(tried.err).toContain("Nothing was read or recorded");
    expect(fs.readFileSync(ledgerFile(QUICK)).equals(ledgerBefore)).toBe(true);
    expect(fs.existsSync(voiceLog) ? fs.readFileSync(voiceLog) : null).toEqual(voiceLogBefore);
    expect(fs.readdirSync(path.join(world.root, "story-rules", "setup")).sort()).toEqual(
      setupBefore,
    );
    // The same for the other commands that take a person's words, and for --json too.
    for (const argv of [
      ["accept", "--story", QUICK, "--variant", "v1", "--dry-run"],
      ["goal", "--story", QUICK, "--dry-run"],
      ["approve", "--story", STORY, "--gate", "topic-go", "--dry-run"],
      ["setup", "keep", "--sentence", "ab", "--dry-run"],
      ["setup", "status", "--gate", "x"],
      ["next", "--story", QUICK, "--verbatim", "x"],
    ]) {
      const result = await cli([...argv, "--json"]);
      expect(result.code, argv.join(" ")).toBe(2);
      expect(JSON.parse(result.out), argv.join(" ")).toMatchObject({
        ok: false,
        error: { code: "unknown_option" },
      });
    }
    expect(fs.readFileSync(ledgerFile(QUICK)).equals(ledgerBefore)).toBe(true);
    // Flags a command does take still work.
    expect((await cli(["draft", "--story", QUICK, "--dry-run"])).code).not.toBe(2);
  });
});

describe("setup lint and status name the skill they lint", () => {
  test("an id that is not registered is refused, with the closest registered ids", async () => {
    const refused = await failure(() =>
      cmdSetup(world.deps, world.root, "lint", { skill: "voice" }),
    );
    expect(`${refused?.code}/${refused?.exit}`).toBe("unknown_skill/2");
    expect(refused?.message).toContain('Did you mean "house/voice-demo"?');
    const typo = await cli(["setup", "lint", "--skill", "house/voice-dmeo"]);
    expect(typo.code).toBe(2);
    expect(typo.err).toContain('Did you mean "house/voice-demo"?');
    expect(
      await code(() => cmdSetup(world.deps, world.root, "keep", { skill: "voice", sentence: "a" })),
    ).toBe("unknown_skill/2");
    expect((await cmdSetup(world.deps, world.root, "lint", { skill: VOICE })).exit).toBe(0);
  });

  test("closest ids: the last segment first, then a substring, then a small edit distance", () => {
    const ids = ["indiehack-in/voice", "house/voice-demo", "house/fact-floor"];
    expect(closestIds("voice", ids)).toEqual(["indiehack-in/voice"]);
    expect(closestIds("fact", ids)).toEqual(["house/fact-floor"]);
    expect(closestIds("house/fact-flor", ids)).toEqual(["house/fact-floor"]);
    expect(closestIds("zzz", ids)).toEqual([]);
  });

  test("status does not report a lint it did not run", async () => {
    const status = await cmdSetup(world.deps, world.root, "status", {});
    expect(all(status)).toContain(
      "axis lint: not run: no voice skill is confirmed or named (bungo setup lint --skill <id>)",
    );
    expect(all(status)).not.toContain("axis lint: 0 flagged");
    const named = await cmdSetup(world.deps, world.root, "status", { skill: VOICE });
    expect(all(named)).toContain(`axis lint (${VOICE}): 0 flagged, 0 unresolved`);
  });
});

describe("a goal relayed with --verbatim", () => {
  test("is refused with the three answer flags as a template and where a longer note goes", async () => {
    const before = fs.readFileSync(ledgerFile(QUICK), "utf8");
    const refused = await failure(() =>
      cmdGoal(world.deps, world.root, QUICK, "copy", {
        relayedFrom: CHAT,
        verbatim: "It is for night shippers; they should try it tonight.",
      }),
    );
    expect(`${refused?.code}/${refused?.exit}`).toBe("goal_takes_answers/2");
    for (const part of [
      `bungo goal --story ${QUICK} --relayed-from "<where they said it>" --audience "<their exact words>" --desired-action "<their exact words>" --takeaway "<their exact words>"`,
      "one per question",
      "--audience: Who is this piece for?",
      "--desired-action: What do you want them to do after seeing it?",
      "--takeaway: What should they take away from it?",
      `bungo story add-material --story ${QUICK} <file> --kind direction`,
      "Nothing was recorded.",
    ])
      expect(refused?.message).toContain(part);
    // Without --relayed-from it says the same thing first.
    expect(
      await code(() => cmdGoal(world.deps, world.root, QUICK, "copy", { verbatim: "x" })),
    ).toBe("goal_takes_answers/2");
    expect(fs.readFileSync(ledgerFile(QUICK), "utf8")).toBe(before);
  });
});

describe("a missing route names the key and its shape", () => {
  const routes = (keys: string[]): void =>
    editShared(world, (layer) => {
      layer["routing"] = Object.fromEntries(
        keys.map((key) => [key, { kind: "claude", model: "example-model", effort: "high" }]),
      );
    });

  test("copy.* routes are not inherited by outline.*; a bare role key would be", async () => {
    routes(["copy.writer", "copy.reviewer", "copy.researcher", "researcher", "fact-checker"]);
    const refused = await failure(() => cmdDraft(world.deps, world.root, STORY, { dryRun: false }));
    expect(`${refused?.code}/${refused?.exit}`).toBe("no_route/2");
    expect(refused?.message).toContain(
      'Add "outline.writer" to "routing" in a rules layer, for example: "outline.writer": {"kind":"<agent cli>","model":"<model>","effort":"<effort>"}.',
    );
    expect(refused?.message).toContain('"outline.*" routes do not inherit "copy.*"');
    expect(refused?.message).toContain('a bare "writer" key applies to the writer of every stage');
    expect(world.hc.calls).toEqual([]);
  });

  test("a placeholder says the same", async () => {
    routes(["copy.writer", "researcher", "fact-checker", "outline.writer"]);
    editShared(world, (layer) => {
      (layer["routing"] as Record<string, unknown>)["copy.reviewer"] = {
        kind: "",
        model: "",
        effort: "",
      };
    });
    const refused = await failure(() => cmdDraft(world.deps, world.root, QUICK, { dryRun: false }));
    expect(`${refused?.code}/${refused?.exit}`).toBe("route_not_filled/2");
    expect(refused?.message).toContain(
      'for example: "copy.reviewer": {"kind":"<agent cli>","model":"<model>","effort":"<effort>"}',
    );
    expect(refused?.message).toContain("bungo does not pick a model");
  });
});
